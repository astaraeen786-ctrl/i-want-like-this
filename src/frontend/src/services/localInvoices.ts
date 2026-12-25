import { isValidIsoDate } from "@/lib/dates";
import type {
  Currency,
  ExportInvoice,
  Id,
  Invoice,
  InvoiceDraftUpdate,
  InvoiceStatus,
  InvoiceSummary,
  LineItem,
  PaymentStatus,
} from "@/types";
import { getVaultKey } from "./auth";
import {
  copyToArrayBuffer,
  decryptBytes,
  decryptJson,
  encryptBytes,
  encryptJson,
} from "./crypto";
import {
  type EncryptedRecord,
  deleteEncryptedRecord,
  listEncryptedRecords,
  putEncryptedRecord,
  putEncryptedRecords,
} from "./db";
import { getAppSettings, saveAppSettings } from "./settings";

export interface ExtractedInvoice {
  vendor: string;
  invoiceNumber?: string;
  currency?: Currency;
  invoiceDate: string;
  items: LineItem[];
  tax: bigint;
  discount: bigint;
  total: bigint;
}

type StoredInvoice = Omit<
  Invoice,
  | "invoiceNumber"
  | "referenceNumber"
  | "currency"
  | "paymentStatus"
  | "hasReportedTotal"
  | "discount"
  | "reportedTotal"
> &
  Partial<
    Pick<
      Invoice,
      | "invoiceNumber"
      | "referenceNumber"
      | "currency"
      | "paymentStatus"
      | "hasReportedTotal"
      | "discount"
      | "reportedTotal"
    >
  >;

const LEGACY_CURRENCY: Currency = "USD";
let invoiceNumberQueue: Promise<void> = Promise.resolve();
let activeHistoryDate: string | null = null;

export function setActiveInvoiceHistoryDate(date: string | null): void {
  activeHistoryDate = date;
}

export function filterInvoicesByActiveHistoryDate<
  T extends {
    invoiceDate: string;
    createdAt: number;
  },
>(invoices: T[]): T[] {
  return activeHistoryDate
    ? invoices.filter((invoice) => invoice.invoiceDate === activeHistoryDate)
    : invoices.filter(
        (invoice) => invoice.createdAt >= Date.now() - 24 * 60 * 60 * 1000,
      );
}

function withInvoiceNumberLock<T>(operation: () => Promise<T>): Promise<T> {
  const queued = invoiceNumberQueue.then(async () => {
    if (typeof navigator !== "undefined" && navigator.locks) {
      return navigator.locks.request("pearly-invoice-number", operation);
    }
    return operation();
  });
  invoiceNumberQueue = queued.then(
    () => undefined,
    () => undefined,
  );
  return queued;
}

function invoiceRecordId(id: Id): string {
  return `invoice:${id}`;
}

function fileRecordId(id: Id): string {
  return `invoice-file:${id}`;
}

function getStatus(invoice: Invoice): InvoiceStatus {
  if (invoice.approved) return "approved";
  return invoice.needsReview ? "needsReview" : "ready";
}

function validCurrency(value: unknown): value is Currency {
  return value === "NPR" || value === "INR" || value === "USD";
}

function validPaymentStatus(value: unknown): value is PaymentStatus {
  return value === "draft" || value === "unpaid" || value === "paid";
}

function validInvoiceNumber(value: string): boolean {
  return /^INV-\d{3,}$/.test(value);
}

function calculatedTotal(
  invoice: Pick<Invoice, "items" | "tax" | "discount">,
): bigint {
  const subtotal = invoice.items.reduce(
    (sum, item) => sum + item.quantity * item.unitPrice,
    0n,
  );
  return subtotal - invoice.discount + invoice.tax;
}

function needsReview(
  invoice: Pick<
    Invoice,
    | "vendor"
    | "invoiceDate"
    | "items"
    | "tax"
    | "discount"
    | "reportedTotal"
    | "hasReportedTotal"
  >,
): boolean {
  return (
    !invoice.hasReportedTotal ||
    !invoice.vendor.trim() ||
    !isValidIsoDate(invoice.invoiceDate) ||
    calculatedTotal(invoice) !== invoice.reportedTotal
  );
}

function summaryOf(invoice: Invoice): InvoiceSummary {
  const {
    id,
    invoiceNumber,
    referenceNumber,
    currency,
    paymentStatus,
    vendor,
    invoiceDate,
    total,
    tax,
    discount,
    fileName,
    createdAt,
    updatedAt,
  } = invoice;
  return {
    id,
    invoiceNumber,
    referenceNumber,
    currency,
    paymentStatus,
    vendor,
    invoiceDate,
    total,
    tax,
    discount,
    fileName,
    createdAt,
    updatedAt,
    status: getStatus(invoice),
    financialDiscrepancy: invoice.hasReportedTotal
      ? calculatedTotal(invoice) - invoice.reportedTotal
      : null,
  };
}

async function saveInvoiceRecord(invoice: Invoice): Promise<void> {
  const { pdfBlob: _pdfBlob, ...fields } = invoice;
  const key = getVaultKey();
  const invoiceRecord: EncryptedRecord = {
    id: invoiceRecordId(invoice.id),
    kind: "invoice",
    ciphertext: await encryptJson(fields, key),
  };
  const records = [invoiceRecord];
  if (invoice.pdfBlob) {
    records.push({
      id: fileRecordId(invoice.id),
      kind: "invoice-file",
      ciphertext: await encryptBytes(
        new Uint8Array(await invoice.pdfBlob.arrayBuffer()),
        key,
      ),
    });
  }
  await putEncryptedRecords(records);
}

function normalizeInvoice(invoice: StoredInvoice): Invoice {
  const reportedTotal = invoice.reportedTotal ?? invoice.total;
  const normalized: Invoice = {
    ...invoice,
    invoiceNumber: invoice.invoiceNumber ?? "",
    referenceNumber: invoice.referenceNumber ?? "",
    currency: validCurrency(invoice.currency)
      ? invoice.currency
      : LEGACY_CURRENCY,
    paymentStatus: invoice.approved
      ? invoice.paymentStatus === "paid"
        ? "paid"
        : "unpaid"
      : "draft",
    discount: invoice.discount ?? 0n,
    reportedTotal,
    hasReportedTotal:
      invoice.hasReportedTotal ??
      (reportedTotal !== 0n || !invoice.needsReview),
  };
  normalized.needsReview = normalized.needsReview || needsReview(normalized);
  return normalized;
}

async function loadLocalInvoiceRecords(): Promise<Invoice[]> {
  const records = await listEncryptedRecords("invoice");
  const entries = await Promise.all(
    records.map(async (record) => {
      const raw = await decryptJson<StoredInvoice>(
        record.ciphertext,
        getVaultKey(),
      );
      return { raw, invoice: normalizeInvoice(raw) };
    }),
  );
  let sequence = entries.reduce((maximum, entry) => {
    const match = /^INV-(\d{3,})$/.exec(entry.invoice.invoiceNumber);
    return match ? Math.max(maximum, Number(match[1])) : maximum;
  }, 0);

  const seenNumbers = new Set<string>();
  const unnumbered: (typeof entries)[number][] = [];
  for (const entry of [...entries].sort(
    (left, right) =>
      left.invoice.createdAt - right.invoice.createdAt ||
      left.invoice.id.localeCompare(right.invoice.id),
  )) {
    const number = entry.invoice.invoiceNumber;
    if (!validInvoiceNumber(number) || seenNumbers.has(number)) {
      unnumbered.push(entry);
    } else {
      seenNumbers.add(number);
    }
  }
  for (const entry of unnumbered) {
    sequence += 1;
    entry.invoice.invoiceNumber = `INV-${String(sequence).padStart(3, "0")}`;
  }

  const renumbered = new Set(unnumbered.map(({ invoice }) => invoice.id));
  const migrations = entries
    .filter(
      ({ raw, invoice }) =>
        renumbered.has(invoice.id) ||
        !validInvoiceNumber(raw.invoiceNumber ?? "") ||
        !validCurrency(raw.currency) ||
        !validPaymentStatus(raw.paymentStatus) ||
        raw.paymentStatus !== invoice.paymentStatus ||
        raw.discount === undefined ||
        raw.reportedTotal === undefined ||
        raw.hasReportedTotal === undefined,
    )
    .map(({ invoice }) => saveInvoiceRecord(invoice));
  await Promise.all(migrations);
  return entries.map(({ invoice }) => invoice);
}

export async function createLocalInvoice(
  file: File,
  pdfText: string,
  extracted?: ExtractedInvoice | null,
): Promise<Invoice> {
  return withInvoiceNumberLock(async () => {
    const existing = await loadLocalInvoiceRecords();
    const sequence = existing.reduce((maximum, invoice) => {
      const match = /^INV-(\d{3,})$/.exec(invoice.invoiceNumber);
      return match ? Math.max(maximum, Number(match[1])) : maximum;
    }, 0);
    const now = Date.now();
    const reportedTotal = extracted?.total ?? 0n;
    const invoice: Invoice = {
      id: crypto.randomUUID(),
      invoiceNumber: `INV-${String(sequence + 1).padStart(3, "0")}`,
      referenceNumber: extracted?.invoiceNumber ?? "",
      currency: extracted?.currency ?? LEGACY_CURRENCY,
      paymentStatus: "draft",
      vendor: extracted?.vendor ?? "",
      invoiceDate: extracted?.invoiceDate ?? "",
      items: extracted?.items ?? [],
      tax: extracted?.tax ?? 0n,
      discount: extracted?.discount ?? 0n,
      total: reportedTotal,
      reportedTotal,
      hasReportedTotal: extracted !== null && extracted !== undefined,
      needsReview: true,
      approved: false,
      fileName: file.name,
      fileType: file.type || "application/pdf",
      pdfText,
      pdfBlob: file,
      createdAt: now,
      updatedAt: now,
    };
    invoice.needsReview = !extracted || needsReview(invoice);
    await saveInvoiceRecord(invoice);
    try {
      const settings = await getAppSettings();
      await saveAppSettings({
        ...settings,
        invoicesSinceLastBackup: settings.invoicesSinceLastBackup + 1,
      });
    } catch {
      // Invoice persistence remains successful if settings nudges cannot update.
    }
    return invoice;
  });
}

export async function listLocalInvoices(): Promise<InvoiceSummary[]> {
  const invoices = await loadLocalInvoiceRecords();
  return invoices
    .map(summaryOf)
    .sort((left, right) => right.createdAt - left.createdAt);
}

export async function listApprovedLocalInvoices(): Promise<ExportInvoice[]> {
  const invoices = await loadLocalInvoiceRecords();
  return invoices
    .filter((invoice) => invoice.approved)
    .map((invoice) => ({
      id: invoice.id,
      invoiceNumber: invoice.invoiceNumber,
      currency: invoice.currency,
      paymentStatus: invoice.paymentStatus,
      vendor: invoice.vendor,
      invoiceDate: invoice.invoiceDate,
      tax: invoice.tax,
      discount: invoice.discount,
      total: invoice.total,
      approved: true,
      status: "approved",
    }));
}

export async function listLocalInvoicesForExport(): Promise<ExportInvoice[]> {
  const invoices = await loadLocalInvoiceRecords();
  return invoices.map((invoice) => ({
    id: invoice.id,
    invoiceNumber: invoice.invoiceNumber,
    currency: invoice.currency,
    paymentStatus: invoice.paymentStatus,
    vendor: invoice.vendor,
    invoiceDate: invoice.invoiceDate,
    tax: invoice.tax,
    discount: invoice.discount,
    total: invoice.total,
    approved: invoice.approved,
    status: getStatus(invoice),
  }));
}

export async function getLocalInvoice(id: Id): Promise<Invoice | null> {
  return (
    (await loadLocalInvoiceRecords()).find((invoice) => invoice.id === id) ??
    null
  );
}

export async function getLocalInvoiceFile(id: Id): Promise<Blob | null> {
  const record = (await listEncryptedRecords("invoice-file")).find(
    (item) => item.id === fileRecordId(id),
  );
  if (!record) return null;
  const bytes = await decryptBytes(record.ciphertext, getVaultKey());
  const invoice = await getLocalInvoice(id);
  return new Blob([copyToArrayBuffer(bytes)], {
    type: invoice?.fileType ?? "application/pdf",
  });
}

export async function updateLocalInvoice(
  update: InvoiceDraftUpdate,
): Promise<Invoice> {
  const invoice = await getLocalInvoice(update.id);
  if (!invoice) throw new Error("Invoice not found in this browser.");
  if (invoice.paymentStatus === "paid") {
    throw new Error("Paid invoices cannot be edited.");
  }
  const reportedTotal = invoice.hasReportedTotal
    ? invoice.reportedTotal
    : (update.reportedTotal ?? invoice.reportedTotal);
  const hasReportedTotal =
    invoice.hasReportedTotal || update.reportedTotal !== undefined;
  const updated: Invoice = {
    ...invoice,
    currency: update.currency,
    vendor: update.vendor,
    invoiceDate: update.invoiceDate,
    items: update.items,
    tax: update.tax,
    discount: update.discount,
    total: update.total,
    reportedTotal,
    hasReportedTotal,
    needsReview: needsReview({
      vendor: update.vendor,
      invoiceDate: update.invoiceDate,
      items: update.items,
      tax: update.tax,
      discount: update.discount,
      reportedTotal,
      hasReportedTotal,
    }),
    approved: false,
    paymentStatus: "draft",
    updatedAt: Date.now(),
  };
  await saveInvoiceRecord(updated);
  return updated;
}

export async function approveLocalInvoice(id: Id): Promise<Invoice> {
  const invoice = await getLocalInvoice(id);
  if (!invoice) throw new Error("Invoice not found in this browser.");
  if (invoice.needsReview || needsReview(invoice)) {
    throw new Error(
      "Save corrections and pass the totals check before approval.",
    );
  }
  const approved: Invoice = {
    ...invoice,
    approved: true,
    paymentStatus: "unpaid",
    updatedAt: Date.now(),
  };
  await saveInvoiceRecord(approved);
  return approved;
}

export async function markLocalInvoicePaid(id: Id): Promise<Invoice> {
  const invoice = await getLocalInvoice(id);
  if (!invoice) throw new Error("Invoice not found in this browser.");
  if (!invoice.approved || invoice.needsReview) {
    throw new Error("Approve this invoice before marking it as paid.");
  }
  if (invoice.paymentStatus === "paid") return invoice;
  const paid: Invoice = {
    ...invoice,
    paymentStatus: "paid",
    updatedAt: Date.now(),
  };
  await saveInvoiceRecord(paid);
  return paid;
}

export async function deleteLocalInvoice(id: Id): Promise<void> {
  await Promise.all([
    deleteEncryptedRecord(invoiceRecordId(id)),
    deleteEncryptedRecord(fileRecordId(id)),
  ]);
}

function cleanPartyText(v:unknown):string{const s=typeof v==="string"?v.trim():"";if(!s)return"Unnamed Party";if(/[\u0080-\u009F\uFFFD]/.test(s)||(/[^\x20-\x7E\u0900-\u0D7F]/.test(s)&&s.length>6))return"Legacy Encrypted Record";return s;}
import { PageContainer, SurfaceCard } from "@/components/PageContainer";
import { PaymentStatusBadge } from "@/components/PaymentStatusBadge";
import { StatusBadge } from "@/components/StatusBadge";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  useApproveInvoice,
  useDeleteInvoice,
  useInvoice,
  useInvoices,
  useUpdateInvoice,
} from "@/hooks/useQueries";
import { formatInvoiceDate, isValidIsoDate } from "@/lib/dates";
import { centsToInput, formatCents, parseCents } from "@/lib/money";
import { cn } from "@/lib/utils";
import { getLocalContact } from "@/services/localContacts";
import { createInvoiceShareLink } from "@/services/sharing";
import {
  CURRENCY_CODES,
  type Currency,
  type Id,
  type Invoice,
  InvoiceStatus,
  type LineItem,
} from "@/types";
import { Link, useNavigate, useParams } from "@tanstack/react-router";
import { ArrowLeft, Check, Copy, Plus, Share2, Trash2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

/** Editable inputs for one line item; its amount is derived from quantity and price. */
interface ItemDraft {
  key: string;
  description: string;
  quantity: string;
  unitPrice: string;
}

interface Draft {
  vendor: string;
  currency: Currency;
  invoiceDate: string;
  tax: string;
  discount: string;
  reportedTotal: string;
  items: ItemDraft[];
}

let itemSeq = 0;
function nextKey(): string {
  itemSeq += 1;
  return `item-${itemSeq}`;
}

function toItemDraft(item: LineItem): ItemDraft {
  return {
    key: nextKey(),
    description: item.description,
    quantity: item.quantity.toString(),
    unitPrice: centsToInput(item.unitPrice),
  };
}

function toDraft(invoice: Invoice): Draft {
  return {
    vendor: invoice.vendor,
    currency: invoice.currency,
    invoiceDate: invoice.invoiceDate,
    tax: centsToInput(invoice.tax),
    discount: centsToInput(invoice.discount),
    reportedTotal: invoice.hasReportedTotal
      ? centsToInput(invoice.reportedTotal)
      : "",
    items: invoice.items.map(toItemDraft),
  };
}

function draftMatchesInvoice(draft: Draft, invoice: Invoice): boolean {
  return (
    invoice.hasReportedTotal &&
    draft.vendor.trim() === invoice.vendor &&
    draft.currency === invoice.currency &&
    draft.invoiceDate === invoice.invoiceDate &&
    parseCents(draft.tax) === invoice.tax &&
    parseCents(draft.discount) === invoice.discount &&
    draft.items.length === invoice.items.length &&
    draft.items.every((item, index) => {
      const saved = invoice.items[index];
      return (
        saved !== undefined &&
        item.description.trim() === saved.description &&
        parseQuantity(item.quantity) === saved.quantity &&
        parseCents(item.unitPrice) === saved.unitPrice
      );
    })
  );
}

function isCurrency(value: string): value is Currency {
  return CURRENCY_CODES.some((currency) => currency === value);
}

function parseQuantity(value: string): bigint | null {
  const cleaned = value.trim();
  if (!/^\d+$/.test(cleaned)) return null;
  return BigInt(cleaned);
}

function quantityOrZero(value: string): bigint {
  return parseQuantity(value) ?? 0n;
}

function priceOrZero(value: string): bigint {
  return parseCents(value) ?? 0n;
}

function lineItemAmount(item: ItemDraft): bigint {
  return quantityOrZero(item.quantity) * priceOrZero(item.unitPrice);
}

function itemsSubtotal(items: ItemDraft[]): bigint {
  return items.reduce((sum, item) => sum + lineItemAmount(item), 0n);
}

function optionalAmountIsValid(value: string): boolean {
  return value.trim() === "" || parseCents(value) !== null;
}

function FieldError({ children }: { children: string }) {
  return (
    <p
      data-ocid="review.field_error"
      className="mt-1.5 text-xs font-medium text-destructive"
    >
      {children}
    </p>
  );
}

function BackLink() {
  return (
    <Link
      to="/"
      data-ocid="review.back_link"
      className="inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-sm font-medium text-muted-foreground transition-smooth hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
    >
      <ArrowLeft className="size-4" aria-hidden="true" />
      Back to invoices
    </Link>
  );
}

function NotFoundState({ message }: { message: string }) {
  return (
    <PageContainer>
      <div className="mb-6">
        <BackLink />
      </div>
      <SurfaceCard className="flex flex-col items-center gap-4 px-6 py-16 text-center">
        <span className="flex size-14 items-center justify-center rounded-full bg-accent text-accent-foreground shadow-subtle">
          <Trash2 className="size-6" aria-hidden="true" />
        </span>
        <div className="space-y-1">
          <h1
            data-ocid="review.not_found_state"
            className="font-display text-xl font-semibold text-foreground"
          >
            Invoice not found
          </h1>
          <p className="max-w-sm text-sm text-muted-foreground">{message}</p>
        </div>
        <Button
          asChild
          variant="default"
          className="press rounded-full bg-primary-gradient text-primary-foreground shadow-subtle transition-smooth hover:shadow-lift"
        >
          <Link to="/" data-ocid="review.not_found_link">
            Back to invoices
          </Link>
        </Button>
      </SurfaceCard>
    </PageContainer>
  );
}

function LoadingState() {
  return (
    <PageContainer>
      <div className="mb-6">
        <BackLink />
      </div>
      <div
        data-ocid="review.loading_state"
        className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]"
      >
        <SurfaceCard className="space-y-4 p-6">
          <div className="h-6 w-40 animate-pulse rounded-full bg-muted" />
          <div className="h-11 w-full animate-pulse rounded-xl bg-muted" />
          <div className="h-11 w-full animate-pulse rounded-xl bg-muted" />
          <div className="h-24 w-full animate-pulse rounded-2xl bg-muted" />
        </SurfaceCard>
        <SurfaceCard className="space-y-3 p-6">
          <div className="h-5 w-28 animate-pulse rounded-full bg-muted" />
          <div className="h-4 w-full animate-pulse rounded-full bg-muted" />
          <div className="h-4 w-full animate-pulse rounded-full bg-muted" />
          <div className="h-4 w-2/3 animate-pulse rounded-full bg-muted" />
        </SurfaceCard>
      </div>
    </PageContainer>
  );
}

export default function InvoiceReviewPage() {
  const params = useParams({ strict: false });
  const rawId = (params as { id?: string }).id;
  const id: Id | undefined =
    rawId !== undefined && /^[\da-f-]{36}$/i.test(rawId) ? rawId : undefined;

  const invoiceQuery = useInvoice(id);
  const allInvoicesQuery = useInvoices();
  const updateInvoice = useUpdateInvoice();
  const approveInvoice = useApproveInvoice();
  const deleteInvoice = useDeleteInvoice();
  const navigate = useNavigate();

  const invoice = invoiceQuery.data;
  const [draft, setDraft] = useState<Draft | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);
  const [shareLink, setShareLink] = useState("");
  const [shareError, setShareError] = useState<string | null>(null);
  const [sharePending, setSharePending] = useState(false);
  const [shareCopied, setShareCopied] = useState(false);
  const [duplicateAcknowledged, setDuplicateAcknowledged] = useState(false);
  const saveInFlightRef = useRef(false);
  const approveInFlightRef = useRef(false);

  // One-time initialization of the editable draft from the loaded invoice.
  useEffect(() => {
    if (invoice) setDraft(toDraft(invoice));
  }, [invoice]);

  const subtotal = useMemo(
    () => (draft ? itemsSubtotal(draft.items) : 0n),
    [draft],
  );
  const taxCents = draft ? (parseCents(draft.tax) ?? 0n) : 0n;
  const discountCents = draft ? (parseCents(draft.discount) ?? 0n) : 0n;
  const calculatedTotal = subtotal - discountCents + taxCents;
  const totalCents = calculatedTotal > 0n ? calculatedTotal : 0n;

  const dateValid = draft ? isValidIsoDate(draft.invoiceDate) : false;
  const vendorValid = draft !== null && draft.vendor.trim().length > 0;
  const taxValid = draft ? optionalAmountIsValid(draft.tax) : false;
  const discountValid = draft ? optionalAmountIsValid(draft.discount) : false;
  const reportedTotalCents = draft ? parseCents(draft.reportedTotal) : null;
  const reportedTotalValid =
    invoice?.hasReportedTotal === true ||
    (reportedTotalCents !== null && reportedTotalCents >= 0n);
  const itemsValid =
    draft !== null &&
    draft.items.length > 0 &&
    draft.items.every((item) => {
      const unitPrice = parseCents(item.unitPrice);
      return (
        unitPrice !== null &&
        unitPrice >= 0n &&
        parseQuantity(item.quantity) !== null
      );
    });

  const expectedTotal =
    invoice?.hasReportedTotal === true
      ? invoice.reportedTotal
      : reportedTotalCents;
  const checkPassed =
    expectedTotal !== null && calculatedTotal === expectedTotal;

  const canSave =
    draft !== null &&
    vendorValid &&
    dateValid &&
    taxValid &&
    discountValid &&
    reportedTotalValid &&
    itemsValid &&
    invoice?.paymentStatus !== "paid" &&
    !updateInvoice.isPending;

  if (invoiceQuery.isLoading) return <LoadingState />;

  if (invoiceQuery.isError) {
    const message = invoiceQuery.error.message;
    return <NotFoundState message={message} />;
  }

  if (!invoice || !draft) return <LoadingState />;

  const currentInvoice = invoice;
  const duplicateScanReady =
    allInvoicesQuery.data !== undefined && !allInvoicesQuery.isError;
  const duplicates = (allInvoicesQuery.data ?? []).filter((candidate) => {
    if (candidate.id === currentInvoice.id) return false;
    const sameReference =
      currentInvoice.referenceNumber.trim() !== "" &&
      candidate.referenceNumber.trim().toLocaleLowerCase() ===
        currentInvoice.referenceNumber.trim().toLocaleLowerCase();
    const sameVendorDateTotal =
      draft.vendor.trim() !== "" &&
      candidate.vendor.trim().toLocaleLowerCase() ===
        draft.vendor.trim().toLocaleLowerCase() &&
      candidate.invoiceDate === draft.invoiceDate &&
      candidate.currency === draft.currency &&
      candidate.total === totalCents;
    return sameReference || sameVendorDateTotal;
  });
  const taxBasisPoints = subtotal > 0n ? (taxCents * 10000n) / subtotal : 0n;
  const regionalSlabs =
    draft?.currency === "NPR"
      ? [1300n]
      : draft?.currency === "INR"
        ? [0n, 500n, 1200n, 1800n, 2800n]
        : [0n];
  const matchesRegionalTaxSlab =
    taxCents === 0n ||
    regionalSlabs.some((slab) => {
      const difference =
        taxBasisPoints >= slab ? taxBasisPoints - slab : slab - taxBasisPoints;
      return difference <= 50n;
    });
  const hasUnusualTax =
    taxCents < 0n ||
    (subtotal === 0n && taxCents > 0n) ||
    (subtotal > 0n && !matchesRegionalTaxSlab);
  const approved = currentInvoice.approved;
  const paid = currentInvoice.paymentStatus === "paid";
  const status: InvoiceStatus = approved
    ? InvoiceStatus.approved
    : currentInvoice.needsReview
      ? InvoiceStatus.needsReview
      : InvoiceStatus.ready;
  const draftIsSaved = draftMatchesInvoice(draft, currentInvoice);

  function patchDraft(patch: Partial<Draft>) {
    setDraft((current) => (current ? { ...current, ...patch } : current));
    setSavedNotice(false);
    setShareLink("");
    setShareCopied(false);
    setDuplicateAcknowledged(false);
  }

  function patchItem(key: string, patch: Partial<ItemDraft>) {
    setDraft((current) =>
      current
        ? {
            ...current,
            items: current.items.map((item) =>
              item.key === key ? { ...item, ...patch } : item,
            ),
          }
        : current,
    );
    setSavedNotice(false);
    setShareLink("");
    setShareCopied(false);
    setDuplicateAcknowledged(false);
  }

  function addItem() {
    setDraft((current) =>
      current
        ? {
            ...current,
            items: [
              ...current.items,
              {
                key: nextKey(),
                description: "",
                quantity: "1",
                unitPrice: "0.00",
              },
            ],
          }
        : current,
    );
    setSavedNotice(false);
    setShareLink("");
    setShareCopied(false);
    setDuplicateAcknowledged(false);
  }

  function removeItem(key: string) {
    setDraft((current) =>
      current
        ? { ...current, items: current.items.filter((i) => i.key !== key) }
        : current,
    );
    setSavedNotice(false);
    setShareLink("");
    setShareCopied(false);
    setDuplicateAcknowledged(false);
  }

  function handleSave() {
    if (!draft || !canSave || saveInFlightRef.current) return;
    saveInFlightRef.current = true;
    const items: LineItem[] = draft.items.map((item) => ({
      description: item.description.trim(),
      quantity: parseQuantity(item.quantity) ?? 0n,
      unitPrice: parseCents(item.unitPrice) ?? 0n,
      amount: lineItemAmount(item),
    }));
    updateInvoice.mutate(
      {
        id: currentInvoice.id,
        currency: draft.currency,
        vendor: draft.vendor.trim(),
        invoiceDate: draft.invoiceDate,
        items,
        tax: taxCents ?? 0n,
        discount: discountCents,
        total: totalCents ?? 0n,
        reportedTotal: currentInvoice.hasReportedTotal
          ? undefined
          : (reportedTotalCents ?? undefined),
      },
      {
        onSuccess: () => setSavedNotice(true),
        onSettled: () => {
          saveInFlightRef.current = false;
        },
      },
    );
  }

  function handleApprove() {
    if (
      approveInFlightRef.current ||
      !duplicateScanReady ||
      (duplicates.length > 0 && !duplicateAcknowledged)
    )
      return;
    approveInFlightRef.current = true;
    approveInvoice.mutate(currentInvoice.id, {
      onSettled: () => {
        approveInFlightRef.current = false;
      },
    });
  }

  async function handleCreateShareLink() {
    if (!draftIsSaved) {
      setShareError("Save corrections before creating a share link.");
      return;
    }
    setSharePending(true);
    setShareError(null);
    setShareCopied(false);
    try {
      setShareLink(
        await createInvoiceShareLink(currentInvoice, await getLocalContact()),
      );
    } catch (error) {
      setShareError(
        error instanceof Error
          ? error.message
          : "Could not create a share link.",
      );
    } finally {
      setSharePending(false);
    }
  }

  async function handleApproveAndShare() {
    if (
      !draft ||
      !checkPassed ||
      !vendorValid ||
      !dateValid ||
      !taxValid ||
      !discountValid ||
      !reportedTotalValid ||
      !itemsValid ||
      paid ||
      !duplicateScanReady ||
      (duplicates.length > 0 && !duplicateAcknowledged) ||
      sharePending
    ) {
      return;
    }

    setSharePending(true);
    setShareError(null);
    setShareCopied(false);
    try {
      let verifiedInvoice = currentInvoice;
      if (!draftIsSaved) {
        const items: LineItem[] = draft.items.map((item) => ({
          description: item.description.trim(),
          quantity: parseQuantity(item.quantity) ?? 0n,
          unitPrice: parseCents(item.unitPrice) ?? 0n,
          amount: lineItemAmount(item),
        }));
        verifiedInvoice = await updateInvoice.mutateAsync({
          id: currentInvoice.id,
          currency: draft.currency,
          vendor: draft.vendor.trim(),
          invoiceDate: draft.invoiceDate,
          items,
          tax: taxCents,
          discount: discountCents,
          total: totalCents,
          reportedTotal: currentInvoice.hasReportedTotal
            ? undefined
            : (reportedTotalCents ?? undefined),
        });
        setSavedNotice(true);
      }

      const approvedInvoice = verifiedInvoice.approved
        ? verifiedInvoice
        : await approveInvoice.mutateAsync(verifiedInvoice.id);
      const link = await createInvoiceShareLink(
        approvedInvoice,
        await getLocalContact(),
      );
      setShareLink(link);
    } catch (cause) {
      setShareError(
        cause instanceof Error
          ? cause.message
          : "Could not approve and share this invoice.",
      );
    } finally {
      setSharePending(false);
    }
  }

  async function handleCopyShareLink() {
    try {
      await navigator.clipboard.writeText(shareLink);
      setShareCopied(true);
      setShareError(null);
    } catch {
      setShareError("Copy is unavailable. Select and copy the link manually.");
    }
  }

  const approveError = approveInvoice.isError
    ? approveInvoice.error.message
    : null;
  const saveError = updateInvoice.isError ? updateInvoice.error.message : null;

  return (
    <PageContainer>
      <div className="mb-6 animate-fade-rise">
        <BackLink />
      </div>

      <header className="mb-6 flex animate-fade-rise flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="font-display text-3xl font-semibold tracking-tight text-foreground">
            Review invoice
          </h1>
          <p
            data-ocid="review.vendor_subtitle"
            className="mt-1.5 truncate text-sm text-muted-foreground"
          >
            <span className="amount mr-2">{currentInvoice.invoiceNumber}</span>
            {currentInvoice.referenceNumber && (
              <span className="mr-2">
                · Source invoice {currentInvoice.referenceNumber}
              </span>
            )}
            {currentInvoice.vendor || "Untitled vendor"}
            {currentInvoice.invoiceDate && (
              <span className="text-muted-foreground/70">
                {" · "}
                {formatInvoiceDate(currentInvoice.invoiceDate)}
              </span>
            )}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <StatusBadge status={status} />
          <PaymentStatusBadge status={currentInvoice.paymentStatus} />
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button
                type="button"
                variant="outline"
                data-ocid="review.delete_button"
                className="rounded-full border-destructive/30 text-destructive hover:bg-destructive/10"
              >
                <Trash2 className="size-4" aria-hidden="true" />
                Delete invoice
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Delete this invoice?</AlertDialogTitle>
                <AlertDialogDescription>
                  This permanently removes the invoice and its encrypted PDF
                  from this browser’s vault.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel className="rounded-full">
                  Cancel
                </AlertDialogCancel>
                <AlertDialogAction
                  data-ocid="review.confirm_delete_button"
                  disabled={deleteInvoice.isPending}
                  onClick={() =>
                    deleteInvoice.mutate(currentInvoice.id, {
                      onSuccess: () => void navigate({ to: "/" }),
                    })
                  }
                  className="rounded-full bg-destructive text-destructive-foreground hover:bg-destructive/90"
                >
                  {deleteInvoice.isPending ? "Deleting…" : "Delete invoice"}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>
      </header>

      <div
        data-ocid="review.banner"
        className={cn(
          "mb-6 flex animate-fade-rise items-start gap-3 rounded-2xl border px-4 py-3 text-sm shadow-subtle transition-smooth",
          approved
            ? "border-success/40 bg-success/10 text-success"
            : currentInvoice.needsReview
              ? "border-warning/40 bg-warning/10 text-warning-foreground"
              : "border-success/40 bg-success/10 text-success",
        )}
      >
        <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-current/15">
          <Check className="size-3.5" aria-hidden="true" />
        </span>
        <p className="font-medium">
          {approved
            ? "This invoice is approved."
            : currentInvoice.needsReview
              ? "Numbers do not add up — check the fields below."
              : "Totals check passed."}
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        {/* Left: editable fields */}
        <SurfaceCard className="p-6 sm:p-8">
          <div className="grid gap-5 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <Label
                htmlFor="vendor"
                className="text-xs font-medium uppercase tracking-wider text-muted-foreground"
              >
                Vendor
              </Label>
              <Input
                id="vendor"
                data-ocid="review.vendor_input"
                value={cleanPartyText(draft.vendor)}
                onChange={(e) => patchDraft({ vendor: e.target.value })}
                className="mt-1.5 rounded-xl transition-smooth"
                placeholder="Vendor name"
                aria-invalid={!vendorValid}
                disabled={paid}
              />
              {!vendorValid && <FieldError>Enter a vendor name.</FieldError>}
            </div>

            <div>
              <Label
                htmlFor="invoiceDate"
                className="text-xs font-medium uppercase tracking-wider text-muted-foreground"
              >
                Date
              </Label>
              <Input
                id="invoiceDate"
                data-ocid="review.date_input"
                value={draft.invoiceDate}
                onChange={(e) => patchDraft({ invoiceDate: e.target.value })}
                className="amount mt-1.5 rounded-xl transition-smooth"
                placeholder="YYYY-MM-DD"
                aria-invalid={!dateValid}
                disabled={paid}
              />
              {!dateValid && (
                <FieldError>Enter a valid date (YYYY-MM-DD).</FieldError>
              )}
            </div>

            <div>
              <Label
                htmlFor="currency"
                className="text-xs font-medium uppercase tracking-wider text-muted-foreground"
              >
                Currency
              </Label>
              <select
                id="currency"
                data-ocid="review.currency_select"
                value={draft.currency}
                onChange={(event) => {
                  if (isCurrency(event.target.value)) {
                    patchDraft({ currency: event.target.value });
                  }
                }}
                disabled={paid}
                className="mt-1.5 h-10 w-full rounded-xl border border-input bg-card px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
              >
                <option value="NPR">NPR — Rs.</option>
                <option value="INR">INR — ₹</option>
                <option value="USD">USD — $</option>
              </select>
              <p className="mt-1 text-xs text-muted-foreground">
                Changing currency does not convert the amounts.
              </p>
            </div>

            <div>
              <Label
                htmlFor="tax"
                className="text-xs font-medium uppercase tracking-wider text-muted-foreground"
              >
                Tax
              </Label>
              <Input
                id="tax"
                data-ocid="review.tax_input"
                value={draft.tax}
                onChange={(e) => patchDraft({ tax: e.target.value })}
                className="amount mt-1.5 rounded-xl transition-smooth"
                inputMode="decimal"
                placeholder="0.00"
                aria-invalid={!taxValid}
                disabled={paid}
              />
              {!taxValid && <FieldError>Enter a valid tax amount.</FieldError>}
            </div>

            <div>
              <Label
                htmlFor="discount"
                className="text-xs font-medium uppercase tracking-wider text-muted-foreground"
              >
                Discount
              </Label>
              <Input
                id="discount"
                data-ocid="review.discount_input"
                value={draft.discount}
                onChange={(e) => patchDraft({ discount: e.target.value })}
                className="amount mt-1.5 rounded-xl transition-smooth"
                inputMode="decimal"
                placeholder="0.00"
                aria-invalid={!discountValid}
                disabled={paid}
              />
              {!discountValid && (
                <FieldError>Enter a valid discount amount.</FieldError>
              )}
            </div>
            {!currentInvoice.hasReportedTotal && (
              <div>
                <Label
                  htmlFor="reportedTotal"
                  className="text-xs font-medium uppercase tracking-wider text-muted-foreground"
                >
                  Total on invoice
                </Label>
                <Input
                  id="reportedTotal"
                  data-ocid="review.reported_total_input"
                  value={draft.reportedTotal}
                  onChange={(e) =>
                    patchDraft({ reportedTotal: e.target.value })
                  }
                  className="amount mt-1.5 rounded-xl transition-smooth"
                  inputMode="decimal"
                  placeholder="0.00"
                  aria-invalid={!reportedTotalValid}
                  min="0"
                  disabled={paid}
                />
                {!reportedTotalValid && (
                  <FieldError>Enter the total shown on the invoice.</FieldError>
                )}
              </div>
            )}
          </div>

          {/* Line items editor */}
          <div className="mt-8">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-display text-lg font-semibold text-foreground">
                Line items
              </h2>
              <Button
                type="button"
                variant="outline"
                size="sm"
                data-ocid="review.add_item_button"
                onClick={addItem}
                disabled={paid}
                className="press rounded-full border-border bg-card text-foreground shadow-subtle transition-smooth hover:bg-muted hover:shadow-lift"
              >
                <Plus className="size-4" aria-hidden="true" />
                Add row
              </Button>
            </div>

            <div className="space-y-3">
              {draft.items.length === 0 && (
                <p className="rounded-2xl border border-dashed border-border px-4 py-6 text-center text-sm text-muted-foreground">
                  No line items yet. Add a row to start.
                </p>
              )}
              {draft.items.map((item, index) => {
                const unitOk = parseCents(item.unitPrice) !== null;
                const qtyOk = parseQuantity(item.quantity) !== null;
                const amount = lineItemAmount(item);
                return (
                  <div
                    key={item.key}
                    data-ocid={`review.item.${index + 1}`}
                    style={{ animationDelay: `${index * 50}ms` }}
                    className="animate-bubble-pop rounded-2xl border border-border bg-muted/40 p-3.5 transition-smooth hover:border-primary/20 hover:bg-muted/60"
                  >
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-12">
                      <div className="col-span-2 sm:col-span-5">
                        <Label
                          htmlFor={`desc-${item.key}`}
                          className="text-xs text-muted-foreground"
                        >
                          Description
                        </Label>
                        <Input
                          id={`desc-${item.key}`}
                          data-ocid={`review.item_description_input.${index + 1}`}
                          value={item.description}
                          onChange={(e) =>
                            patchItem(item.key, { description: e.target.value })
                          }
                          className="mt-1 rounded-xl bg-card transition-smooth"
                          placeholder="Item description"
                          disabled={paid}
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <Label
                          htmlFor={`qty-${item.key}`}
                          className="text-xs text-muted-foreground"
                        >
                          Quantity
                        </Label>
                        <Input
                          id={`qty-${item.key}`}
                          data-ocid={`review.item_quantity_input.${index + 1}`}
                          value={item.quantity}
                          onChange={(e) =>
                            patchItem(item.key, { quantity: e.target.value })
                          }
                          className="amount mt-1 rounded-xl bg-card transition-smooth"
                          inputMode="numeric"
                          aria-invalid={!qtyOk}
                          min="0"
                          disabled={paid}
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <Label
                          htmlFor={`unit-${item.key}`}
                          className="text-xs text-muted-foreground"
                        >
                          Unit price
                        </Label>
                        <Input
                          id={`unit-${item.key}`}
                          data-ocid={`review.item_unit_price_input.${index + 1}`}
                          value={item.unitPrice}
                          onChange={(e) =>
                            patchItem(item.key, { unitPrice: e.target.value })
                          }
                          className="amount mt-1 rounded-xl bg-card transition-smooth"
                          inputMode="decimal"
                          aria-invalid={
                            !unitOk || priceOrZero(item.unitPrice) < 0n
                          }
                          min="0"
                          disabled={paid}
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <Label
                          htmlFor={`amt-${item.key}`}
                          className="text-xs text-muted-foreground"
                        >
                          Amount
                        </Label>
                        <Input
                          id={`amt-${item.key}`}
                          data-ocid={`review.item_amount_input.${index + 1}`}
                          value={centsToInput(amount)}
                          className="amount mt-1 rounded-xl bg-card transition-smooth"
                          readOnly
                          aria-readonly="true"
                        />
                      </div>
                      <div className="col-span-2 flex items-end justify-end sm:col-span-1">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          data-ocid={`review.remove_item_button.${index + 1}`}
                          onClick={() => removeItem(item.key)}
                          aria-label={`Remove line item ${index + 1}`}
                          disabled={paid}
                          className="press rounded-full text-muted-foreground transition-smooth hover:bg-destructive/10 hover:text-destructive"
                        >
                          <Trash2 className="size-4" aria-hidden="true" />
                        </Button>
                      </div>
                    </div>
                    {(!unitOk ||
                      !qtyOk ||
                      priceOrZero(item.unitPrice) < 0n) && (
                      <FieldError>
                        Enter a whole-number quantity and non-negative unit
                        price.
                      </FieldError>
                    )}
                  </div>
                );
              })}
              {draft.items.length === 0 && (
                <FieldError>
                  Add at least one line item before saving.
                </FieldError>
              )}
            </div>
          </div>

          {/* Actions */}
          <div className="mt-8 flex flex-col gap-3 border-t border-border pt-6 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-h-5 text-sm">
              {saveError && (
                <p
                  data-ocid="review.save_error"
                  className="font-medium text-destructive"
                >
                  {saveError}
                </p>
              )}
              {!saveError && savedNotice && (
                <p
                  data-ocid="review.saved_confirmation"
                  className="font-medium text-success"
                >
                  Corrections saved.
                </p>
              )}
              {(!draftIsSaved || currentInvoice.needsReview) && (
                <p className="font-medium text-muted-foreground">
                  Save corrections before approving.
                </p>
              )}
              {approveError && (
                <p
                  data-ocid="review.approve_error"
                  className="font-medium text-destructive"
                >
                  {approveError}
                </p>
              )}
              {deleteInvoice.isError && (
                <p role="alert" className="font-medium text-destructive">
                  {deleteInvoice.error.message}
                </p>
              )}
              {paid && (
                <p className="font-medium text-muted-foreground">
                  Paid invoices are locked to protect payment history.
                </p>
              )}
            </div>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Button
                type="button"
                variant="secondary"
                data-ocid="review.save_button"
                onClick={handleSave}
                disabled={!canSave || paid}
                className="press rounded-full border border-border bg-card text-foreground shadow-subtle transition-smooth hover:bg-muted hover:shadow-lift"
              >
                {updateInvoice.isPending ? "Saving…" : "Save corrections"}
              </Button>
              <Button
                type="button"
                data-ocid="review.approve_button"
                onClick={handleApprove}
                disabled={
                  approved ||
                  currentInvoice.needsReview ||
                  !draftIsSaved ||
                  !duplicateScanReady ||
                  (duplicates.length > 0 && !duplicateAcknowledged) ||
                  approveInvoice.isPending
                }
                className="press rounded-full bg-primary-gradient text-primary-foreground shadow-subtle transition-smooth hover:shadow-lift"
              >
                {approved
                  ? "Approved"
                  : approveInvoice.isPending
                    ? "Approving…"
                    : "Approve invoice"}
              </Button>
            </div>
          </div>
        </SurfaceCard>

        {/* Right: read-only summary */}
        <SurfaceCard className="h-fit p-6 shadow-glow lg:sticky lg:top-6">
          <h2 className="font-display text-lg font-semibold text-foreground">
            Summary
          </h2>
          <dl className="mt-4 space-y-3 text-sm">
            <div className="flex items-center justify-between gap-3">
              <dt className="text-muted-foreground">Items subtotal</dt>
              <dd
                data-ocid="review.summary_subtotal"
                className="amount font-medium text-foreground"
              >
                {subtotal !== null
                  ? formatCents(subtotal, draft.currency)
                  : "—"}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-3">
              <dt className="text-muted-foreground">Tax</dt>
              <dd
                data-ocid="review.summary_tax"
                className="amount font-medium text-foreground"
              >
                {formatCents(taxCents, draft.currency)}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-3">
              <dt className="text-muted-foreground">Discount</dt>
              <dd
                data-ocid="review.summary_discount"
                className="amount font-medium text-foreground"
              >
                {formatCents(discountCents, draft.currency)}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-3 border-t border-border pt-3">
              <dt className="font-medium text-foreground">Total</dt>
              <dd
                data-ocid="review.summary_total"
                className="amount text-base font-semibold text-foreground"
              >
                {formatCents(totalCents, draft.currency)}
              </dd>
            </div>
          </dl>

          <div
            data-ocid="review.summary_check"
            className={cn(
              "mt-5 rounded-2xl border px-3.5 py-3 text-sm font-medium transition-smooth",
              checkPassed
                ? "border-success/40 bg-success/10 text-success"
                : "border-warning/40 bg-warning/10 text-warning-foreground",
            )}
          >
            {checkPassed
              ? "Totals check passed."
              : "Numbers do not add up — check the fields below."}
          </div>
          {!checkPassed && expectedTotal !== null && (
            <p
              role="alert"
              data-ocid="review.audit_discrepancy"
              className="mt-2 rounded-xl border border-warning/40 bg-warning/10 px-3.5 py-3 text-sm text-warning-foreground"
            >
              {calculatedTotal > expectedTotal
                ? `Line items, tax and discount exceed the printed total by ${formatCents(calculatedTotal - expectedTotal, draft.currency)}.`
                : `The printed total exceeds the calculated amount by ${formatCents(expectedTotal - calculatedTotal, draft.currency)}.`}
            </p>
          )}
          {hasUnusualTax && (
            <output
              data-ocid="review.unusual_tax_warning"
              className="mt-2 rounded-xl border border-warning/40 bg-warning/10 px-3.5 py-3 text-sm text-warning-foreground"
            >
              Tax falls outside common Nepal 13% VAT or India GST slabs. Verify
              the tax line before approval.
            </output>
          )}
          {duplicates.length > 0 && (
            <div
              role="alert"
              data-ocid="review.duplicate_warning"
              className="mt-2 space-y-3 rounded-xl border border-destructive/35 bg-destructive/5 px-3.5 py-3 text-sm text-foreground"
            >
              <p className="font-medium">
                Possible duplicate invoice — check before approving or paying.
              </p>
              <ul className="list-inside list-disc text-muted-foreground">
                {duplicates.map((duplicate) => (
                  <li key={duplicate.id}>
                    {duplicate.referenceNumber || duplicate.invoiceNumber} ·{" "}
                    {duplicate.vendor || "Unknown vendor"} ·{" "}
                    {formatCents(duplicate.total, duplicate.currency)}
                  </li>
                ))}
              </ul>
              <label className="flex items-start gap-2 text-sm text-foreground">
                <input
                  type="checkbox"
                  checked={duplicateAcknowledged}
                  onChange={(event) =>
                    setDuplicateAcknowledged(event.target.checked)
                  }
                  className="mt-1 accent-primary"
                />
                I checked this potential duplicate and want to continue.
              </label>
            </div>
          )}
          {allInvoicesQuery.isLoading && (
            <output
              className="mt-2 block text-xs text-muted-foreground"
              aria-live="polite"
            >
              Checking your vault for possible duplicates…
            </output>
          )}
          {allInvoicesQuery.isError && (
            <p
              role="alert"
              data-ocid="review.duplicate_check_error"
              className="mt-2 rounded-xl border border-destructive/35 bg-destructive/5 px-3.5 py-3 text-sm text-destructive"
            >
              Pearly could not check for duplicate invoices. Retry before
              approving.{" "}
              <button
                type="button"
                onClick={() => void allInvoicesQuery.refetch()}
                className="font-semibold underline underline-offset-2"
              >
                Retry check
              </button>
            </p>
          )}

          <div className="mt-5 border-t border-border pt-5">
            <Button
              type="button"
              data-ocid="review.approve_and_share_button"
              disabled={
                sharePending ||
                updateInvoice.isPending ||
                approveInvoice.isPending ||
                !checkPassed ||
                !vendorValid ||
                !dateValid ||
                !taxValid ||
                !discountValid ||
                !reportedTotalValid ||
                !itemsValid ||
                paid ||
                !duplicateScanReady ||
                (duplicates.length > 0 && !duplicateAcknowledged)
              }
              onClick={() => void handleApproveAndShare()}
              className="mb-3 w-full rounded-full bg-primary-gradient text-primary-foreground shadow-subtle hover:shadow-lift press"
            >
              <Share2 className="size-4" aria-hidden="true" />
              {sharePending
                ? "Approving and creating link…"
                : "Approve & Generate Share Link"}
            </Button>
            {!shareLink ? (
              <Button
                type="button"
                variant="outline"
                data-ocid="review.share_button"
                disabled={sharePending || !draftIsSaved}
                onClick={() => void handleCreateShareLink()}
                className="w-full rounded-full border bg-card text-foreground hover:bg-muted"
              >
                <Share2 className="size-4" aria-hidden="true" />
                {sharePending ? "Creating link…" : "Create share link"}
              </Button>
            ) : (
              <div className="space-y-2">
                <label
                  htmlFor="invoice-share-link"
                  className="text-xs font-medium uppercase tracking-wider text-muted-foreground"
                >
                  Read-only share link
                </label>
                <Input
                  id="invoice-share-link"
                  data-ocid="review.share_link_input"
                  readOnly
                  value={shareLink}
                  className="rounded-xl text-xs"
                />
                <Button
                  type="button"
                  variant="outline"
                  data-ocid="review.copy_share_link_button"
                  onClick={() => void handleCopyShareLink()}
                  className="w-full rounded-full border bg-card text-foreground hover:bg-muted"
                >
                  <Copy className="size-4" aria-hidden="true" />
                  {shareCopied ? "Link copied" : "Copy link"}
                </Button>
                <p className="text-xs text-muted-foreground">
                  Anyone with the complete link can view this invoice.
                </p>
              </div>
            )}
            {!draftIsSaved && !shareLink && (
              <p className="mt-2 text-xs text-muted-foreground">
                Save corrections before creating a share link.
              </p>
            )}
            {shareError && (
              <p
                data-ocid="review.share_error"
                role="alert"
                className="mt-2 text-xs text-destructive"
              >
                {shareError}
              </p>
            )}
          </div>
        </SurfaceCard>
      </div>
    </PageContainer>
  );
}

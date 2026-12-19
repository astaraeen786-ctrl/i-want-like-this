import type {
  ExportInvoice,
  Id,
  Invoice,
  InvoiceSummary,
  LineItem,
} from "@/backend";
import { useBackendActor } from "@/lib/actor";
import { unwrapResult } from "@/lib/invoice-result";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

export const invoiceKeys = {
  all: ["invoices"] as const,
  list: () => [...invoiceKeys.all, "list"] as const,
  detail: (id: Id) => [...invoiceKeys.all, "detail", id.toString()] as const,
  export: () => [...invoiceKeys.all, "export"] as const,
};

/** The signed-in user's invoices, newest first. */
export function useInvoices() {
  const { actor, isFetching } = useBackendActor();
  return useQuery<InvoiceSummary[]>({
    queryKey: invoiceKeys.list(),
    queryFn: async () => {
      if (!actor) return [];
      return actor.listInvoices();
    },
    enabled: !!actor && !isFetching,
  });
}

/** The signed-in user's own approved invoices, scoped and sorted by the backend. */
export function useApprovedInvoicesForExport() {
  const { actor, isFetching } = useBackendActor();
  return useQuery<ExportInvoice[]>({
    queryKey: invoiceKeys.export(),
    queryFn: async () => {
      if (!actor) return [];
      return actor.listApprovedInvoicesForExport();
    },
    enabled: !!actor && !isFetching,
  });
}

/** A single invoice by id. */
export function useInvoice(id: Id | undefined) {
  const { actor, isFetching } = useBackendActor();
  return useQuery<Invoice>({
    queryKey: invoiceKeys.detail(id ?? 0n),
    queryFn: async () => {
      if (!actor || id === undefined)
        throw new Error("Invoice is not available");
      return unwrapResult(await actor.getInvoice(id));
    },
    enabled: !!actor && !isFetching && id !== undefined,
  });
}

export interface UploadInvoiceInput {
  fileName: string;
  fileHash: string;
  pdfText: string;
}

/** Create an invoice record from an already-stored PDF hash and its text. */
export function useUploadInvoice() {
  const { actor } = useBackendActor();
  const queryClient = useQueryClient();
  return useMutation<Invoice, Error, UploadInvoiceInput>({
    mutationFn: async ({ fileName, fileHash, pdfText }) => {
      if (!actor) throw new Error("Backend is not ready");
      return unwrapResult(
        await actor.uploadInvoice(fileName, fileHash, pdfText),
      );
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: invoiceKeys.all });
    },
  });
}

export interface UpdateInvoiceInput {
  id: Id;
  vendor: string;
  invoiceDate: string;
  items: LineItem[];
  tax: bigint;
  total: bigint;
}

/** Save corrections to an invoice and re-run the totals check. */
export function useUpdateInvoice() {
  const { actor } = useBackendActor();
  const queryClient = useQueryClient();
  return useMutation<Invoice, Error, UpdateInvoiceInput>({
    mutationFn: async ({ id, vendor, invoiceDate, items, tax, total }) => {
      if (!actor) throw new Error("Backend is not ready");
      return unwrapResult(
        await actor.updateInvoice(id, vendor, invoiceDate, items, tax, total),
      );
    },
    onSuccess: (invoice) => {
      void queryClient.invalidateQueries({ queryKey: invoiceKeys.all });
      queryClient.setQueryData(invoiceKeys.detail(invoice.id), invoice);
    },
  });
}

/** Approve an invoice; its approved state persists on the backend. */
export function useApproveInvoice() {
  const { actor } = useBackendActor();
  const queryClient = useQueryClient();
  return useMutation<Invoice, Error, Id>({
    mutationFn: async (id) => {
      if (!actor) throw new Error("Backend is not ready");
      return unwrapResult(await actor.approveInvoice(id));
    },
    onSuccess: (invoice) => {
      void queryClient.invalidateQueries({ queryKey: invoiceKeys.all });
      queryClient.setQueryData(invoiceKeys.detail(invoice.id), invoice);
    },
  });
}

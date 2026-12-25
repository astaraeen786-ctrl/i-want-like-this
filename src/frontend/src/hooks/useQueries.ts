import {
  approveLocalInvoice,
  createLocalInvoice,
  deleteLocalInvoice,
  getLocalInvoice,
  listApprovedLocalInvoices,
  listLocalInvoices,
  markLocalInvoicePaid,
  updateLocalInvoice,
} from "@/services/localInvoices";
import type {
  ExportInvoice,
  Id,
  Invoice,
  InvoiceDraftUpdate,
  InvoiceSummary,
} from "@/types";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

export const invoiceKeys = {
  all: ["invoices"] as const,
  list: () => [...invoiceKeys.all, "list"] as const,
  detail: (id: Id) => [...invoiceKeys.all, "detail", id] as const,
  export: () => [...invoiceKeys.all, "export"] as const,
};

/** Every invoice belongs to this encrypted browser vault. */
export function useInvoices() {
  return useQuery<InvoiceSummary[]>({
    queryKey: invoiceKeys.list(),
    queryFn: listLocalInvoices,
  });
}

export function useApprovedInvoicesForExport() {
  return useQuery<ExportInvoice[]>({
    queryKey: invoiceKeys.export(),
    queryFn: listApprovedLocalInvoices,
  });
}

export function useInvoice(id: Id | undefined) {
  return useQuery<Invoice>({
    queryKey: invoiceKeys.detail(id ?? ""),
    queryFn: async () => {
      if (!id) throw new Error("Invoice is not available.");
      const invoice = await getLocalInvoice(id);
      if (!invoice) throw new Error("Invoice not found in this browser.");
      return invoice;
    },
    enabled: id !== undefined,
  });
}

export interface UploadInvoiceInput {
  file: File;
  pdfText: string;
  extracted?: Parameters<typeof createLocalInvoice>[2];
}

export function useUploadInvoice() {
  const queryClient = useQueryClient();
  return useMutation<Invoice, Error, UploadInvoiceInput>({
    mutationFn: ({ file, pdfText, extracted }) =>
      createLocalInvoice(file, pdfText, extracted),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: invoiceKeys.all }),
  });
}

export function useUpdateInvoice() {
  const queryClient = useQueryClient();
  return useMutation<Invoice, Error, InvoiceDraftUpdate>({
    mutationFn: updateLocalInvoice,
    onSuccess: (invoice) => {
      void queryClient.invalidateQueries({ queryKey: invoiceKeys.all });
      queryClient.setQueryData(invoiceKeys.detail(invoice.id), invoice);
    },
  });
}

export function useApproveInvoice() {
  const queryClient = useQueryClient();
  return useMutation<Invoice, Error, Id>({
    mutationFn: approveLocalInvoice,
    onSuccess: (invoice) => {
      void queryClient.invalidateQueries({ queryKey: invoiceKeys.all });
      queryClient.setQueryData(invoiceKeys.detail(invoice.id), invoice);
    },
  });
}

export function useMarkInvoicePaid() {
  const queryClient = useQueryClient();
  return useMutation<Invoice, Error, Id>({
    mutationFn: markLocalInvoicePaid,
    onSuccess: (invoice) => {
      void queryClient.invalidateQueries({ queryKey: invoiceKeys.all });
      queryClient.setQueryData(invoiceKeys.detail(invoice.id), invoice);
    },
  });
}

export function useDeleteInvoice() {
  const queryClient = useQueryClient();
  return useMutation<void, Error, Id>({
    mutationFn: deleteLocalInvoice,
    onSuccess: (_result, id) => {
      queryClient.removeQueries({ queryKey: invoiceKeys.detail(id) });
      void queryClient.invalidateQueries({ queryKey: invoiceKeys.all });
    },
  });
}

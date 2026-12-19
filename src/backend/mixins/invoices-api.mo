import Map "mo:core/Map";
import Principal "mo:core/Principal";
import Result "mo:core/Result";
import Types "../types/common";
import InvoicesLib "../lib/invoices";
import Extraction "../lib/extraction";

mixin (
  invoices : Map.Map<Types.Id, Types.Invoice>,
  counters : InvoicesLib.Counters,
) {
  /// Upload an invoice: store the record, extract fields via backend inference,
  /// run the arithmetic check, and return the created invoice.
  public shared ({ caller }) func uploadInvoice(
    fileName : Text,
    fileHash : Text,
    pdfText : Text,
  ) : async Result.Result<Types.Invoice, Types.InvoiceError> {
    if (caller.isAnonymous()) { return #err(#notSignedIn) };
    let extracted = switch (await* Extraction.extract<system>(pdfText)) {
      case (?e) { e };
      case null {
        {
          vendor = "";
          invoiceDate = "";
          items = [];
          tax = 0;
          total = 0;
        };
      };
    };
    #ok(InvoicesLib.create(invoices, counters, caller, fileName, fileHash, extracted));
  };

  /// List the caller's own invoices, newest first.
  public query ({ caller }) func listInvoices() : async [Types.InvoiceSummary] {
    if (caller.isAnonymous()) { return [] };
    InvoicesLib.list(invoices, caller);
  };

  /// Fetch one caller-owned invoice.
  public query ({ caller }) func getInvoice(id : Types.Id) : async Result.Result<Types.Invoice, Types.InvoiceError> {
    if (caller.isAnonymous()) { return #err(#notSignedIn) };
    InvoicesLib.get(invoices, caller, id);
  };

  /// Save corrections to a caller-owned invoice and re-run the check.
  public shared ({ caller }) func updateInvoice(
    id : Types.Id,
    vendor : Text,
    invoiceDate : Text,
    items : [Types.LineItem],
    tax : Int,
    total : Int,
  ) : async Result.Result<Types.Invoice, Types.InvoiceError> {
    if (caller.isAnonymous()) { return #err(#notSignedIn) };
    InvoicesLib.update(invoices, caller, id, vendor, invoiceDate, items, tax, total);
  };

  /// Approve a caller-owned invoice.
  public shared ({ caller }) func approveInvoice(id : Types.Id) : async Result.Result<Types.Invoice, Types.InvoiceError> {
    if (caller.isAnonymous()) { return #err(#notSignedIn) };
    InvoicesLib.approve(invoices, caller, id);
  };

  /// Query. The caller's own approved invoices for CSV export, ordered by
  /// `invoiceDate` then `id`. Empty for anonymous callers.
  public query ({ caller }) func listApprovedInvoicesForExport() : async [Types.ExportInvoice] {
    if (caller.isAnonymous()) { return [] };
    InvoicesLib.listApprovedForExport(invoices, caller);
  };
};

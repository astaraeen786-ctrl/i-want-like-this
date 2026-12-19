import Map "mo:core/Map";
import Nat "mo:core/Nat";
import Principal "mo:core/Principal";
import Result "mo:core/Result";
import Time "mo:core/Time";
import Types "../types/common";

module {
  /// Mutable counters shared with the actor (passed by reference).
  public type Counters = {
    var nextInvoiceId : Nat;
  };

  /// Fields the AI extraction produces for a new invoice.
  public type Extracted = {
    vendor : Text;
    invoiceDate : Text;
    items : [Types.LineItem];
    tax : Int;
    total : Int;
  };

  /// Derive the display status from the stored flags.
  public func statusOf(invoice : Types.Invoice) : Types.InvoiceStatus {
    if (invoice.approved) {
      #approved;
    } else if (invoice.needsReview) {
      #needsReview;
    } else {
      #ready;
    };
  };

  /// Arithmetic check in integer cents: sum(item.amount) + tax == total.
  /// Returns true when the invoice needs review (i.e. the check fails).
  public func needsReview(items : [Types.LineItem], tax : Int, total : Int) : Bool {
    var sum : Int = 0;
    for (item in items.values()) {
      sum += item.amount;
    };
    sum + tax != total;
  };

  /// Build and store a new invoice for `owner` from extracted fields.
  public func create(
    invoices : Map.Map<Types.Id, Types.Invoice>,
    counters : Counters,
    owner : Principal,
    fileName : Text,
    fileHash : Text,
    extracted : Extracted,
  ) : Types.Invoice {
    let id = counters.nextInvoiceId;
    counters.nextInvoiceId += 1;
    let now = Time.now();
    let invoice : Types.Invoice = {
      id;
      owner;
      vendor = extracted.vendor;
      invoiceDate = extracted.invoiceDate;
      items = extracted.items;
      tax = extracted.tax;
      total = extracted.total;
      needsReview = needsReview(extracted.items, extracted.tax, extracted.total);
      approved = false;
      fileName;
      fileHash;
      createdAt = now;
      updatedAt = now;
    };
    invoices.add(id, invoice);
    invoice;
  };

  /// Caller-owned invoices, newest first.
  public func list(
    invoices : Map.Map<Types.Id, Types.Invoice>,
    owner : Principal,
  ) : [Types.InvoiceSummary] {
    let owned = invoices.values().filter(func(inv) = Principal.equal(inv.owner, owner)).toArray();
    let sorted = owned.sort(func(a, b) {
      if (a.createdAt > b.createdAt) { #less } else if (a.createdAt < b.createdAt) {
        #greater;
      } else if (a.id > b.id) { #less } else if (a.id < b.id) { #greater } else { #equal };
    });
    sorted.map(func(inv) = {
      id = inv.id;
      vendor = inv.vendor;
      invoiceDate = inv.invoiceDate;
      total = inv.total;
      status = statusOf(inv);
      fileName = inv.fileName;
      createdAt = inv.createdAt;
      updatedAt = inv.updatedAt;
    });
  };

  /// A caller-owned invoice, or an error when missing / not owned.
  public func get(
    invoices : Map.Map<Types.Id, Types.Invoice>,
    owner : Principal,
    id : Types.Id,
  ) : Result.Result<Types.Invoice, Types.InvoiceError> {
    switch (invoices.get(id)) {
      case (null) { #err(#notFound) };
      case (?inv) {
        if (Principal.equal(inv.owner, owner)) { #ok(inv) } else { #err(#notOwner) };
      };
    };
  };

  /// Save corrections to a caller-owned invoice and re-run the check.
  public func update(
    invoices : Map.Map<Types.Id, Types.Invoice>,
    owner : Principal,
    id : Types.Id,
    vendor : Text,
    invoiceDate : Text,
    items : [Types.LineItem],
    tax : Int,
    total : Int,
  ) : Result.Result<Types.Invoice, Types.InvoiceError> {
    switch (invoices.get(id)) {
      case (null) { #err(#notFound) };
      case (?inv) {
        if (not Principal.equal(inv.owner, owner)) {
          #err(#notOwner);
        } else {
          let updated : Types.Invoice = {
            inv with
            vendor;
            invoiceDate;
            items;
            tax;
            total;
            needsReview = needsReview(items, tax, total);
            updatedAt = Time.now();
          };
          invoices.add(id, updated);
          #ok(updated);
        };
      };
    };
  };

  /// Caller-owned approved invoices for CSV export, ordered by `invoiceDate`
  /// ascending then `id` ascending (deterministic). Only `approved = true`.
  public func listApprovedForExport(
    invoices : Map.Map<Types.Id, Types.Invoice>,
    owner : Principal,
  ) : [Types.ExportInvoice] {
    let owned = invoices.values().filter(func(inv) = Principal.equal(inv.owner, owner) and inv.approved).toArray();
    let sorted = owned.sort(func(a, b) {
      if (a.invoiceDate < b.invoiceDate) { #less } else if (a.invoiceDate > b.invoiceDate) {
        #greater;
      } else if (a.id < b.id) { #less } else if (a.id > b.id) { #greater } else { #equal };
    });
    sorted.map(func(inv) = {
      id = inv.id;
      vendor = inv.vendor;
      invoiceDate = inv.invoiceDate;
      tax = inv.tax;
      total = inv.total;
      status = #approved;
    });
  };

  /// Mark a caller-owned invoice approved.
  public func approve(
    invoices : Map.Map<Types.Id, Types.Invoice>,
    owner : Principal,
    id : Types.Id,
  ) : Result.Result<Types.Invoice, Types.InvoiceError> {
    switch (invoices.get(id)) {
      case (null) { #err(#notFound) };
      case (?inv) {
        if (not Principal.equal(inv.owner, owner)) {
          #err(#notOwner);
        } else if (inv.approved) {
          #ok(inv);
        } else {
          let updated : Types.Invoice = {
            inv with
            approved = true;
            updatedAt = Time.now();
          };
          invoices.add(id, updated);
          #ok(updated);
        };
      };
    };
  };
};

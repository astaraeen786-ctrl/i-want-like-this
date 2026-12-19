import AccessControl "mo:caffeineai-authorization/access-control";
import Map "mo:core/Map";
import Principal "mo:core/Principal";

module {
  public type OldActor = {
    accessControlState : AccessControl.AccessControlState;
    conversations : Map.Map<Nat, { id : Nat; owner : Principal; title : Text; createdAt : Int; updatedAt : Int }>;
    messages : Map.Map<Nat, { id : Nat; conversationId : Nat; role : { #user; #assistant }; content : Text; createdAt : Int }>;
    counters : { var nextConversationId : Nat; var nextMessageId : Nat };
    invoices : Map.Map<Nat, Invoice>;
    invoiceCounters : { var nextInvoiceId : Nat };
    ownerContacts : Map.Map<Principal, OldOwnerContact>;
    emailCodes : Map.Map<Principal, EmailCode>;
  };

  public type LineItem = {
    description : Text;
    quantity : Nat;
    unitPrice : Int;
    amount : Int;
  };

  public type Invoice = {
    id : Nat;
    owner : Principal;
    vendor : Text;
    invoiceDate : Text;
    items : [LineItem];
    tax : Int;
    total : Int;
    needsReview : Bool;
    approved : Bool;
    fileName : Text;
    fileHash : Text;
    createdAt : Int;
    updatedAt : Int;
  };

  public type OldOwnerContact = {
    phone : Text;
    email : Text;
    emailVerified : Bool;
    updatedAt : Int;
  };

  public type OwnerContact = {
    phone : Text;
    email : Text;
    emailVerified : Bool;
    phoneProvided : Bool;
    updatedAt : Int;
  };

  public type EmailCode = {
    email : Text;
    code : Text;
    expiresAt : Int;
    attempts : Nat;
  };

  public type NewActor = {
    accessControlState : AccessControl.AccessControlState;
    conversations : Map.Map<Nat, { id : Nat; owner : Principal; title : Text; createdAt : Int; updatedAt : Int }>;
    messages : Map.Map<Nat, { id : Nat; conversationId : Nat; role : { #user; #assistant }; content : Text; createdAt : Int }>;
    counters : { var nextConversationId : Nat; var nextMessageId : Nat };
    invoices : Map.Map<Nat, Invoice>;
    invoiceCounters : { var nextInvoiceId : Nat };
    ownerContacts : Map.Map<Principal, OwnerContact>;
    emailCodes : Map.Map<Principal, EmailCode>;
    verifiedEmails : Map.Map<Principal, Text>;
  };

  public func migration(old : OldActor) : NewActor {
    {
      accessControlState = old.accessControlState;
      conversations = old.conversations;
      messages = old.messages;
      counters = old.counters;
      invoices = old.invoices;
      invoiceCounters = old.invoiceCounters;
      ownerContacts = old.ownerContacts.map(
        func(_, c) {
          {
            phone = c.phone;
            email = c.email;
            emailVerified = c.emailVerified;
            phoneProvided = c.phone != "";
            updatedAt = c.updatedAt;
          };
        }
      );
      emailCodes = old.emailCodes;
      verifiedEmails = Map.empty();
    };
  };
};

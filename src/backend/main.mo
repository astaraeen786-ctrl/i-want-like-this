import AccessControl "mo:caffeineai-authorization/access-control";
import MixinAuthorization "mo:caffeineai-authorization/MixinAuthorization";
import Verify "mo:identity-attributes/Internal/Verify";
import Expose "mo:caffeineai-oql/Expose";
import Entity "mo:caffeineai-oql/Entity";
import NatValue "mo:caffeineai-oql/NatValue";
import IntValue "mo:caffeineai-oql/IntValue";
import TextValue "mo:caffeineai-oql/TextValue";
import BoolValue "mo:caffeineai-oql/BoolValue";
import PrincipalValue "mo:caffeineai-oql/PrincipalValue";
import Map "mo:core/Map";
import Principal "mo:core/Principal";
import Types "types/common";
import ConversationsApi "mixins/conversations-api";
import AssistantApi "mixins/assistant-api";
import OwnerApi "mixins/owner-api";
import InferenceApi "mixins/inference-api";
import InvoicesApi "mixins/invoices-api";
import ApiDocMixin "mixins/api-doc";
import MixinObjectStorage "mo:caffeineai-object-storage/Mixin";

actor {
  let accessControlState : AccessControl.AccessControlState;
  let conversations : Map.Map<Types.Id, Types.Conversation>;
  let messages : Map.Map<Types.Id, Types.Message>;
  let counters : { var nextConversationId : Nat; var nextMessageId : Nat };
  let invoices : Map.Map<Types.Id, Types.Invoice>;
  let invoiceCounters : { var nextInvoiceId : Nat };
  let ownerContacts : Map.Map<Principal, Types.OwnerContact>;
  let emailCodes : Map.Map<Principal, Types.EmailCode>;
  let verifiedEmails : Map.Map<Principal, Text>;

  transient let samplePrincipal = Principal.fromText("aaaaa-aa");

  func onAttributesVerified(caller : Principal, attrs : Verify.IdentityAttributes) : () {
    switch (attrs.email) {
      case (null) {};
      case (?email) { verifiedEmails.add(caller, email) };
    };
  };

  include MixinObjectStorage();
  include MixinAuthorization(accessControlState, ?onAttributesVerified);
  include ConversationsApi(conversations, messages, counters);
  include AssistantApi(conversations, messages, counters);
  include OwnerApi(ownerContacts, emailCodes, verifiedEmails);
  include InferenceApi();
  include InvoicesApi(invoices, invoiceCounters);
  include ApiDocMixin();
  include Expose({
    entities = [
      Entity.manual<Types.Invoice>("invoice", func() = invoices.values(), "Invoice", "id")
        .sample({
          id = 0;
          owner = samplePrincipal;
          vendor = "";
          invoiceDate = "";
          items = [];
          tax = 0;
          total = 0;
          needsReview = false;
          approved = false;
          fileName = "";
          fileHash = "";
          createdAt = 0;
          updatedAt = 0;
        })
        .payload("id", func(inv) = inv.id)
        .payload("owner", func(inv) = inv.owner)
        .payload("vendor", func(inv) = inv.vendor)
        .payload("invoiceDate", func(inv) = inv.invoiceDate)
        .payload("itemCount", func(inv) = inv.items.size())
        .payload("tax", func(inv) = inv.tax)
        .payload("total", func(inv) = inv.total)
        .payload("needsReview", func(inv) = inv.needsReview)
        .payload("approved", func(inv) = inv.approved)
        .payload("fileName", func(inv) = inv.fileName)
        .payload("createdAt", func(inv) = inv.createdAt)
        .payload("updatedAt", func(inv) = inv.updatedAt)
        .ownedBy("owner")
        .scopedPerUser()
        .build(),
    ];
  });
};

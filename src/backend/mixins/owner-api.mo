import Map "mo:core/Map";
import Principal "mo:core/Principal";
import Result "mo:core/Result";
import Runtime "mo:core/Runtime";
import Types "../types/common";
import OwnerLib "../lib/owner";

mixin (
  ownerContacts : Map.Map<Principal, Types.OwnerContact>,
  emailCodes : Map.Map<Principal, Types.EmailCode>,
  verifiedEmails : Map.Map<Principal, Text>,
) {
  /// The caller's own saved contact details, or null when none is saved.
  public query ({ caller }) func getOwnerContact() : async ?Types.OwnerContactView {
    if (caller.isAnonymous()) { return null };
    OwnerLib.getOwnerContact(ownerContacts, emailCodes, verifiedEmails, caller);
  };

  /// Save the caller's phone. The email comes from the sign-in verified email.
  public shared ({ caller }) func saveOwnerContact(
    phone : Text,
  ) : async Result.Result<Types.OwnerContactView, Types.OwnerError> {
    if (caller.isAnonymous()) { Runtime.trap("Sign in to save your contact details") };
    OwnerLib.saveOwnerContact<system>(ownerContacts, emailCodes, verifiedEmails, caller, phone);
  };

  /// Issue a verification code for the caller's sign-in email. The success
  /// result includes the generated code so the signed-in owner can confirm it.
  public shared ({ caller }) func requestEmailVerification() : async Result.Result<Types.VerificationRequest, Types.OwnerError> {
    if (caller.isAnonymous()) { Runtime.trap("Sign in to verify your email") };
    await OwnerLib.requestEmailVerification<system>(ownerContacts, emailCodes, verifiedEmails, caller);
  };

  /// Confirm the caller's email with a submitted code.
  public shared ({ caller }) func verifyOwnerEmail(code : Text) : async Result.Result<Types.OwnerContactView, Types.OwnerError> {
    if (caller.isAnonymous()) { Runtime.trap("Sign in to verify your email") };
    OwnerLib.verifyOwnerEmail(ownerContacts, emailCodes, caller, code);
  };
};

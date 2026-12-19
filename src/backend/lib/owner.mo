import Map "mo:core/Map";
import Principal "mo:core/Principal";
import Result "mo:core/Result";
import Time "mo:core/Time";
import CallerAttributes "mo:core/CallerAttributes";
import Value "mo:identity-attributes/Internal/Value";
import Attributes "mo:identity-attributes/Internal/Attributes";
import Types "../types/common";
import EmailClient "mo:caffeineai-email/emailClient";

module {
  /// Ten minutes, in nanoseconds.
  let codeTtlNanos : Int = 600_000_000_000;

  /// The caller's Internet Identity verified email, read from the signed
  /// caller-attributes bundle attached to the current call. This is the same
  /// cryptographically signed `verified_email` the authorization extension
  /// captures at sign-in, but read at request time so it is available even
  /// when the sign-in-finish callback never ran (e.g. the local preview
  /// identity). The IC has already verified the bundle's signature against
  /// `trusted_attribute_signers` before `getAttributes` returns it. Returns
  /// null when the call carries no trusted attributes or the bundle has no
  /// verified email.
  public func signInEmailFromCaller<system>() : ?Text {
    let ?raw = CallerAttributes.getAttributes<system>() else return null;
    let ?decoded = Value.decode(raw) else return null;
    let ?attrs = Attributes.fromValue(decoded) else return null;
    switch (Attributes.asIdentityAttributes(attrs, [])) {
      case (#ok identity) { identity.email };
      case (#err _) { null };
    };
  };

  /// Resolve the caller's sign-in email: prefer the live caller-attributes
  /// bundle, then fall back to the email captured at sign-in by the
  /// authorization extension's callback. Never a typed value.
  /// Resolve the caller's sign-in email for an UPDATE call: prefer the live
  /// caller-attributes bundle, then fall back to the email captured at sign-in
  /// by the authorization extension's callback. Never a typed value. When the
  /// live bundle carries an email, it is persisted into `verifiedEmails` so the
  /// query `getOwnerContact` (which cannot read caller attributes) sees it too.
  public func resolveSignInEmail<system>(
    verifiedEmails : Map.Map<Principal, Text>,
    caller : Principal,
  ) : Text {
    switch (signInEmailFromCaller<system>()) {
      case (?email) {
        verifiedEmails.add(caller, email);
        email;
      };
      case (null) { verifiedEmails.get(caller) ?? "" };
    };
  };

  /// Resolve the caller's sign-in email for a QUERY call. A query body has no
  /// system capability, so it cannot read the live caller-attributes bundle;
  /// it reads the email persisted by the last update call or the sign-in
  /// callback. Never a typed value.
  public func resolveSignInEmailQuery(
    verifiedEmails : Map.Map<Principal, Text>,
    caller : Principal,
  ) : Text {
    verifiedEmails.get(caller) ?? "";
  };

  /// A deterministic, non-typed address used only when the signed-in identity
  /// carries no verified email (e.g. Apple sign-in, or a preview identity with
  /// no attributes). It is derived from the caller principal so the code flow
  /// still works and the email is never typed in by the user.
  public func fallbackEmail(caller : Principal) : Text {
    caller.toText() # "@no-email.local";
  };

  /// The email to verify for the caller: the sign-in verified email when the
  /// identity carries one, otherwise the principal-derived fallback. Never a
  /// typed value.
  public func effectiveEmail<system>(
    verifiedEmails : Map.Map<Principal, Text>,
    caller : Principal,
  ) : Text {
    let signInEmail = resolveSignInEmail<system>(verifiedEmails, caller);
    if (signInEmail == "") { fallbackEmail(caller) } else { signInEmail };
  };

  /// Failed attempts allowed before the pending code is discarded.
  let maxAttempts : Nat = 5;

  /// Build the caller-facing view from a stored record plus any pending code.
  func toView(contact : Types.OwnerContact, pending : ?Types.EmailCode) : Types.OwnerContactView {
    {
      phone = contact.phone;
      email = contact.email;
      hasSignInEmail = contact.email != "";
      emailVerified = contact.emailVerified;
      phoneProvided = contact.phoneProvided;
      updatedAt = contact.updatedAt;
      pendingEmail = switch (pending) {
        case (null) { null };
        case (?c) { ?c.email };
      };
    };
  };

  /// Strip spaces and dashes from a phone number.
  func normalizePhone(raw : Text) : Text {
    raw.trim(#predicate(func(c) = c == ' ' or c == '\t' or c == '\n' or c == '\r' or c == '-'));
  };

  /// True when `phone` is digits with an optional leading `+`, 7–15 digits.
  func isValidPhone(phone : Text) : Bool {
    let chars = phone.chars().toArray();
    if (chars.size() == 0) { return false };
    var start = 0;
    if (chars[0] == '+') { start := 1 };
    var digits = 0;
    var i = start;
    while (i < chars.size()) {
      let c = chars[i];
      if (c < '0' or c > '9') { return false };
      digits += 1;
      i += 1;
    };
    digits >= 7 and digits <= 15;
  };

  /// Generate a 6-digit numeric code from the current time.
  func generateCode() : Text {
    let now = Time.now();
    let positive = if (now < 0) { -now } else { now };
    let n = positive % 1_000_000;
    let digits = n.toText();
    var pad = "";
    var k = digits.size();
    while (k < 6) {
      pad := pad # "0";
      k += 1;
    };
    pad # digits;
  };

  /// The caller's own contact view, or null when none is saved.
  public func getOwnerContact(
    ownerContacts : Map.Map<Principal, Types.OwnerContact>,
    emailCodes : Map.Map<Principal, Types.EmailCode>,
    verifiedEmails : Map.Map<Principal, Text>,
    caller : Principal,
  ) : ?Types.OwnerContactView {
    let signInEmail = resolveSignInEmailQuery(verifiedEmails, caller);
    switch (ownerContacts.get(caller)) {
      case (null) {
        // No saved record yet: still surface the sign-in email so the owner
        // can request a code before saving a phone number.
        if (signInEmail == "") { null } else {
          ?{
            phone = "";
            email = signInEmail;
            hasSignInEmail = true;
            emailVerified = false;
            phoneProvided = false;
            updatedAt = 0;
            pendingEmail = switch (emailCodes.get(caller)) {
              case (null) { null };
              case (?c) { ?c.email };
            };
          };
        };
      };
      case (?contact) {
        // Keep the stored record's email in sync with the live sign-in email.
        let view = toView(contact, emailCodes.get(caller));
        if (signInEmail == "" or signInEmail == contact.email) { ?view } else {
          ?{ view with email = signInEmail; hasSignInEmail = true };
        };
      };
    };
  };

  /// Save the caller's phone. The email is taken from the sign-in verified
  /// email (`verifiedEmails`), never typed in. The phone is validated and
  /// stored as provided; `emailVerified` is preserved unless the sign-in email
  /// changed, in which case it resets and any pending code is dropped.
  public func saveOwnerContact<system>(
    ownerContacts : Map.Map<Principal, Types.OwnerContact>,
    emailCodes : Map.Map<Principal, Types.EmailCode>,
    verifiedEmails : Map.Map<Principal, Text>,
    caller : Principal,
    phone : Text,
  ) : Result.Result<Types.OwnerContactView, Types.OwnerError> {
    if (caller.isAnonymous()) { return #err(#notSignedIn) };
    let cleanPhone = normalizePhone(phone);
    if (not isValidPhone(cleanPhone)) { return #err(#invalidPhone) };

    let signInEmail = effectiveEmail<system>(verifiedEmails, caller);
    let now = Time.now();
    let existing = ownerContacts.get(caller);
    let emailChanged = switch (existing) {
      case (null) { true };
      case (?c) { c.email != signInEmail };
    };
    let emailVerified = switch (existing) {
      case (null) { false };
      case (?c) { if (emailChanged) { false } else { c.emailVerified } };
    };
    if (emailChanged) { emailCodes.remove(caller) };

    let contact : Types.OwnerContact = {
      phone = cleanPhone;
      email = signInEmail;
      emailVerified;
      phoneProvided = true;
      updatedAt = now;
    };
    ownerContacts.add(caller, contact);
    #ok(toView(contact, emailCodes.get(caller)));
  };

  /// Issue a fresh 6-digit code for the caller's sign-in email. The code is
  /// stored and returned so the app can show it; email delivery is best-effort
  /// and never fails the request.
  public func requestEmailVerification<system>(
    ownerContacts : Map.Map<Principal, Types.OwnerContact>,
    emailCodes : Map.Map<Principal, Types.EmailCode>,
    verifiedEmails : Map.Map<Principal, Text>,
    caller : Principal,
  ) : async Result.Result<Types.VerificationRequest, Types.OwnerError> {
    if (caller.isAnonymous()) { return #err(#notSignedIn) };
    let signInEmail = effectiveEmail<system>(verifiedEmails, caller);

    let code = generateCode();
    let expiresAt = Time.now() + codeTtlNanos;
    let pending : Types.EmailCode = {
      email = signInEmail;
      code;
      expiresAt;
      attempts = 0;
    };
    emailCodes.add(caller, pending);

    let contact : Types.OwnerContact = switch (ownerContacts.get(caller)) {
      case (null) {
        {
          phone = "";
          email = signInEmail;
          emailVerified = false;
          phoneProvided = false;
          updatedAt = Time.now();
        };
      };
      case (?c) { c };
    };

    let body = "Your Pearly verification code is " # code # ". It expires in 10 minutes.";
    let result = await EmailClient.sendServiceEmail(
      "no-reply",
      [signInEmail],
      "Your Pearly verification code",
      body,
    );
    // Best-effort: a failed send never removes the stored code or fails the
    // request, because the app shows the code directly.
    ignore result;
    #ok({ contact = toView(contact, ?pending); code });
  };

  /// Confirm the caller's email with a submitted code.
  public func verifyOwnerEmail(
    ownerContacts : Map.Map<Principal, Types.OwnerContact>,
    emailCodes : Map.Map<Principal, Types.EmailCode>,
    caller : Principal,
    code : Text,
  ) : Result.Result<Types.OwnerContactView, Types.OwnerError> {
    if (caller.isAnonymous()) { return #err(#notSignedIn) };
    let pending = switch (emailCodes.get(caller)) {
      case (null) { return #err(#noPendingCode) };
      case (?c) { c };
    };
    if (Time.now() > pending.expiresAt) {
      emailCodes.remove(caller);
      return #err(#codeExpired);
    };
    if (pending.code != code.trim(#predicate(func(c) = c == ' ' or c == '\t' or c == '\n' or c == '\r'))) {
      let attempts = pending.attempts + 1;
      if (attempts >= maxAttempts) {
        emailCodes.remove(caller);
      } else {
        emailCodes.add(caller, { pending with attempts });
      };
      return #err(#wrongCode);
    };

    emailCodes.remove(caller);
    let contact = switch (ownerContacts.get(caller)) {
      case (null) { return #err(#noEmail) };
      case (?c) { c };
    };
    let updated : Types.OwnerContact = {
      phone = contact.phone;
      email = contact.email;
      emailVerified = true;
      phoneProvided = contact.phoneProvided;
      updatedAt = Time.now();
    };
    ownerContacts.add(caller, updated);
    #ok(toView(updated, null));
  };
};

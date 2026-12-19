import Principal "mo:core/Principal";
import Runtime "mo:core/Runtime";
import Ephemeral "mo:caffeineai-inference-client/Ephemeral";

mixin () {
  transient let inferenceBroker = Ephemeral.Broker(Ephemeral.defaultLimits);

  /// Mint a short-lived inference key for the signed-in caller (frontend-direct
  /// path). Anonymous callers are rejected. Never returns the app's own key.
  public shared ({ caller }) func getInferenceCredentials() : async {
    baseUrl : Text;
    apiKey : Text;
    expiresAt : Text;
  } {
    if (caller.isAnonymous()) { Runtime.trap("Sign in to use AI features") };
    await* inferenceBroker.grant<system>(caller);
  };
};

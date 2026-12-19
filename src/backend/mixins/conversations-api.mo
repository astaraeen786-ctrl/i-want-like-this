import Map "mo:core/Map";
import Principal "mo:core/Principal";
import Runtime "mo:core/Runtime";
import Types "../types/common";
import ConversationsLib "../lib/conversations";

mixin (
  conversations : Map.Map<Types.Id, Types.Conversation>,
  messages : Map.Map<Types.Id, Types.Message>,
  counters : { var nextConversationId : Nat; var nextMessageId : Nat },
) {
  /// Create a new conversation for the signed-in caller.
  public shared ({ caller }) func createConversation() : async Types.Conversation {
    if (caller.isAnonymous()) { Runtime.trap("Sign in to use conversations") };
    ConversationsLib.createConversation(conversations, counters, caller, "");
  };

  /// List the caller's conversations, newest first.
  public query ({ caller }) func listConversations() : async [Types.ConversationSummary] {
    if (caller.isAnonymous()) { return [] };
    ConversationsLib.listConversations(conversations, caller);
  };

  /// Full message history of a caller-owned conversation, or null.
  public query ({ caller }) func getConversation(id : Types.Id) : async ?Types.ConversationWithMessages {
    if (caller.isAnonymous()) { return null };
    ConversationsLib.getConversation(conversations, messages, caller, id);
  };

  /// Append a message to a caller-owned conversation.
  public shared ({ caller }) func appendMessage(
    conversationId : Types.Id,
    role : Types.MessageRole,
    content : Text,
  ) : async Types.Message {
    if (caller.isAnonymous()) { Runtime.trap("Sign in to use conversations") };
    switch (ConversationsLib.appendMessage(conversations, messages, counters, caller, conversationId, role, content)) {
      case (?message) { message };
      case null { Runtime.trap("Conversation not found") };
    };
  };

  /// Delete a caller-owned conversation and its messages.
  public shared ({ caller }) func deleteConversation(id : Types.Id) : async Bool {
    if (caller.isAnonymous()) { return false };
    ConversationsLib.deleteConversation(conversations, messages, caller, id);
  };
};

import Map "mo:core/Map";
import Runtime "mo:core/Runtime";
import Result "mo:core/Result";
import Types "../types/common";
import ConversationsLib "../lib/conversations";
import AssistantLib "../lib/assistant";

mixin (
  conversations : Map.Map<Types.Id, Types.Conversation>,
  messages : Map.Map<Types.Id, Types.Message>,
  counters : { var nextConversationId : Nat; var nextMessageId : Nat },
) {
  /// Send a message to the personal business assistant in a caller-owned
  /// conversation. Appends the user message, calls the platform inference
  /// extension, then appends and returns the assistant reply.
  public shared ({ caller }) func sendAssistantMessage(
    conversationId : Types.Id,
    content : Text,
  ) : async Result.Result<Types.AssistantTurn, Types.AssistantError> {
    if (caller.isAnonymous()) { Runtime.trap("Sign in to use the assistant") };
    await* AssistantLib.sendAssistantMessage<system>(conversations, messages, counters, caller, conversationId, content);
  };
};

import type {
  AssistantError,
  AssistantTurn,
  Conversation,
  ConversationSummary,
  ConversationWithMessages,
  Id,
  Result_2,
} from "@/backend";

/** Friendly, plain-language message for a backend `AssistantError` variant. */
export function assistantErrorMessage(error: AssistantError): string {
  switch (error) {
    case "notSignedIn":
      return "Please sign in to use the assistant.";
    case "notFound":
      return "That conversation could not be found.";
    case "notOwner":
      return "You can only open your own conversations.";
    case "emptyMessage":
      return "Type a question before sending.";
    case "replyFailed":
      return "The assistant could not reply just now. Please try again.";
    default:
      return "Something went wrong. Please try again.";
  }
}

/** Unwrap a `sendAssistantMessage` result, throwing a readable error on `err`. */
export function unwrapAssistantTurn(result: Result_2): AssistantTurn {
  if (result.__kind__ === "ok") return result.ok;
  throw new Error(assistantErrorMessage(result.err));
}

/** The subset of the generated actor the assistant screens rely on. */
export interface AssistantActor {
  listConversations(): Promise<Array<ConversationSummary>>;
  createConversation(): Promise<Conversation>;
  getConversation(id: Id): Promise<ConversationWithMessages | null>;
  deleteConversation(id: Id): Promise<boolean>;
  sendAssistantMessage(conversationId: Id, content: string): Promise<Result_2>;
}

/** Typed wrapper over the backend actor for the assistant feature. */
export function createAssistantClient(actor: AssistantActor) {
  return {
    listConversations: () => actor.listConversations(),
    createConversation: () => actor.createConversation(),
    getConversation: (id: Id) => actor.getConversation(id),
    deleteConversation: (id: Id) => actor.deleteConversation(id),
    sendAssistantMessage: async (conversationId: Id, content: string) =>
      unwrapAssistantTurn(
        await actor.sendAssistantMessage(conversationId, content),
      ),
  };
}

export type AssistantClient = ReturnType<typeof createAssistantClient>;

import type {
  AssistantTurn,
  Conversation,
  ConversationSummary,
  ConversationWithMessages,
  Id,
} from "@/backend";
import { useBackendActor } from "@/lib/actor";
import { createAssistantClient } from "@/lib/assistant-client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

export const assistantKeys = {
  all: ["assistant"] as const,
  list: () => [...assistantKeys.all, "list"] as const,
  detail: (id: Id) => [...assistantKeys.all, "detail", id.toString()] as const,
};

/** The signed-in user's conversations, newest first. */
export function useConversations() {
  const { actor, isFetching } = useBackendActor();
  return useQuery<ConversationSummary[]>({
    queryKey: assistantKeys.list(),
    queryFn: async () => {
      if (!actor) return [];
      return createAssistantClient(actor).listConversations();
    },
    enabled: !!actor && !isFetching,
  });
}

/** A single conversation with its full message history. */
export function useConversation(id: Id | undefined) {
  const { actor, isFetching } = useBackendActor();
  return useQuery<ConversationWithMessages | null>({
    queryKey: assistantKeys.detail(id ?? 0n),
    queryFn: async () => {
      if (!actor || id === undefined) return null;
      return createAssistantClient(actor).getConversation(id);
    },
    enabled: !!actor && !isFetching && id !== undefined,
  });
}

/** Start a new conversation and refresh the list. */
export function useCreateConversation() {
  const { actor } = useBackendActor();
  const queryClient = useQueryClient();
  return useMutation<Conversation, Error, void>({
    mutationFn: async () => {
      if (!actor) throw new Error("Backend is not ready");
      return createAssistantClient(actor).createConversation();
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: assistantKeys.list() });
    },
  });
}

export interface SendAssistantMessageInput {
  conversationId: Id;
  content: string;
}

/** Send a message; refresh the conversation thread and the list on success. */
export function useSendAssistantMessage() {
  const { actor } = useBackendActor();
  const queryClient = useQueryClient();
  return useMutation<AssistantTurn, Error, SendAssistantMessageInput>({
    mutationFn: async ({ conversationId, content }) => {
      if (!actor) throw new Error("Backend is not ready");
      return createAssistantClient(actor).sendAssistantMessage(
        conversationId,
        content,
      );
    },
    onSuccess: (_turn, { conversationId }) => {
      void queryClient.invalidateQueries({
        queryKey: assistantKeys.detail(conversationId),
      });
      void queryClient.invalidateQueries({ queryKey: assistantKeys.list() });
    },
  });
}

/** Delete a conversation and refresh the list. */
export function useDeleteConversation() {
  const { actor } = useBackendActor();
  const queryClient = useQueryClient();
  return useMutation<boolean, Error, Id>({
    mutationFn: async (id) => {
      if (!actor) throw new Error("Backend is not ready");
      return createAssistantClient(actor).deleteConversation(id);
    },
    onSuccess: (_deleted, id) => {
      queryClient.removeQueries({ queryKey: assistantKeys.detail(id) });
      void queryClient.invalidateQueries({ queryKey: assistantKeys.list() });
    },
  });
}

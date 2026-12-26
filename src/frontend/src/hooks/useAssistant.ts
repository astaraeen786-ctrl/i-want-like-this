import type { AssistantAudioInput } from "@/services/aiAssistant";
import {
  createLocalConversation,
  deleteLocalConversation,
  getLocalConversation,
  listLocalConversations,
  sendLocalAssistantMessage,
} from "@/services/localAssistant";
import type {
  AssistantTurn,
  Conversation,
  ConversationSummary,
  ConversationWithMessages,
  Id,
} from "@/types";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

export const assistantKeys = {
  all: ["assistant"] as const,
  list: () => [...assistantKeys.all, "list"] as const,
  detail: (id: Id) => [...assistantKeys.all, "detail", id] as const,
};

export function useConversations() {
  return useQuery<ConversationSummary[]>({
    queryKey: assistantKeys.list(),
    queryFn: listLocalConversations,
  });
}

export function useConversation(id: Id | undefined) {
  return useQuery<ConversationWithMessages | null>({
    queryKey: assistantKeys.detail(id ?? ""),
    queryFn: () => (id ? getLocalConversation(id) : Promise.resolve(null)),
    enabled: id !== undefined,
  });
}

export function useCreateConversation() {
  const queryClient = useQueryClient();
  return useMutation<Conversation, Error, void>({
    mutationFn: createLocalConversation,
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: assistantKeys.list() }),
  });
}

export interface SendAssistantMessageInput {
  conversationId: Id;
  content: string;
  replyLanguage?: string;
  audioInput?: AssistantAudioInput;
}

export function useSendAssistantMessage() {
  const queryClient = useQueryClient();
  return useMutation<AssistantTurn, Error, SendAssistantMessageInput>({
    mutationFn: ({ conversationId, content, replyLanguage, audioInput }) =>
      sendLocalAssistantMessage(
        conversationId,
        content,
        replyLanguage,
        audioInput,
      ),
    onSuccess: (_turn, { conversationId }) => {
      void queryClient.invalidateQueries({
        queryKey: assistantKeys.detail(conversationId),
      });
      void queryClient.invalidateQueries({ queryKey: assistantKeys.list() });
    },
  });
}

export function useDeleteConversation() {
  const queryClient = useQueryClient();
  return useMutation<boolean, Error, Id>({
    mutationFn: deleteLocalConversation,
    onSuccess: (_deleted, id) => {
      queryClient.removeQueries({ queryKey: assistantKeys.detail(id) });
      void queryClient.invalidateQueries({ queryKey: assistantKeys.list() });
    },
  });
}

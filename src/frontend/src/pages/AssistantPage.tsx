import { PageContainer } from "@/components/PageContainer";
import { Composer } from "@/components/assistant/Composer";
import { ConversationList } from "@/components/assistant/ConversationList";
import { MessageThread } from "@/components/assistant/MessageThread";
import { VoiceControls } from "@/components/assistant/VoiceControls";
import {
  useConversation,
  useConversations,
  useCreateConversation,
  useDeleteConversation,
  useSendAssistantMessage,
} from "@/hooks/useAssistant";
import { speak, stopSpeaking } from "@/lib/speech";
import type { Id } from "@/types";
import { useCallback, useMemo, useRef, useState } from "react";

export default function AssistantPage() {
  const conversationsQuery = useConversations();
  const [activeId, setActiveId] = useState<Id | undefined>(undefined);
  const conversationQuery = useConversation(activeId);
  const createConversation = useCreateConversation();
  const sendMessage = useSendAssistantMessage();
  const deleteConversation = useDeleteConversation();

  const [draft, setDraft] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [language, setLanguage] = useState("en-US");
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const lastSentRef = useRef<string | null>(null);

  const conversations = conversationsQuery.data ?? [];
  const messages = conversationQuery.data?.messages ?? [];

  const latestReply = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      if (messages[i].role === "assistant") return messages[i].content;
    }
    return "";
  }, [messages]);

  const send = useCallback(
    async (text: string) => {
      const content = text.trim();
      if (!content) return;
      setErrorMessage(null);
      lastSentRef.current = content;
      try {
        let conversationId = activeId;
        if (conversationId === undefined) {
          const created = await createConversation.mutateAsync();
          conversationId = created.id;
          setActiveId(created.id);
        }
        await sendMessage.mutateAsync({ conversationId, content });
      } catch (error) {
        setErrorMessage(
          error instanceof Error
            ? error.message
            : "Something went wrong. Please try again.",
        );
      }
    },
    [activeId, createConversation, sendMessage],
  );

  const handleSubmit = useCallback(() => {
    const content = draft;
    if (!content.trim()) return;
    setDraft("");
    void send(content);
  }, [draft, send]);

  const handleRetry = useCallback(() => {
    const content = lastSentRef.current;
    if (content) void send(content);
  }, [send]);

  const handleNewChat = useCallback(() => {
    setActiveId(undefined);
    setErrorMessage(null);
    setDraft("");
  }, []);

  const handleSelect = useCallback((id: Id) => {
    setActiveId(id);
    setErrorMessage(null);
  }, []);

  const handleDelete = useCallback(
    (id: Id) => {
      deleteConversation.mutate(id);
      if (id === activeId) {
        setActiveId(undefined);
        setErrorMessage(null);
      }
    },
    [activeId, deleteConversation],
  );

  const handleReadAloud = useCallback(
    (text: string) => {
      const id =
        messages.find((m) => m.content === text)?.id.toString() ?? null;
      if (speakingId === id) {
        stopSpeaking();
        setSpeakingId(null);
        return;
      }
      if (
        speak(text, language, () => {
          setSpeakingId((current) => (current === id ? null : current));
        })
      ) {
        setSpeakingId(id);
      }
    },
    [language, messages, speakingId],
  );

  const handleTranscript = useCallback(
    (transcript: string) => {
      const text = transcript.trim();
      if (!text) return;
      setDraft("");
      void send(text);
    },
    [send],
  );

  const isPending = sendMessage.isPending || createConversation.isPending;

  return (
    <PageContainer>
      <div data-ocid="assistant.page" className="space-y-6">
        <header className="animate-fade-rise-lg space-y-1">
          <h1 className="font-display text-3xl font-semibold tracking-tight text-foreground">
            Assistant
          </h1>
          <p className="text-sm text-muted-foreground">
            Ask anything about your business.
          </p>
        </header>

        <div className="flex flex-col gap-4 lg:flex-row lg:items-stretch">
          <ConversationList
            conversations={conversations}
            activeId={activeId}
            isLoading={conversationsQuery.isLoading}
            isCreating={createConversation.isPending}
            onSelect={handleSelect}
            onNewChat={handleNewChat}
            onDelete={handleDelete}
          />

          <section
            data-ocid="assistant.thread_panel"
            className="glass flex min-h-[60vh] flex-1 flex-col rounded-bubble p-4 lg:min-h-[70vh]"
          >
            <MessageThread
              messages={messages}
              isLoading={conversationQuery.isLoading && activeId !== undefined}
              isPending={isPending}
              errorMessage={errorMessage}
              speakingId={speakingId}
              onReadAloud={handleReadAloud}
              onRetry={handleRetry}
            />

            <Composer
              value={draft}
              onChange={setDraft}
              onSubmit={handleSubmit}
              isPending={isPending}
              voiceControls={
                <VoiceControls
                  language={language}
                  onLanguageChange={setLanguage}
                  onTranscript={handleTranscript}
                  latestReply={latestReply}
                />
              }
            />
          </section>
        </div>
      </div>
    </PageContainer>
  );
}

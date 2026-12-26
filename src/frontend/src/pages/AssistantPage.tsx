import { PageContainer } from "@/components/PageContainer";
import { Composer } from "@/components/assistant/Composer";
import { ConversationList } from "@/components/assistant/ConversationList";
import { MessageThread } from "@/components/assistant/MessageThread";
import { VoiceControls } from "@/components/assistant/VoiceControls";
import { Button } from "@/components/ui/button";
import {
  useConversation,
  useConversations,
  useCreateConversation,
  useDeleteConversation,
  useSendAssistantMessage,
} from "@/hooks/useAssistant";
import { useAppSettings } from "@/hooks/useSettings";
import { buildInvoicesCsv, downloadCsv } from "@/lib/csv-export";
import { formatCents } from "@/lib/money";
import { speak, stopSpeaking } from "@/lib/speech";
import {
  CLOUD_AI_CONSENT_MESSAGE,
  OLLAMA_UNAVAILABLE_MESSAGE,
} from "@/services/aiAssistant";
import type { AssistantAudioInput } from "@/services/aiAssistant";
import {
  listLocalInvoices,
  listLocalInvoicesForExport,
} from "@/services/localInvoices";
import { shareFile, shareText } from "@/services/nativeShare";
import type { Id, InvoiceSummary } from "@/types";
import { Link } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

type SessionLanguage =
  | "English"
  | "Hindi"
  | "Nepali"
  | "Maithili"
  | "Malayalam";

function requestedLanguage(text: string): SessionLanguage | null {
  const phrase = text.toLocaleLowerCase();
  if (/\b(?:hindi\s+me|say\s+in\s+hindi)\b/.test(phrase)) return "Hindi";
  if (/\b(?:nepali\s+ma|say\s+in\s+nepali)\b/.test(phrase)) return "Nepali";
  if (/\b(?:maithili\s+me|say\s+in\s+maithili)\b/.test(phrase))
    return "Maithili";
  if (/\b(?:malayalam\s+me|say\s+in\s+malayalam)\b/.test(phrase))
    return "Malayalam";
  if (/\benglish\b/.test(phrase)) return "English";
  return null;
}

function voiceCodeFor(language: SessionLanguage): string {
  return {
    English: "en-US",
    Hindi: "hi-IN",
    Nepali: "ne-NP",
    Maithili: "mai-IN",
    Malayalam: "ml-IN",
  }[language];
}

function languageForVoiceCode(code: string): SessionLanguage {
  if (code === "hi-IN") return "Hindi";
  if (code === "ne-NP") return "Nepali";
  if (code === "mai-IN") return "Maithili";
  if (code === "ml-IN") return "Malayalam";
  return "English";
}

export default function AssistantPage() {
  const settingsQuery = useAppSettings();
  const conversationsQuery = useConversations();
  const [activeId, setActiveId] = useState<Id | undefined>(undefined);
  const conversationQuery = useConversation(activeId);
  const createConversation = useCreateConversation();
  const sendMessage = useSendAssistantMessage();
  const deleteConversation = useDeleteConversation();

  const [draft, setDraft] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [language, setLanguage] = useState("en-US");
  const [sessionLanguage, setSessionLanguage] = useState<
    SessionLanguage | undefined
  >();
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [isOnline, setIsOnline] = useState(
    () => typeof navigator === "undefined" || navigator.onLine,
  );
  const [assistantMode, setAssistantMode] = useState<
    "live" | "ollama" | "vault" | null
  >(null);
  const lastSentRef = useRef<{
    content: string;
    replyLanguage?: string;
    audioInput?: AssistantAudioInput;
  } | null>(null);

  const conversations = conversationsQuery.data ?? [];
  const messages = conversationQuery.data?.messages ?? [];

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      setAssistantMode(null);
    };
    const handleOffline = () => {
      setIsOnline(false);
      setAssistantMode("vault");
    };
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  const latestAssistantMessage = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      if (messages[i].role === "assistant") return messages[i];
    }
    return undefined;
  }, [messages]);
  const latestReply = latestAssistantMessage?.content ?? "";
  const latestReplyId = latestAssistantMessage?.id.toString() ?? "";

  const send = useCallback(
    async (
      text: string,
      replyLanguage?: string,
      audioInput?: AssistantAudioInput,
    ) => {
      const content = text.trim();
      if (!content) return;
      const detectedLanguage = requestedLanguage(content);
      const languageForReply =
        detectedLanguage ?? replyLanguage ?? sessionLanguage;
      if (detectedLanguage) {
        setSessionLanguage(detectedLanguage);
        setLanguage(voiceCodeFor(detectedLanguage));
      } else if (replyLanguage) {
        const voiceLanguage =
          replyLanguage === "English" ||
          replyLanguage === "Hindi" ||
          replyLanguage === "Nepali" ||
          replyLanguage === "Maithili" ||
          replyLanguage === "Malayalam"
            ? replyLanguage
            : undefined;
        if (voiceLanguage) setSessionLanguage(voiceLanguage);
      }
      setErrorMessage(null);
      lastSentRef.current = {
        content,
        replyLanguage: languageForReply,
        audioInput,
      };
      try {
        let conversationId = activeId;
        if (conversationId === undefined) {
          const created = await createConversation.mutateAsync();
          conversationId = created.id;
          setActiveId(created.id);
        }
        const turn = await sendMessage.mutateAsync({
          conversationId,
          content,
          replyLanguage: languageForReply,
          audioInput,
        });
        setAssistantMode(turn.assistantMode ?? null);
      } catch (error) {
        setErrorMessage(
          error instanceof Error
            ? error.message
            : "Something went wrong. Please try again.",
        );
      }
    },
    [activeId, createConversation, sendMessage, sessionLanguage],
  );

  const runRequestedAction = useCallback((request: string) => {
    const normalized = request.toLowerCase();
    if (
      /\b(?:export|download)\b.*\bcsv\b|\bcsv\b.*\b(?:export|download)\b/.test(
        normalized,
      )
    ) {
      setActionNotice("Preparing your approved invoices CSV…");
      void listLocalInvoicesForExport()
        .then(async (vaultInvoices) => {
          if (!vaultInvoices.length) {
            setActionNotice("There are no invoices to export yet.");
            return;
          }
          const csv = buildInvoicesCsv(vaultInvoices);
          const file = new File([csv], "pearly-invoices.csv", {
            type: "text/csv;charset=utf-8;",
          });
          const result = await shareFile(file);
          if (result === null) {
            downloadCsv(csv, "pearly-invoices.csv");
            setActionNotice("Your invoices CSV was downloaded.");
          } else if (result === "shared") {
            setActionNotice("Your invoices CSV is ready to share.");
          } else {
            setActionNotice(null);
          }
        })
        .catch((cause: unknown) => {
          setErrorMessage(
            cause instanceof Error
              ? cause.message
              : "Could not export invoices.",
          );
        });
      return;
    }

    const hasWhatsApp = /\bwhats\s?app\b|\bwa\.me\b/i.test(request);
    const isWhatsApp =
      hasWhatsApp && /\b(?:share|send|message|draft|open)\b/i.test(request);
    const isEmail =
      /\b(?:email|mail)\b/i.test(request) &&
      /\b(?:summary|invoice|invoices)\b/i.test(request);
    if (!isWhatsApp && !isEmail) return;

    setActionNotice(
      isWhatsApp
        ? "Preparing your summary to share…"
        : "Preparing your email summary…",
    );
    void listLocalInvoices()
      .then(async (vaultInvoices) => {
        const summary = formatInvoiceSummary(vaultInvoices);
        const text = `Pearly invoice summary\n${summary}`;
        const result = await shareText("Pearly invoice summary", text);
        if (result === "shared") {
          setActionNotice("Your summary is ready in the share sheet.");
        } else if (result === "copied") {
          setActionNotice("Your summary was copied to the clipboard.");
        } else {
          setActionNotice(null);
        }
      })
      .catch((cause: unknown) => {
        setErrorMessage(
          cause instanceof Error
            ? cause.message
            : "Could not prepare the invoice summary.",
        );
      });
  }, []);

  const handleSubmit = useCallback(() => {
    const content = draft;
    if (!content.trim()) return;
    setDraft("");
    setActionNotice(null);
    runRequestedAction(content);
    void send(content);
  }, [draft, runRequestedAction, send]);

  const handleRetry = useCallback(() => {
    const lastSent = lastSentRef.current;
    if (lastSent) {
      void send(lastSent.content, lastSent.replyLanguage, lastSent.audioInput);
    }
  }, [send]);

  const handleNewChat = useCallback(() => {
    setActiveId(undefined);
    setSessionLanguage(undefined);
    setErrorMessage(null);
    setActionNotice(null);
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
        speak(
          text,
          language,
          () => {
            setSpeakingId((current) => (current === id ? null : current));
          },
          (message) => setErrorMessage(message),
        )
      ) {
        setSpeakingId(id);
      }
    },
    [language, messages, speakingId],
  );

  const handleTranscript = useCallback(
    (transcript: string, replyLanguage?: string) => {
      const text = transcript.trim();
      if (!text) return;
      setDraft("");
      setActionNotice(null);
      runRequestedAction(text);
      void send(text, replyLanguage);
    },
    [runRequestedAction, send],
  );

  const handleAudio = useCallback(
    (
      audioBase64: string,
      audioMimeType: "audio/webm" | "audio/mp4",
      replyLanguage?: string,
    ) => {
      setDraft("");
      setActionNotice(null);
      void send("Voice message", replyLanguage, {
        audioBase64,
        audioMimeType,
      });
    },
    [send],
  );

  const isPending = sendMessage.isPending || createConversation.isPending;
  const settings = settingsQuery.data;
  const mode = !isOnline
    ? "vault"
    : (assistantMode ??
      (settings?.aiProvider === "auto"
        ? null
        : settings?.aiProvider === "cloud"
          ? settings.cloudApiKey.trim() && settings.allowRemoteInvoiceProcessing
            ? "live"
            : "vault"
          : settings?.aiProvider === "ollama"
            ? "ollama"
            : null));
  const modeLabel =
    mode === "live"
      ? "Live Cloud AI"
      : mode === "ollama"
        ? "Local Ollama"
        : mode === "vault"
          ? "Offline Vault Mode"
          : "Cloud AI ready";
  const showSettingsLink =
    !(settings?.aiProvider === "auto" && assistantMode === "live") &&
    (latestReply === CLOUD_AI_CONSENT_MESSAGE ||
      errorMessage === CLOUD_AI_CONSENT_MESSAGE ||
      errorMessage === OLLAMA_UNAVAILABLE_MESSAGE ||
      (assistantMode === "vault" && isOnline) ||
      (settings?.aiProvider === "cloud" &&
        settings.cloudApiKey.trim() &&
        !settings.allowRemoteInvoiceProcessing));

  return (
    <PageContainer>
      <div data-ocid="assistant.page" className="space-y-6">
        <header className="animate-fade-rise-lg space-y-1">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="font-display text-3xl font-semibold tracking-tight text-foreground">
              Assistant
            </h1>
            <output
              data-ocid="assistant.ai_status"
              aria-live="polite"
              className="rounded-full border border-primary/20 bg-primary/5 px-3 py-1 text-xs font-medium text-primary"
            >
              {modeLabel}
            </output>
          </div>
          <p className="text-sm text-muted-foreground">
            Ask anything about your business.
          </p>
        </header>
        {actionNotice && (
          <output
            data-ocid="assistant.action_notice"
            className="block rounded-2xl border border-border bg-card/70 px-4 py-3 text-sm text-muted-foreground"
          >
            {actionNotice}
          </output>
        )}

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
            <div className="mt-3 shrink-0 space-y-3">
              {showSettingsLink && (
                <Button
                  asChild
                  variant="outline"
                  data-ocid="assistant.settings_link"
                  className="w-fit rounded-full"
                >
                  <Link to="/settings">
                    {settingsQuery.data?.aiProvider === "cloud" &&
                    settingsQuery.data.cloudApiKey.trim() &&
                    !settingsQuery.data.allowRemoteInvoiceProcessing
                      ? "Enable remote invoice processing in Settings to use cloud AI"
                      : settingsQuery.data?.aiProvider === "ollama"
                        ? "Review local AI settings"
                        : "Review AI settings"}
                  </Link>
                </Button>
              )}
              <div className="flex flex-wrap gap-x-2 gap-y-2">
                <Button
                  type="button"
                  variant="outline"
                  data-ocid="assistant.export_csv_action"
                  onClick={() => runRequestedAction("Export CSV")}
                  className="rounded-full"
                >
                  Export CSV
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  data-ocid="assistant.whatsapp_action"
                  onClick={() =>
                    runRequestedAction("Share summary on WhatsApp")
                  }
                  className="rounded-full"
                >
                  Share summary on WhatsApp
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  data-ocid="assistant.email_action"
                  onClick={() => runRequestedAction("Email invoice summary")}
                  className="rounded-full"
                >
                  Email summary
                </Button>
              </div>
            </div>

            <Composer
              value={draft}
              onChange={setDraft}
              onSubmit={handleSubmit}
              isPending={isPending}
              voiceControls={
                <VoiceControls
                  language={language}
                  onLanguageChange={(code) => {
                    setLanguage(code);
                    setSessionLanguage(languageForVoiceCode(code));
                  }}
                  onTranscript={handleTranscript}
                  onAudio={handleAudio}
                  latestReply={latestReply}
                  latestReplyId={latestReplyId}
                />
              }
            />
          </section>
        </div>
      </div>
    </PageContainer>
  );
}

function formatInvoiceSummary(invoices: InvoiceSummary[]): string {
  if (!invoices.length) return "No invoices are saved in this vault.";
  return invoices
    .map(
      (invoice) =>
        `${invoice.invoiceNumber} | ${invoice.vendor || "Unknown vendor"} | ${invoice.invoiceDate || "No date"} | ${invoice.status} | ${invoice.paymentStatus} | ${invoice.currency} ${formatCents(invoice.total, invoice.currency)}`,
    )
    .join("\n");
}

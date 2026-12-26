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
import { buildInvoicesCsv, downloadCsv } from "@/lib/csv-export";
import { formatCents } from "@/lib/money";
import { speak, stopSpeaking } from "@/lib/speech";
import {
  type AssistantAudioInput,
  pingBuiltInCloudAi,
} from "@/services/aiAssistant";
import {
  listLocalInvoices,
  listLocalInvoicesForExport,
} from "@/services/localInvoices";
import { shareFile, shareText } from "@/services/nativeShare";
import type { Id, InvoiceSummary } from "@/types";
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
  const [autoSpeak, setAutoSpeak] = useState(true);
  const [autoSpeakReplyId, setAutoSpeakReplyId] = useState("");
  const [isOnline, setIsOnline] = useState(
    () => typeof navigator === "undefined" || navigator.onLine,
  );
  const [assistantSource, setAssistantSource] = useState<
    "cloud" | "ollama" | "offline"
  >(() =>
    typeof navigator === "undefined" || navigator.onLine ? "cloud" : "offline",
  );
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
      setAssistantSource("cloud");
    };
    const handleOffline = () => {
      setIsOnline(false);
      setAssistantSource("offline");
    };
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  useEffect(() => {
    if (isOnline) void pingBuiltInCloudAi();
  }, [isOnline]);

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
        const instantReply = await executeInstantCommand(content);
        if (instantReply) {
          setActionNotice(instantReply);
          return;
        }
        const turn = await sendMessage.mutateAsync({
          conversationId,
          content,
          replyLanguage: languageForReply,
          audioInput,
        });
        setAutoSpeakReplyId(turn.assistantMessage.id.toString());
        if (turn.assistantSource) setAssistantSource(turn.assistantSource);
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

  const executeInstantCommand = useCallback(
    async (raw: string): Promise<string | null> => {
      const q = raw.trim().toLowerCase();
      if (
        /\b(delete|clear|remove)\s+(all\s+)?(chats|conversations|history)\b|sab\s+chat\s+delete/.test(
          q,
        )
      ) {
        const list = Array.isArray(conversations) ? [...conversations] : [];
        for (const c of list) {
          try {
            await deleteConversation.mutateAsync(c.id);
          } catch {}
        }
        const fresh = await createConversation.mutateAsync();
        setActiveId(fresh.id);
        setActionNotice("All chats cleared.");
        return "Done — all previous chats have been cleared.";
      }
      if (
        /\b(hindi|hinglish)\b/.test(q) &&
        /\b(speak|talk|switch|use|baat|bolo)\b/.test(q)
      ) {
        setLanguage("hi-IN");
        setSessionLanguage("hi-IN" as SessionLanguage);
        setActionNotice("Switched voice & replies to Hindi.");
        return "ज़रूर, अब मैं हिंदी में बात करूँगा! बताइए मैं आपकी क्या मदद कर सकता हूँ?";
      }
      if (/\bnepali\b/.test(q) && /\b(speak|talk|switch|use|bol)\b/.test(q)) {
        setLanguage("ne-NP");
        setSessionLanguage("ne-NP" as SessionLanguage);
        setActionNotice("Switched voice & replies to Nepali.");
        return "हजुर, अब म नेपालीमा बोल्नेछु! भन्नुहोस् म के सहयोग गरूँ?";
      }
      if (
        /\bmaithili\b/.test(q) &&
        /\b(speak|talk|switch|use|baju)\b/.test(q)
      ) {
        setLanguage("mai-IN");
        setSessionLanguage("mai-IN" as SessionLanguage);
        setActionNotice("Switched voice & replies to Maithili.");
        return "हँ, आब हम मैथिली मे गप करब! कहू की काज अछि?";
      }
      if (/\bmalayalam\b/.test(q) && /\b(speak|talk|switch|use)\b/.test(q)) {
        setLanguage("ml-IN");
        setSessionLanguage("ml-IN" as SessionLanguage);
        setActionNotice("Switched voice & replies to Malayalam.");
        return "ശരി, ഇനി ഞാൻ മലയാളത്തിൽ സംസാരിക്കാം! എന്ത് സഹായമാണ് വേണ്ടത്?";
      }
      if (/\benglish\b/.test(q) && /\b(speak|talk|switch|use)\b/.test(q)) {
        setLanguage("en-US");
        setSessionLanguage("en-US" as SessionLanguage);
        setActionNotice("Switched voice & replies to English.");
        return "Got it — switched to English! How can I help you?";
      }
      if (/\b(moon mode|dark mode)\b/.test(q)) {
        document.documentElement.classList.add("dark");
        localStorage.setItem("pearly-theme", "dark");
        setActionNotice("Switched to Moon Mode.");
        return "Done — switched to Moon Mode.";
      }
      if (/\b(day glass|light mode)\b/.test(q)) {
        document.documentElement.classList.remove("dark");
        localStorage.setItem("pearly-theme", "light");
        setActionNotice("Switched to Day Glass.");
        return "Done — switched to Day Glass.";
      }
      if (/^open\s+(invoices|khata|settings|my details|contact)$/i.test(q)) {
        const target = q.includes("invoice")
          ? "/"
          : q.includes("khata")
            ? "/khata"
            : q.includes("setting")
              ? "/settings"
              : "/contact";
        window.location.assign(target);
        return "Opening that page for you now.";
      }
      return null;
    },
    [conversations, createConversation, deleteConversation, setActiveId],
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
    [activeId, deleteConversation, setActiveId],
  );

  const handleClearEmpty = useCallback(() => {
    for (const conversation of conversations) {
      if (conversation.userMessageCount === 0 && conversation.id !== activeId) {
        deleteConversation.mutate(conversation.id);
      }
    }
  }, [activeId, conversations, deleteConversation, setActiveId]);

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
  const modeLabel = !isOnline
    ? "Offline Vault Mode"
    : assistantSource === "cloud"
      ? "Live Cloud AI"
      : assistantSource === "ollama"
        ? "Local Ollama"
        : "Local Vault Agent";
  const statusClassName =
    assistantSource === "cloud" && isOnline
      ? "border-success/30 bg-success/10 text-success"
      : assistantSource === "ollama" && isOnline
        ? "border-primary/20 bg-primary/5 text-primary"
        : "border-muted-foreground/25 bg-muted/60 text-muted-foreground";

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
              className={`rounded-full border px-3 py-1 text-xs font-medium ${statusClassName}`}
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
            onClearEmpty={handleClearEmpty}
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
                  autoSpeakReplyId={autoSpeakReplyId}
                  isPending={isPending}
                  autoSpeak={autoSpeak}
                  onAutoSpeakChange={setAutoSpeak}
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

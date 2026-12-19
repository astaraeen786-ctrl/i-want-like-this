import type { Message } from "@/backend";
import { MessageBubble } from "./MessageBubble";

interface MessageThreadProps {
  messages: Message[];
  isLoading: boolean;
  isPending: boolean;
  errorMessage: string | null;
  speakingId: string | null;
  onReadAloud: (text: string) => void;
  onRetry: () => void;
}

const SUGGESTIONS = [
  "Summarize this month",
  "Draft a payment reminder",
  "What is my biggest expense?",
];

export function MessageThread({
  messages,
  isLoading,
  isPending,
  errorMessage,
  speakingId,
  onReadAloud,
  onRetry,
}: MessageThreadProps) {
  if (isLoading) {
    return (
      <div
        data-ocid="assistant.thread.loading_state"
        className="flex flex-1 items-center justify-center py-10 text-sm text-muted-foreground"
      >
        Loading conversation…
      </div>
    );
  }

  if (messages.length === 0 && !isPending && !errorMessage) {
    return (
      <div
        data-ocid="assistant.thread.empty_state"
        className="flex flex-1 flex-col items-center justify-center gap-4 py-12 text-center"
      >
        <span
          aria-hidden="true"
          className="size-3 rounded-full bg-primary shadow-[0_0_0_4px_oklch(var(--primary)/0.12)]"
        />
        <p className="text-base text-muted-foreground">
          Ask your first question to get started.
        </p>
        <div className="flex flex-wrap justify-center gap-2">
          {SUGGESTIONS.map((suggestion) => (
            <span
              key={suggestion}
              className="rounded-full border border-border bg-card/70 px-3 py-1.5 text-xs text-muted-foreground"
            >
              {suggestion}
            </span>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div
      data-ocid="assistant.thread"
      className="flex flex-1 flex-col gap-4 overflow-y-auto py-2"
    >
      {messages.map((message) => (
        <MessageBubble
          key={message.id.toString()}
          message={message}
          isSpeaking={speakingId === message.id.toString()}
          onReadAloud={onReadAloud}
        />
      ))}

      {isPending && (
        <div
          data-ocid="assistant.thread.pending_state"
          className="flex items-center gap-2 self-start"
        >
          <div className="bubble-assistant flex items-center gap-1 px-4 py-3">
            <span className="size-1.5 animate-typing-bounce rounded-full bg-muted-foreground [animation-delay:-0.3s]" />
            <span className="size-1.5 animate-typing-bounce rounded-full bg-muted-foreground [animation-delay:-0.15s]" />
            <span className="size-1.5 animate-typing-bounce rounded-full bg-muted-foreground" />
          </div>
          <span className="text-sm text-muted-foreground">Thinking…</span>
        </div>
      )}

      {errorMessage && (
        <div
          data-ocid="assistant.thread.error_state"
          className="flex max-w-[85%] flex-col items-start gap-2 self-start rounded-2xl border border-destructive/40 bg-destructive/5 px-4 py-3"
        >
          <p role="alert" className="text-sm text-foreground">
            {errorMessage}
          </p>
          <button
            type="button"
            data-ocid="assistant.thread.retry_button"
            onClick={onRetry}
            className="press rounded-full border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground transition-smooth hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          >
            Try again
          </button>
        </div>
      )}
    </div>
  );
}

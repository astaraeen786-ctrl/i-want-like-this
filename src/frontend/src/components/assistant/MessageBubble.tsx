import { isSpeechSynthesisSupported } from "@/lib/speech";
import { cn } from "@/lib/utils";
import type { Message } from "@/types";
import { Volume2, VolumeX } from "lucide-react";

interface MessageBubbleProps {
  message: Message;
  isSpeaking: boolean;
  onReadAloud: (text: string) => void;
}

export function MessageBubble({
  message,
  isSpeaking,
  onReadAloud,
}: MessageBubbleProps) {
  const isUser = message.role === "user";
  const canReadAloud = isSpeechSynthesisSupported();
  return (
    <div
      className={cn(
        "flex animate-bubble-pop flex-col gap-1",
        isUser ? "items-end" : "items-start",
      )}
    >
      <div
        className={cn(
          "max-w-[85%] whitespace-pre-wrap break-words px-4 py-3 text-sm",
          isUser
            ? "bubble-user text-primary-foreground"
            : "bubble-assistant text-foreground",
        )}
      >
        {message.content}
      </div>
      {!isUser && (
        <button
          type="button"
          onClick={() => onReadAloud(message.content)}
          disabled={!canReadAloud}
          title={
            canReadAloud
              ? undefined
              : "Read aloud is not available in this browser."
          }
          className="inline-flex items-center gap-1 rounded-full px-1 text-xs text-muted-foreground transition-smooth hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-50"
        >
          {isSpeaking ? (
            <VolumeX className="size-3.5" aria-hidden="true" />
          ) : (
            <Volume2 className="size-3.5" aria-hidden="true" />
          )}
          {isSpeaking ? "Stop reading" : "Read aloud"}
        </button>
      )}
    </div>
  );
}

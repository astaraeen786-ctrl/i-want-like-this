import { Send } from "lucide-react";
import type { ReactNode } from "react";

interface ComposerProps {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  isPending: boolean;
  /** Voice controls slot rendered beneath the input row. */
  voiceControls?: ReactNode;
}

export function Composer({
  value,
  onChange,
  onSubmit,
  isPending,
  voiceControls,
}: ComposerProps) {
  const canSend = value.trim().length > 0 && !isPending;

  return (
    <form
      data-ocid="assistant.composer"
      onSubmit={(event) => {
        event.preventDefault();
        if (canSend) onSubmit();
      }}
      className="glass-strong sticky bottom-0 mt-3 rounded-bubble p-3"
    >
      <div className="flex items-end gap-2">
        <label htmlFor="assistant-composer-input" className="sr-only">
          Ask a business question
        </label>
        <textarea
          id="assistant-composer-input"
          data-ocid="assistant.composer.input"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey) {
              event.preventDefault();
              if (canSend) onSubmit();
            }
          }}
          rows={1}
          placeholder="Ask a business question"
          className="glass-rim max-h-40 min-h-11 flex-1 resize-none rounded-2xl border border-input bg-card/60 px-4 py-3 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
        />
        <button
          type="submit"
          data-ocid="assistant.composer.send_button"
          disabled={!canSend}
          className="press inline-flex h-11 shrink-0 items-center gap-1.5 rounded-full bg-primary-gradient px-4 text-sm font-medium text-primary-foreground shadow-subtle transition-smooth hover:shadow-lift focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:opacity-60"
        >
          <Send className="size-4" aria-hidden="true" />
          Send
        </button>
      </div>
      {voiceControls && <div className="mt-2">{voiceControls}</div>}
    </form>
  );
}

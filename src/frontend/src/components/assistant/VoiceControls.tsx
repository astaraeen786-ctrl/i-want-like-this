import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  VOICE_LANGUAGES,
  createRecognizer,
  isSpeechRecognitionSupported,
  isSpeechSynthesisSupported,
  speak,
  speechRecognitionFallbackNote,
  speechSupportNote,
  stopSpeaking,
  voiceOption,
} from "@/lib/speech";
import type { Recognizer } from "@/lib/speech";
import { Mic, Square, Volume2, VolumeX } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

export interface VoiceControlsProps {
  /** Currently selected speech language code (e.g. "en-US"). */
  language: string;
  onLanguageChange: (code: string) => void;
  /** Called with a recognised transcript to fill and submit the composer. */
  onTranscript: (transcript: string, replyLanguage?: string) => void;
  /** Latest assistant reply text available for read-aloud. */
  latestReply: string;
}

const RECOGNITION_ERRORS: Record<string, string> = {
  "not-allowed": "Microphone access was blocked. Allow it in your browser.",
  "service-not-allowed":
    "Microphone access was blocked. Allow it in your browser.",
  "no-speech": "We didn't hear anything. Try speaking again.",
  "audio-capture": "No microphone was found on this device.",
  network: "Speech recognition needs a connection. Check your network.",
  aborted: "",
};

export function VoiceControls({
  language,
  onLanguageChange,
  onTranscript,
  latestReply,
}: VoiceControlsProps) {
  const [isListening, setIsListening] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [liveMode, setLiveMode] = useState(false);
  const [recognitionUnavailable, setRecognitionUnavailable] = useState(false);
  const [fallbackMode, setFallbackMode] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const recognizerRef = useRef<Recognizer | null>(null);
  const finalTranscriptRef = useRef("");
  const lastSpokenReplyRef = useRef("");
  const lastFallbackSpokenReplyRef = useRef("");
  const liveModeRef = useRef(false);

  const recognitionSupported = isSpeechRecognitionSupported();
  const synthesisSupported = isSpeechSynthesisSupported();
  const hasReply = latestReply.trim().length > 0;

  const stopListening = useCallback(() => {
    recognizerRef.current?.stop();
    recognizerRef.current = null;
    setIsListening(false);
  }, []);

  const startListening = useCallback(() => {
    setError(null);
    finalTranscriptRef.current = "";
    const option = voiceOption(language);
    const recognizer = createRecognizer(option.recognitionCode ?? language, {
      onResult: (transcript, isFinal) => {
        if (isFinal && transcript) finalTranscriptRef.current = transcript;
      },
      onError: (message) => {
        if (
          message === "network" ||
          message === "service-not-allowed" ||
          message === "language-not-supported"
        ) {
          liveModeRef.current = false;
          lastFallbackSpokenReplyRef.current = latestReply;
          setRecognitionUnavailable(true);
          setFallbackMode(true);
          setLiveMode(false);
          setError(null);
          setIsListening(false);
          return;
        }
        const friendly = RECOGNITION_ERRORS[message];
        setError(friendly === undefined ? message : friendly);
        setIsListening(false);
      },
      onEnd: () => {
        setIsListening(false);
        recognizerRef.current = null;
        const transcript = finalTranscriptRef.current.trim();
        finalTranscriptRef.current = "";
        if (transcript) {
          onTranscript(transcript, option.assistantLanguage);
        }
      },
    });
    recognizerRef.current = recognizer;
    setIsListening(true);
    recognizer.start();
  }, [language, latestReply, onTranscript]);

  useEffect(() => {
    liveModeRef.current = liveMode;
  }, [liveMode]);

  useEffect(() => {
    if (
      !liveMode ||
      !latestReply.trim() ||
      latestReply === lastSpokenReplyRef.current
    ) {
      return;
    }
    lastSpokenReplyRef.current = latestReply;
    if (
      speak(
        latestReply,
        language,
        () => {
          setIsSpeaking(false);
          if (liveModeRef.current) {
            window.setTimeout(startListening, 250);
          }
        },
        (message) => {
          setError(message);
          setIsSpeaking(false);
        },
      )
    ) {
      setIsSpeaking(true);
    }
  }, [language, latestReply, liveMode, startListening]);

  useEffect(() => {
    if (
      !fallbackMode ||
      !latestReply.trim() ||
      latestReply === lastFallbackSpokenReplyRef.current
    ) {
      return;
    }
    lastFallbackSpokenReplyRef.current = latestReply;
    if (
      speak(
        latestReply,
        language,
        () => setIsSpeaking(false),
        (message) => {
          setError(message);
          setIsSpeaking(false);
        },
      )
    ) {
      setIsSpeaking(true);
    }
  }, [fallbackMode, language, latestReply]);

  const handleLiveModeToggle = useCallback(() => {
    const nextValue = !liveMode;
    if (nextValue) {
      lastSpokenReplyRef.current = latestReply;
      setError(null);
      liveModeRef.current = true;
      startListening();
    } else {
      liveModeRef.current = false;
      stopSpeaking();
      setIsSpeaking(false);
      stopListening();
    }
    setLiveMode(nextValue);
  }, [latestReply, liveMode, startListening, stopListening]);

  const handleSpeakToggle = useCallback(() => {
    if (isListening) {
      stopListening();
      return;
    }
    startListening();
  }, [isListening, startListening, stopListening]);

  const handleReadAloud = useCallback(() => {
    if (isSpeaking) {
      stopSpeaking();
      setIsSpeaking(false);
      return;
    }
    if (!hasReply) return;
    if (
      speak(
        latestReply,
        language,
        () => setIsSpeaking(false),
        (message) => setError(message),
      )
    ) {
      setIsSpeaking(true);
    }
  }, [hasReply, isSpeaking, language, latestReply]);

  // Stop any speech when the component unmounts or the language changes.
  useEffect(() => {
    return () => {
      stopSpeaking();
      recognizerRef.current?.stop();
    };
  }, []);

  const speakLabel = isListening ? "Listening…" : "Speak";
  const readLabel = isSpeaking ? "Stop reading" : "Read aloud";

  return (
    <div data-ocid="assistant.voice_controls" className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-2">
          <label
            htmlFor="assistant-voice-language"
            className="text-xs font-medium uppercase tracking-wider text-muted-foreground"
          >
            Voice language
          </label>
          <Select value={language} onValueChange={onLanguageChange}>
            <SelectTrigger
              id="assistant-voice-language"
              data-ocid="assistant.voice.language_select"
              aria-label="Voice language"
              className="glass-rim h-9 rounded-xl border border-input bg-card/60 text-sm text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="rounded-xl">
              {VOICE_LANGUAGES.map((option) => (
                <SelectItem
                  key={option.code}
                  value={option.code}
                  data-ocid={`assistant.voice.language_option.${option.code}`}
                >
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <button
          type="button"
          data-ocid="assistant.voice.live_mode_toggle"
          aria-pressed={liveMode}
          onClick={handleLiveModeToggle}
          disabled={
            !recognitionSupported ||
            recognitionUnavailable ||
            !synthesisSupported
          }
          className={[
            "press inline-flex h-9 items-center gap-2 rounded-full border px-3 text-sm font-medium transition-smooth focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-60",
            liveMode
              ? "border-primary/40 bg-primary/10 text-primary"
              : "border-border bg-card text-foreground hover:bg-muted",
          ].join(" ")}
        >
          <span
            aria-hidden="true"
            className={`size-2 rounded-full ${liveMode ? "bg-primary listening-pulse" : "bg-muted-foreground"}`}
          />
          <span
            aria-hidden="true"
            className={`voice-orb size-5 ${liveMode ? "voice-orb-active" : ""}`}
          />
          {liveMode ? "Voice active" : "Open voice orb"}
        </button>

        <button
          type="button"
          data-ocid="assistant.voice.speak_button"
          onClick={handleSpeakToggle}
          disabled={!recognitionSupported || recognitionUnavailable}
          aria-pressed={isListening}
          className={[
            "press inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-card px-3 text-sm font-medium text-foreground shadow-subtle transition-smooth hover:bg-muted hover:shadow-lift focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-60",
            isListening ? "listening-pulse border-primary/40 text-primary" : "",
          ]
            .filter(Boolean)
            .join(" ")}
        >
          {isListening ? (
            <Square className="size-4" aria-hidden="true" />
          ) : (
            <Mic className="size-4" aria-hidden="true" />
          )}
          {speakLabel}
        </button>

        {isListening && (
          <button
            type="button"
            data-ocid="assistant.voice.stop_button"
            onClick={stopListening}
            className="press inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-card px-3 text-sm font-medium text-foreground shadow-subtle transition-smooth hover:bg-muted hover:shadow-lift focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          >
            <Square className="size-3.5" aria-hidden="true" />
            Stop
          </button>
        )}

        <button
          type="button"
          data-ocid="assistant.voice.read_aloud_button"
          onClick={handleReadAloud}
          disabled={!hasReply || !synthesisSupported}
          aria-pressed={isSpeaking}
          className="press inline-flex h-9 items-center gap-1.5 rounded-full px-2 text-xs font-medium text-muted-foreground transition-smooth hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-50"
        >
          {isSpeaking ? (
            <VolumeX className="size-4" aria-hidden="true" />
          ) : (
            <Volume2 className="size-4" aria-hidden="true" />
          )}
          {readLabel}
        </button>
      </div>

      {liveMode && (
        <div
          data-ocid="assistant.voice.live_panel"
          className="glass-strong flex items-center gap-4 rounded-2xl p-4"
          aria-live="polite"
        >
          <span
            aria-hidden="true"
            className={`voice-orb size-12 shrink-0 ${isListening ? "voice-orb-active" : ""}`}
          />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium text-foreground">
              {isListening
                ? "Listening…"
                : isSpeaking
                  ? "Speaking…"
                  : "Voice is ready"}
            </p>
            <p className="text-xs text-muted-foreground">
              Tap stop to interrupt and close voice mode.
            </p>
          </div>
          <button
            type="button"
            data-ocid="assistant.voice.interrupt_button"
            onClick={handleLiveModeToggle}
            className="press rounded-full border border-border bg-card px-3 py-1.5 text-sm font-medium text-foreground hover:bg-muted"
          >
            Stop
          </button>
        </div>
      )}

      {recognitionUnavailable ? (
        <output
          data-ocid="assistant.voice.fallback_note"
          aria-live="polite"
          className="rounded-xl border border-primary/20 bg-primary/5 px-3 py-2 text-xs text-primary"
        >
          {speechRecognitionFallbackNote}
        </output>
      ) : !recognitionSupported || !synthesisSupported ? (
        <p
          data-ocid="assistant.voice.unsupported_note"
          className="text-xs text-muted-foreground"
        >
          {speechSupportNote}
        </p>
      ) : null}

      {error && (
        <p
          data-ocid="assistant.voice.error_state"
          role="alert"
          className="text-xs text-destructive"
        >
          {error}
        </p>
      )}
    </div>
  );
}

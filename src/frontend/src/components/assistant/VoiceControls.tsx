import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
  isAudioCaptureSupported,
  isSpeechRecognitionSupported,
  isSpeechSynthesisSupported,
  speak,
  speechRecognitionFallbackNote,
  speechSupportNote,
  startAudioRecording,
  stopSpeaking,
  voiceOption,
} from "@/lib/speech";
import type { AudioRecording, Recognizer } from "@/lib/speech";
import { Mic, Square, Volume2, VolumeX } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

export interface VoiceControlsProps {
  /** Currently selected speech language code (e.g. "en-US"). */
  language: string;
  onLanguageChange: (code: string) => void;
  /** Called with a recognised transcript to fill and submit the composer. */
  onTranscript: (transcript: string, replyLanguage?: string) => void;
  /** Sends a recorded voice question without persisting the audio. */
  onAudio: (
    audioBase64: string,
    audioMimeType: "audio/webm" | "audio/mp4",
    replyLanguage?: string,
  ) => void;
  /** Latest assistant reply text available for read-aloud. */
  latestReply: string;
  latestReplyId: string;
  autoSpeakReplyId: string;
  isPending: boolean;
  autoSpeak: boolean;
  onAutoSpeakChange: (enabled: boolean) => void;
}

const RECOGNITION_ERRORS: Record<string, string> = {
  "not-allowed": "Microphone access was blocked. Allow it in your browser.",
  "service-not-allowed":
    "Microphone access was blocked. Allow it in your browser.",
  "no-speech": "We didn't hear anything. Try speaking again.",
  "audio-capture": "No microphone was found on this device.",
  aborted: "",
};

function audioCaptureErrorMessage(cause: unknown): string {
  if (cause instanceof DOMException) {
    if (cause.name === "NotAllowedError" || cause.name === "SecurityError") {
      return "Microphone access was blocked. Allow it in your browser.";
    }
    if (
      cause.name === "NotFoundError" ||
      cause.name === "DevicesNotFoundError"
    ) {
      return "No microphone was found on this device.";
    }
  }
  return cause instanceof Error
    ? cause.message
    : "Microphone access failed. Please try again.";
}

export function VoiceControls({
  language,
  onLanguageChange,
  onTranscript,
  onAudio,
  latestReply,
  latestReplyId,
  autoSpeakReplyId,
  isPending,
  autoSpeak,
  onAutoSpeakChange,
}: VoiceControlsProps) {
  const [isListening, setIsListening] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [liveMode, setLiveMode] = useState(false);
  const [recognitionFallback, setRecognitionFallback] = useState(false);
  const [fallbackMode, setFallbackMode] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const recognizerRef = useRef<Recognizer | null>(null);
  const audioRecorderRef = useRef<AudioRecording | null>(null);
  const audioGenerationRef = useRef(0);
  const usingAudioFallbackRef = useRef(false);
  const finalTranscriptRef = useRef("");
  const lastSpokenReplyIdRef = useRef(latestReplyId);
  const liveModeRef = useRef(false);
  const startListeningRef = useRef<() => void>(() => undefined);

  const recognitionSupported = isSpeechRecognitionSupported();
  const audioCaptureSupported = isAudioCaptureSupported();
  const synthesisSupported = isSpeechSynthesisSupported();
  const voiceInputSupported = recognitionSupported || audioCaptureSupported;
  const hasReply = latestReply.trim().length > 0;

  const stopListening = useCallback(() => {
    if (audioRecorderRef.current) {
      const recorder = audioRecorderRef.current;
      audioRecorderRef.current = null;
      setIsListening(false);
      recorder.stop();
      return;
    }
    if (usingAudioFallbackRef.current) {
      audioGenerationRef.current += 1;
      usingAudioFallbackRef.current = false;
      setIsListening(false);
      return;
    }
    recognizerRef.current?.stop();
    recognizerRef.current = null;
    setIsListening(false);
  }, []);

  const cancelListening = useCallback(() => {
    audioGenerationRef.current += 1;
    audioRecorderRef.current?.cancel();
    audioRecorderRef.current = null;
    usingAudioFallbackRef.current = false;
    finalTranscriptRef.current = "";
    recognizerRef.current?.abort();
    recognizerRef.current = null;
    setIsListening(false);
  }, []);

  const startAudioFallback = useCallback(async () => {
    setError(null);
    setRecognitionFallback(true);
    setFallbackMode(true);
    lastSpokenReplyIdRef.current = latestReplyId;
    usingAudioFallbackRef.current = true;
    setIsListening(true);
    const generation = ++audioGenerationRef.current;
    try {
      const option = voiceOption(language);
      const recorder = await startAudioRecording(
        (audio) => {
          if (generation !== audioGenerationRef.current) return;
          audioRecorderRef.current = null;
          usingAudioFallbackRef.current = false;
          setIsListening(false);
          onAudio(
            audio.audioBase64,
            audio.audioMimeType,
            option.assistantLanguage,
          );
        },
        (message) => {
          if (generation !== audioGenerationRef.current) return;
          audioRecorderRef.current = null;
          usingAudioFallbackRef.current = false;
          setIsListening(false);
          setError(message);
        },
      );
      if (generation !== audioGenerationRef.current) {
        recorder.cancel();
        return;
      }
      audioRecorderRef.current = recorder;
    } catch (cause) {
      if (generation !== audioGenerationRef.current) return;
      usingAudioFallbackRef.current = false;
      setIsListening(false);
      setError(audioCaptureErrorMessage(cause));
    }
  }, [language, latestReplyId, onAudio]);

  const startListening = useCallback(() => {
    setError(null);
    finalTranscriptRef.current = "";
    if (!recognitionSupported || recognitionFallback) {
      void startAudioFallback();
      return;
    }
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
          void startAudioFallback();
          return;
        }
        const friendly = RECOGNITION_ERRORS[message];
        setError(friendly === undefined ? message : friendly);
        setIsListening(false);
      },
      onEnd: () => {
        if (usingAudioFallbackRef.current) {
          recognizerRef.current = null;
          return;
        }
        setIsListening(false);
        recognizerRef.current = null;
        const transcript = finalTranscriptRef.current.trim();
        finalTranscriptRef.current = "";
        if (transcript) {
          onTranscript(transcript, option.assistantLanguage);
        } else if (liveModeRef.current) {
          window.setTimeout(() => {
            if (liveModeRef.current) startListeningRef.current();
          }, 250);
        }
      },
    });
    recognizerRef.current = recognizer;
    setIsListening(true);
    recognizer.start();
  }, [
    language,
    onTranscript,
    recognitionFallback,
    recognitionSupported,
    startAudioFallback,
  ]);

  useEffect(() => {
    startListeningRef.current = startListening;
  }, [startListening]);

  useEffect(() => {
    liveModeRef.current = liveMode;
  }, [liveMode]);

  useEffect(() => {
    if (
      !latestReply.trim() ||
      latestReplyId !== autoSpeakReplyId ||
      latestReplyId === lastSpokenReplyIdRef.current
    ) {
      return;
    }
    lastSpokenReplyIdRef.current = latestReplyId;
    if (!autoSpeak) {
      if (liveModeRef.current) {
        window.setTimeout(() => {
          if (liveModeRef.current) startListeningRef.current();
        }, 250);
      } else {
        setFallbackMode(false);
      }
      return;
    }
    if (
      speak(
        latestReply,
        language,
        () => {
          setIsSpeaking(false);
          if (liveModeRef.current) {
            window.setTimeout(() => {
              if (liveModeRef.current) startListeningRef.current();
            }, 250);
          } else {
            setFallbackMode(false);
          }
        },
        (message) => {
          setError(message);
          setIsSpeaking(false);
        },
      )
    ) {
      setIsSpeaking(true);
    } else if (liveModeRef.current || fallbackMode) {
      window.setTimeout(() => {
        if (liveModeRef.current) startListeningRef.current();
      }, 250);
    }
  }, [
    autoSpeak,
    autoSpeakReplyId,
    fallbackMode,
    language,
    latestReply,
    latestReplyId,
  ]);

  const handleLiveModeChange = useCallback(
    (nextValue: boolean) => {
      if (nextValue) {
        lastSpokenReplyIdRef.current = latestReplyId;
        setError(null);
        liveModeRef.current = true;
        startListening();
      } else {
        liveModeRef.current = false;
        stopSpeaking();
        setIsSpeaking(false);
        cancelListening();
      }
      setLiveMode(nextValue);
    },
    [cancelListening, latestReplyId, startListening],
  );

  const handleSpeakToggle = useCallback(() => {
    if (isListening) {
      stopListening();
      return;
    }
    startListening();
  }, [isListening, startListening, stopListening]);

  const handleAutoSpeakToggle = useCallback(() => {
    const enabled = !autoSpeak;
    if (!enabled && isSpeaking) {
      stopSpeaking();
      setIsSpeaking(false);
      if (liveModeRef.current) {
        window.setTimeout(() => {
          if (liveModeRef.current) startListeningRef.current();
        }, 250);
      }
    }
    onAutoSpeakChange(enabled);
  }, [autoSpeak, isSpeaking, onAutoSpeakChange]);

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

  // Stop active capture and speech when the component unmounts.
  useEffect(() => {
    return () => {
      stopSpeaking();
      audioGenerationRef.current += 1;
      audioRecorderRef.current?.cancel();
      finalTranscriptRef.current = "";
      recognizerRef.current?.abort();
    };
  }, []);

  const speakLabel = isListening
    ? usingAudioFallbackRef.current
      ? "Listening… Tap to send"
      : "Listening…"
    : "Speak";
  const readLabel = isSpeaking ? "Stop reading" : "Read aloud";
  const voiceStage = isSpeaking
    ? "speaking"
    : isPending
      ? "thinking"
      : isListening
        ? "listening"
        : "idle";

  return (
    <Dialog open={liveMode} onOpenChange={(open) => handleLiveModeChange(open)}>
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
            onClick={() => handleLiveModeChange(!liveMode)}
            disabled={!voiceInputSupported || !synthesisSupported}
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
            data-ocid="assistant.voice.auto_speak_toggle"
            aria-pressed={autoSpeak}
            onClick={handleAutoSpeakToggle}
            disabled={!synthesisSupported}
            className={[
              "press inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-sm font-medium transition-smooth focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-60",
              autoSpeak
                ? "border-primary/40 bg-primary/10 text-primary"
                : "border-border bg-card text-foreground hover:bg-muted",
            ].join(" ")}
          >
            <Volume2 className="size-4" aria-hidden="true" />
            Auto-Speak {autoSpeak ? "On" : "Off"}
          </button>

          <button
            type="button"
            data-ocid="assistant.voice.speak_button"
            onClick={handleSpeakToggle}
            disabled={!voiceInputSupported}
            aria-pressed={isListening}
            className={[
              "press inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-card px-3 text-sm font-medium text-foreground shadow-subtle transition-smooth hover:bg-muted hover:shadow-lift focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-60",
              isListening
                ? "listening-pulse border-primary/40 text-primary"
                : "",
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
              onClick={recognitionFallback ? cancelListening : stopListening}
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

        {recognitionFallback ? (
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
      <DialogContent
        data-ocid="assistant.voice.live_panel"
        className="glass-strong max-w-md rounded-bubble border-border p-6"
        aria-live="polite"
      >
        <DialogHeader className="items-center text-center">
          <DialogTitle>Voice assistant</DialogTitle>
          <DialogDescription>
            Speak naturally. Pearly will reply aloud and listen again.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col items-center gap-5 py-5">
          <div
            aria-hidden="true"
            data-stage={voiceStage}
            className={`voice-orb voice-orb-${voiceStage} size-28`}
          >
            <span className="voice-orb-ring voice-orb-ring-one" />
            <span className="voice-orb-ring voice-orb-ring-two" />
            <span className="voice-orb-ring voice-orb-ring-three" />
            <span className="voice-orb-equalizer">
              <i />
              <i />
              <i />
              <i />
              <i />
            </span>
          </div>
          <div className="text-center">
            <p className="text-base font-medium text-foreground">
              {voiceStage === "listening"
                ? "Listening…"
                : voiceStage === "thinking"
                  ? "Thinking…"
                  : voiceStage === "speaking"
                    ? "Speaking…"
                    : "Voice is ready"}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              {autoSpeak
                ? "Auto-Speak is on. Tap End Voice whenever you're done."
                : "Auto-Speak is off. Tap End Voice whenever you're done."}
            </p>
          </div>
          {isListening && usingAudioFallbackRef.current && (
            <button
              type="button"
              data-ocid="assistant.voice.send_recording_button"
              onClick={stopListening}
              className="press rounded-full border border-border bg-card px-4 py-2 text-sm font-medium text-foreground transition-smooth hover:bg-muted"
            >
              Send recording
            </button>
          )}
          <button
            type="button"
            data-ocid="assistant.voice.interrupt_button"
            onClick={() => handleLiveModeChange(false)}
            className="press rounded-full bg-primary-gradient px-5 py-2 text-sm font-medium text-primary-foreground shadow-subtle transition-smooth hover:shadow-lift"
          >
            End Voice
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

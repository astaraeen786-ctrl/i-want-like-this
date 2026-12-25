/**
 * Browser speech helpers shared by the voice UI. Everything degrades
 * gracefully: when the Web Speech APIs are missing, the checks return false
 * and the wrappers become no-ops instead of throwing.
 */

export interface VoiceLanguage {
  code: string;
  label: string;
  recognitionCode?: string;
  assistantLanguage?: string;
}

/** Languages offered in the voice selector, in display order. */
export const VOICE_LANGUAGES: VoiceLanguage[] = [
  { code: "en-US", label: "English" },
  { code: "ne-NP", label: "Nepali" },
  { code: "hi-IN", label: "Hindi" },
  {
    code: "mai-IN",
    label: "Maithili",
    recognitionCode: "hi-IN",
    assistantLanguage: "Maithili",
  },
];

export function voiceOption(code: string): VoiceLanguage {
  return (
    VOICE_LANGUAGES.find((language) => language.code === code) ??
    VOICE_LANGUAGES[0]
  );
}

/** Explains that voice relies on the browser and Maithili support varies. */
export const speechSupportNote =
  "Voice uses your browser's speech features. Maithili support depends on your browser.";

/* ------------------------------------------------------------------ */
/* Minimal Web Speech typings (not in the standard DOM lib).          */
/* ------------------------------------------------------------------ */

interface SpeechRecognitionAlternative {
  transcript: string;
  confidence: number;
}

interface SpeechRecognitionResult {
  readonly length: number;
  isFinal: boolean;
  [index: number]: SpeechRecognitionAlternative;
}

interface SpeechRecognitionResultList {
  readonly length: number;
  [index: number]: SpeechRecognitionResult;
}

interface SpeechRecognitionEventLike extends Event {
  results: SpeechRecognitionResultList;
}

interface SpeechRecognitionErrorEventLike extends Event {
  error: string;
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

interface SpeechWindow {
  SpeechRecognition?: SpeechRecognitionCtor;
  webkitSpeechRecognition?: SpeechRecognitionCtor;
  speechSynthesis?: SpeechSynthesis;
}

function speechWindow(): SpeechWindow | null {
  if (typeof window === "undefined") return null;
  return window as unknown as SpeechWindow;
}

function getRecognitionCtor(): SpeechRecognitionCtor | null {
  const win = speechWindow();
  if (!win) return null;
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

/* ------------------------------------------------------------------ */
/* Recognition                                                        */
/* ------------------------------------------------------------------ */

export function isSpeechRecognitionSupported(): boolean {
  return getRecognitionCtor() !== null;
}

export interface RecognizerHandlers {
  onResult: (transcript: string, isFinal: boolean) => void;
  onError?: (message: string) => void;
  onEnd?: () => void;
}

export interface Recognizer {
  start: () => void;
  stop: () => void;
}

/** Wrap `SpeechRecognition` for one language; returns start/stop handles. */
export function createRecognizer(
  lang: string,
  { onResult, onError, onEnd }: RecognizerHandlers,
): Recognizer {
  const Ctor = getRecognitionCtor();
  if (!Ctor) {
    return {
      start: () =>
        onError?.("Speech recognition is not available in this browser."),
      stop: () => undefined,
    };
  }

  const recognition = new Ctor();
  recognition.lang = lang;
  recognition.continuous = false;
  recognition.interimResults = true;
  recognition.maxAlternatives = 1;

  recognition.onresult = (event) => {
    let transcript = "";
    let isFinal = false;
    for (let i = 0; i < event.results.length; i += 1) {
      const result = event.results[i];
      transcript += result[0]?.transcript ?? "";
      if (result.isFinal) isFinal = true;
    }
    onResult(transcript.trim(), isFinal);
  };
  recognition.onerror = (event) => {
    onError?.(event.error || "Speech recognition failed.");
  };
  recognition.onend = () => {
    onEnd?.();
  };

  return {
    start: () => {
      try {
        recognition.start();
      } catch {
        onError?.("Speech recognition could not start.");
      }
    },
    stop: () => {
      try {
        recognition.stop();
      } catch {
        /* already stopped */
      }
    },
  };
}

/* ------------------------------------------------------------------ */
/* Synthesis                                                          */
/* ------------------------------------------------------------------ */

export function isSpeechSynthesisSupported(): boolean {
  return typeof window !== "undefined" && !!speechWindow()?.speechSynthesis;
}

/** Speak `text` in `lang`; cancels any in-progress utterance first. */
export function speak(
  text: string,
  lang: string,
  onFinished?: () => void,
): boolean {
  const synth = speechWindow()?.speechSynthesis;
  if (!synth || !text.trim()) return false;
  synth.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = voiceOption(lang).code;
  if (onFinished) {
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      onFinished();
    };
    utterance.onend = finish;
    utterance.onerror = finish;
  }
  synth.speak(utterance);
  return true;
}

/** Stop any in-progress speech. */
export function stopSpeaking(): void {
  speechWindow()?.speechSynthesis?.cancel();
}

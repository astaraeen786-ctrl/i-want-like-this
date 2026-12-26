function transliterateDevanagari(input: string): string {
  const map: Record<string, string> = {
    अ: "a",
    आ: "aa",
    इ: "i",
    ई: "ee",
    उ: "u",
    ऊ: "oo",
    ए: "e",
    ऐ: "ai",
    ओ: "o",
    औ: "au",
    क: "ka",
    ख: "kha",
    ग: "ga",
    घ: "gha",
    ङ: "nga",
    च: "cha",
    छ: "chha",
    ज: "ja",
    झ: "jha",
    ञ: "nya",
    ट: "ta",
    ठ: "tha",
    ड: "da",
    ढ: "dha",
    ण: "na",
    त: "ta",
    थ: "tha",
    द: "da",
    ध: "dha",
    न: "na",
    प: "pa",
    फ: "pha",
    ब: "ba",
    भ: "bha",
    म: "ma",
    य: "ya",
    र: "ra",
    ल: "la",
    व: "va",
    श: "sha",
    ष: "sha",
    स: "sa",
    ह: "ha",
    "ा": "aa",
    "ि": "i",
    "ी": "ee",
    "ु": "u",
    "ू": "oo",
    "े": "e",
    "ै": "ai",
    "ो": "o",
    "ौ": "au",
    "ं": "n",
    "ँ": "n",
    "ः": "h",
    "्": "",
    "।": ".",
    "॥": ".",
  };
  return input
    .replace(/[\u0900-\u097F]/g, (ch) => map[ch] ?? ch)
    .replace(/a([aeiou])/g, "$1");
}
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
  { code: "en-US", label: "English", assistantLanguage: "English" },
  { code: "ne-NP", label: "Nepali", assistantLanguage: "Nepali" },
  { code: "hi-IN", label: "Hindi", assistantLanguage: "Hindi" },
  { code: "ml-IN", label: "Malayalam", assistantLanguage: "Malayalam" },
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
  "Voice uses your browser's speech features. Audio recording is used when speech recognition is unavailable.";
export const speechRecognitionFallbackNote =
  "Speech recognition isn't available in this browser. Pearly will use a voice recording instead.";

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
  abort: () => void;
}

export interface RecordedAudio {
  audioBase64: string;
  audioMimeType: "audio/webm" | "audio/mp4";
}

export interface AudioRecording {
  stop: () => void;
  cancel: () => void;
}

const MAX_VOICE_RECORDING_BYTES = 4_500_000;

export function isAudioCaptureSupported(): boolean {
  return (
    typeof navigator !== "undefined" &&
    !!navigator.mediaDevices?.getUserMedia &&
    typeof MediaRecorder !== "undefined"
  );
}

export async function startAudioRecording(
  onComplete: (audio: RecordedAudio) => void,
  onError: (message: string) => void,
): Promise<AudioRecording> {
  if (!isAudioCaptureSupported()) {
    throw new Error("Voice recording isn't supported in this browser.");
  }
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  let recorder: MediaRecorder;
  try {
    const preferredType = [
      "audio/webm;codecs=opus",
      "audio/webm",
      "audio/mp4",
    ].find((type) => MediaRecorder.isTypeSupported(type));
    recorder = new MediaRecorder(
      stream,
      preferredType ? { mimeType: preferredType } : undefined,
    );
  } catch {
    for (const track of stream.getTracks()) track.stop();
    throw new Error("Voice recording couldn't start on this device.");
  }

  const chunks: Blob[] = [];
  let cancelled = false;
  let recordedBytes = 0;
  const stopTracks = () => {
    for (const track of stream.getTracks()) track.stop();
  };
  recorder.ondataavailable = (event) => {
    if (event.data.size === 0) return;
    recordedBytes += event.data.size;
    if (recordedBytes > MAX_VOICE_RECORDING_BYTES) {
      cancelled = true;
      onError(
        "That voice recording is too long. Please try a shorter message.",
      );
      if (recorder.state === "recording") recorder.stop();
      stopTracks();
      return;
    }
    chunks.push(event.data);
  };
  recorder.onerror = () => {
    if (!cancelled) {
      cancelled = true;
      onError("Voice recording failed. Please try again.");
    }
    stopTracks();
  };
  recorder.onstop = () => {
    stopTracks();
    if (cancelled) return;
    const blob = new Blob(chunks, { type: recorder.mimeType });
    const mimeType = blob.type.split(";")[0];
    if (
      blob.size === 0 ||
      (mimeType !== "audio/webm" && mimeType !== "audio/mp4")
    ) {
      onError("The voice recording was empty or used an unsupported format.");
      return;
    }
    if (blob.size > MAX_VOICE_RECORDING_BYTES) {
      onError(
        "That voice recording is too long. Please try a shorter message.",
      );
      return;
    }
    void blob
      .arrayBuffer()
      .then((buffer) => {
        const bytes = new Uint8Array(buffer);
        let binary = "";
        for (let offset = 0; offset < bytes.length; offset += 0x8000) {
          binary += String.fromCharCode(
            ...bytes.subarray(offset, offset + 0x8000),
          );
        }
        onComplete({
          audioBase64: btoa(binary),
          audioMimeType: mimeType,
        });
      })
      .catch(() =>
        onError("The voice recording couldn't be prepared. Please try again."),
      );
  };

  try {
    recorder.start();
  } catch {
    stopTracks();
    throw new Error("Voice recording couldn't start on this device.");
  }

  return {
    stop: () => {
      if (recorder.state === "recording") recorder.stop();
    },
    cancel: () => {
      cancelled = true;
      if (recorder.state === "recording") recorder.stop();
      else stopTracks();
    },
  };
}

/** Wrap `SpeechRecognition` for one language; returns start/stop handles. */
export function createRecognizer(
  lang: string,
  { onResult, onError, onEnd }: RecognizerHandlers,
): Recognizer {
  const Ctor = getRecognitionCtor();
  if (!Ctor) {
    return {
      start: () => onError?.("service-not-allowed"),
      stop: () => undefined,
      abort: () => undefined,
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
      } catch (cause) {
        onError?.(
          cause instanceof DOMException && cause.name === "NotAllowedError"
            ? "not-allowed"
            : "service-not-allowed",
        );
      }
    },
    stop: () => {
      try {
        recognition.stop();
      } catch {
        /* already stopped */
      }
    },
    abort: () => {
      try {
        recognition.abort();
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

function cleanForSpeech(text: string): string {
  return text
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/^\s{0,3}#{1,6}\s*/gm, "")
    .replace(/^\s*(?:[-*+]|\d+[.)])\s+/gm, "")
    .replace(/^\s*>\s?/gm, "")
    .replace(/[`*_>#~]/g, "")
    .replace(/\|/g, " ")
    .replace(/https?:\/\/\S+/gi, " ")
    .replace(/[\p{S}\p{C}]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function rankedVoice(voices: SpeechSynthesisVoice[], language: string) {
  const exactLanguage = language.toLowerCase();
  const languagePrefix = exactLanguage.slice(0, 2);
  const naturalVoiceNames =
    /\b(?:natural|neural|online|premium|enhanced|google|microsoft|aria|ava|swara|neerja)\b/i;
  const harshVoiceNames = /\b(?:espeak|compact|robotic|legacy)\b/i;
  return voices
    .filter((voice) => voice.lang.toLowerCase().startsWith(languagePrefix))
    .map((voice) => {
      let score =
        voice.lang.toLowerCase() === exactLanguage
          ? 100
          : voice.lang.toLowerCase().startsWith(languagePrefix)
            ? 50
            : 0;
      if (naturalVoiceNames.test(`${voice.name} ${voice.voiceURI}`))
        score += 80;
      if (harshVoiceNames.test(`${voice.name} ${voice.voiceURI}`)) score -= 100;
      if (!voice.localService) score += 10;
      if (voice.default) score += 1;
      return { voice, score };
    })
    .sort((left, right) => right.score - left.score)[0]?.voice;
}

function sentenceChunks(text: string): string[] {
  const sentences = text.match(/[^.!?।]+[.!?।]*/gu) ?? [text];
  const chunks: string[] = [];
  let chunk = "";
  for (const sentence of sentences) {
    const next = `${chunk} ${sentence}`.trim();
    if (chunk && next.length > 220) {
      chunks.push(chunk);
      chunk = sentence.trim();
    } else {
      chunk = next;
    }
  }
  if (chunk) chunks.push(chunk);
  return chunks;
}

let pendingChunkTimer: number | null = null;

/** Speak `text` in `lang`; cancels any in-progress utterance first. */
export function speak(
  text: string,
  lang: string,
  onFinished?: () => void,
  onError?: (message: string) => void,
): boolean {
  const synth = speechWindow()?.speechSynthesis;
  if (!synth || !text.trim()) return false;
  if (pendingChunkTimer !== null) {
    window.clearTimeout(pendingChunkTimer);
    pendingChunkTimer = null;
  }
  synth.cancel();
  const spokenText = cleanForSpeech(text);
  if (!spokenText) return false;
  const chunks = sentenceChunks(spokenText);
  const voiceLanguage = voiceOption(lang).code;
  let voice: SpeechSynthesisVoice | undefined;
  try {
    const voices = synth.getVoices();
    voice =
      rankedVoice(voices, voiceLanguage) ??
      (voiceLanguage === "mai-IN" ? rankedVoice(voices, "hi-IN") : undefined);
  } catch {
    voice = undefined;
  }
  let finished = false;
  let chunkIndex = 0;
  const finish = () => {
    if (finished) return;
    finished = true;
    onFinished?.();
  };
  const speakNext = () => {
    if (finished) return;
    const chunk = chunks[chunkIndex];
    if (!chunk) {
      finish();
      return;
    }
    const utterance = new SpeechSynthesisUtterance(
      /[ऀ-ॿ]/.test(chunk) &&
        !window.speechSynthesis
          .getVoices()
          .some((v) => /^(hi|ne|mr|mai)/i.test(v.lang))
        ? transliterateDevanagari(chunk)
        : chunk,
    );
    utterance.lang = voiceLanguage;
    utterance.rate = 0.98;
    utterance.pitch = 1.02;
    if (voice) utterance.voice = voice;
    utterance.onend = () => {
      chunkIndex += 1;
      if (chunkIndex < chunks.length) {
        pendingChunkTimer = window.setTimeout(() => {
          pendingChunkTimer = null;
          speakNext();
        }, 180);
      } else {
        finish();
      }
    };
    utterance.onerror = (event) => {
      finish();
      if (event.error === "canceled" || event.error === "interrupted") return;
      onError?.(
        event.error === "network"
          ? "Speech audio could not load. Check your connection or try an installed voice."
          : "Speech could not be played. Please try again.",
      );
    };
    try {
      synth.speak(utterance);
    } catch {
      finish();
      onError?.(
        "Speech is unavailable while offline. You can continue using text.",
      );
    }
  };
  try {
    speakNext();
  } catch {
    finish();
    return false;
  }
  return true;
}

/** Stop any in-progress speech. */
export function stopSpeaking(): void {
  if (pendingChunkTimer !== null) {
    window.clearTimeout(pendingChunkTimer);
    pendingChunkTimer = null;
  }
  speechWindow()?.speechSynthesis?.cancel();
}

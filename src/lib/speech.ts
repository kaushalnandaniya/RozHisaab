/**
 * Browser Web Speech API SpeechRecognition wrapper with Hindi, Gujarati, Marathi, and English support.
 *
 * Production hardening:
 *  - Accumulates full transcript across natural pauses (never drops earlier clauses)
 *  - Fires `onEnd` cleanly so UI never gets stuck in "Listening" state on silence
 *  - Distinguishes normal stop/aborted/no-speech from permission/hardware errors
 */

export interface SpeechRecognitionEvent extends Event {
  results: SpeechRecognitionResultList;
  resultIndex: number;
}

export interface SpeechRecognitionErrorEvent extends Event {
  error: string;
  message?: string;
}

export interface SpeechRecognitionResultList {
  length: number;
  item(index: number): SpeechRecognitionResult;
  [index: number]: SpeechRecognitionResult;
}

export interface SpeechRecognitionResult {
  isFinal: boolean;
  length: number;
  item(index: number): SpeechRecognitionAlternative;
  [index: number]: SpeechRecognitionAlternative;
}

export interface SpeechRecognitionAlternative {
  transcript: string;
  confidence: number;
}

export interface ISpeechRecognition extends EventTarget {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((this: ISpeechRecognition, ev: SpeechRecognitionEvent) => void) | null;
  onerror: ((this: ISpeechRecognition, ev: SpeechRecognitionErrorEvent) => void) | null;
  onend: ((this: ISpeechRecognition, ev: Event) => void) | null;
  onstart: ((this: ISpeechRecognition, ev: Event) => void) | null;
}

declare global {
  interface Window {
    SpeechRecognition?: new () => ISpeechRecognition;
    webkitSpeechRecognition?: new () => ISpeechRecognition;
  }
}

export function isSpeechRecognitionSupported(): boolean {
  if (typeof window === 'undefined') return false;
  return Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
}

export class SpeechRecorder {
  private recognition: ISpeechRecognition | null = null;
  private isListening = false;
  private manualStop = false;
  private lastTranscript = '';
  private deliveredFinal = false;
  private onTranscriptUpdate?: (transcript: string, isFinal: boolean) => void;
  private onError?: (err: string) => void;
  private onSessionEnd?: (finalTranscript: string) => void;

  constructor(lang: string = 'hi-IN') {
    if (typeof window === 'undefined') return;
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (SpeechRec) {
      this.recognition = new SpeechRec();
      this.recognition.continuous = false;
      this.recognition.interimResults = true;
      this.recognition.lang = lang;

      this.recognition.onresult = (event: SpeechRecognitionEvent) => {
        let finalText = '';
        let interimText = '';

        for (let i = 0; i < event.results.length; ++i) {
          const piece = event.results[i][0]?.transcript || '';
          if (event.results[i].isFinal) {
            finalText += piece;
          } else {
            interimText += piece;
          }
        }

        const combined = (finalText + ' ' + interimText).replace(/\s+/g, ' ').trim();
        this.lastTranscript = combined;

        const allFinal =
          event.results.length > 0 &&
          Array.from({ length: event.results.length }).every((_, idx) => event.results[idx].isFinal);

        if (allFinal && finalText.trim()) {
          this.deliveredFinal = true;
          this.onTranscriptUpdate?.(finalText.trim(), true);
        } else if (combined) {
          this.onTranscriptUpdate?.(combined, false);
        }
      };

      this.recognition.onerror = (e: SpeechRecognitionErrorEvent) => {
        this.isListening = false;
        const code = e?.error || 'unknown';
        if (code === 'aborted' && this.manualStop) {
          return;
        }
        if (code === 'no-speech') {
          this.onError?.('No voice detected. Tap the mic and speak clearly, or type below.');
        } else if (code === 'not-allowed' || code === 'service-not-allowed') {
          this.onError?.('Microphone permission blocked. Allow mic access in browser settings or type below.');
        } else if (code === 'audio-capture') {
          this.onError?.('No microphone found. Check your mic or type your command below.');
        } else if (code === 'network') {
          this.onError?.('Speech service needs internet. Type your command below to queue offline.');
        } else {
          this.onError?.('Could not capture voice. Please try again or type below.');
        }
      };

      this.recognition.onend = () => {
        this.isListening = false;
        const leftover = this.deliveredFinal ? '' : this.lastTranscript.trim();
        this.onSessionEnd?.(leftover);
      };
    }
  }

  public setLanguage(lang: string) {
    if (this.recognition) {
      this.recognition.lang = lang;
    }
  }

  public start(
    onTranscript: (transcript: string, isFinal: boolean) => void,
    onError?: (err: string) => void,
    onEnd?: (fallbackTranscript: string) => void
  ) {
    if (!this.recognition) {
      onError?.('Speech Recognition is not supported in this browser. Use Chrome/Edge or type below.');
      return;
    }

    if (this.isListening) return;

    this.manualStop = false;
    this.lastTranscript = '';
    this.deliveredFinal = false;
    this.onTranscriptUpdate = onTranscript;
    this.onError = onError;
    this.onSessionEnd = onEnd;

    try {
      this.recognition.start();
      this.isListening = true;
    } catch {
      this.isListening = false;
      onError?.('Microphone is busy. Please wait a second and tap again.');
    }
  }

  public stop() {
    if (this.recognition && this.isListening) {
      this.manualStop = true;
      try {
        this.recognition.stop();
      } catch {
        // ignore
      }
      this.isListening = false;
    }
  }
}

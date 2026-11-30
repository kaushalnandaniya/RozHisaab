/**
 * Browser SpeechSynthesis wrapper for Hindi (hi-IN) and English (en-IN).
 * Respects user mute preference (`isAudioMuted`).
 */
import { isAudioMuted } from './audio-prefs';

export function speakHindi(text: string, onEnd?: () => void) {
  if (typeof window === 'undefined' || !window.speechSynthesis || isAudioMuted()) {
    onEnd?.();
    return;
  }

  try {
    window.speechSynthesis.cancel();

    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = 1.05;
    utterance.pitch = 1.0;

    const voices = window.speechSynthesis.getVoices();
    const hindiVoice =
      voices.find((v) => v.lang === 'hi-IN' || v.lang.startsWith('hi')) ||
      voices.find((v) => v.lang === 'en-IN') ||
      voices.find((v) => v.lang.startsWith('en'));

    if (hindiVoice) {
      utterance.voice = hindiVoice;
      utterance.lang = hindiVoice.lang;
    } else {
      utterance.lang = 'hi-IN';
    }

    if (onEnd) {
      utterance.onend = () => onEnd();
      utterance.onerror = () => onEnd();
    }

    window.speechSynthesis.speak(utterance);
  } catch {
    onEnd?.();
  }
}

export function stopSpeaking() {
  if (typeof window !== 'undefined' && window.speechSynthesis) {
    window.speechSynthesis.cancel();
  }
}

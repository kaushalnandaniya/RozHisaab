/**
 * Client-side Audio / Voice Reply Preference (persisted in localStorage).
 * Allows users in quiet rooms or early mornings to mute chimes and TTS voice replies.
 */

const AUDIO_PREF_KEY = 'rozhisaab_audio_muted_v1';
const AUDIO_EVENT = 'rozhisaab:audio-pref-changed';

export function isAudioMuted(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(AUDIO_PREF_KEY) === 'true';
  } catch {
    return false;
  }
}

export function setAudioMuted(muted: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(AUDIO_PREF_KEY, muted ? 'true' : 'false');
    if (muted && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    window.dispatchEvent(new CustomEvent(AUDIO_EVENT, { detail: { muted } }));
  } catch {
    // ignore storage errors
  }
}

export function subscribeAudioPref(cb: (muted: boolean) => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = () => cb(isAudioMuted());
  window.addEventListener(AUDIO_EVENT, handler);
  window.addEventListener('storage', handler);
  return () => {
    window.removeEventListener(AUDIO_EVENT, handler);
    window.removeEventListener('storage', handler);
  };
}

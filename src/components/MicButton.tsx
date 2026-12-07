'use client';

import React, { useState, useEffect, useRef } from 'react';
import {
  Mic,
  Square,
  Volume2,
  Loader2,
  AlertCircle,
  Send,
  ChevronDown,
  ChevronUp,
  HelpCircle,
  ClipboardList,
  PlusCircle,
  Layers
} from 'lucide-react';
import { SpeechRecorder, isSpeechRecognitionSupported } from '@/lib/speech';
import { playMicStartBeep } from '@/lib/chime';
import AudioWaveform from '@/components/AudioWaveform';

interface MicButtonProps {
  onTranscriptComplete: (transcript: string, intentHint?: string) => void;
  isProcessing?: boolean;
  variant?: 'household' | 'vendor';
  examples?: Array<{ label: string; text: string; hint?: string }>;
}

const LANGUAGES: Array<{ code: 'hi-IN' | 'gu-IN' | 'mr-IN' | 'en-IN'; label: string }> = [
  { code: 'hi-IN', label: 'हिन्दी' },
  { code: 'gu-IN', label: 'ગુજરાતી' },
  { code: 'mr-IN', label: 'मराठी' },
  { code: 'en-IN', label: 'English' },
];

export default function MicButton({
  onTranscriptComplete,
  isProcessing,
  variant = 'household',
  examples,
}: MicButtonProps) {
  const [isListening, setIsListening] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState('');
  const [lang, setLang] = useState<'hi-IN' | 'gu-IN' | 'mr-IN' | 'en-IN'>('hi-IN');
  const [supported, setSupported] = useState(true);
  const [mediaRecorderSupported, setMediaRecorderSupported] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [typedCommand, setTypedCommand] = useState('');
  const [showExamples, setShowExamples] = useState(false);
  const [intentHint, setIntentHint] = useState<string>(variant === 'vendor' ? 'delivery' : 'log');

  useEffect(() => {
    setIntentHint(variant === 'vendor' ? 'delivery' : 'log');
  }, [variant]);

  const recorderRef = useRef<SpeechRecorder | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);

  useEffect(() => {
    const webSpeechOk = isSpeechRecognitionSupported();
    setSupported(webSpeechOk);
    setMediaRecorderSupported(
      typeof window !== 'undefined' &&
        typeof navigator !== 'undefined' &&
        Boolean(navigator.mediaDevices?.getUserMedia) &&
        typeof MediaRecorder !== 'undefined'
    );
    if (webSpeechOk) {
      recorderRef.current = new SpeechRecorder(lang);
    }

    return () => {
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        try {
          mediaRecorderRef.current.stop();
        } catch {
          // ignore
        }
      }
      mediaStreamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  useEffect(() => {
    if (recorderRef.current) {
      recorderRef.current.setLanguage(lang);
    }
  }, [lang]);

  const stopMediaTracks = () => {
    mediaStreamRef.current?.getTracks().forEach((t) => t.stop());
    mediaStreamRef.current = null;
  };

  // Safari / Firefox audio recording fallback -> POST /api/transcribe
  const toggleMediaRecorderFallback = async () => {
    if (isListening && mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      setIsListening(false);
      return;
    }

    if (!mediaRecorderSupported) {
      setErrorMsg('Voice recording is unavailable in this browser. Type your command below.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      audioChunksRef.current = [];

      const preferredMime = MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : MediaRecorder.isTypeSupported('audio/mp4')
        ? 'audio/mp4'
        : '';

      const mr = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);

      mr.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          audioChunksRef.current.push(ev.data);
        }
      };

      mr.onstop = async () => {
        stopMediaTracks();
        const blob = new Blob(audioChunksRef.current, { type: mr.mimeType || 'audio/webm' });
        if (blob.size < 200) {
          setErrorMsg('Audio too short. Tap the mic and speak clearly, or type below.');
          return;
        }

        setIsTranscribing(true);
        try {
          const ext = (mr.mimeType || '').includes('mp4') ? 'm4a' : 'webm';
          const formData = new FormData();
          formData.append('audio', blob, `voice.${ext}`);
          formData.append('language', lang.slice(0, 2));

          const res = await fetch('/api/transcribe', { method: 'POST', body: formData });
          const data = await res.json();

          if (data?.success && typeof data.transcript === 'string' && data.transcript.trim()) {
            onTranscriptComplete(data.transcript.trim(), intentHint);
          } else if (data?.available === false) {
            setErrorMsg('Voice recording fallback needs Chrome/Edge or server Whisper setup. You can type commands below.');
          } else {
            setErrorMsg(data?.error || 'Could not understand audio. Please try again or type below.');
          }
        } catch {
          setErrorMsg('Offline right now — type your command below to save it for auto-sync.');
        } finally {
          setIsTranscribing(false);
        }
      };

      mediaRecorderRef.current = mr;
      playMicStartBeep();
      setIsListening(true);
      setInterimTranscript('Recording... tap Stop when finished');
      mr.start();
    } catch {
      stopMediaTracks();
      setErrorMsg('Microphone permission denied. You can still type commands below.');
    }
  };

  const toggleListening = () => {
    setErrorMsg(null);

    if (!supported) {
      void toggleMediaRecorderFallback();
      return;
    }

    if (!recorderRef.current) return;

    if (isListening) {
      recorderRef.current.stop();
      setIsListening(false);
      if (interimTranscript.trim()) {
        onTranscriptComplete(interimTranscript, intentHint);
        setInterimTranscript('');
      }
    } else {
      setInterimTranscript('');
      setIsListening(true);
      playMicStartBeep();
      recorderRef.current.start(
        (transcript, isFinal) => {
          setInterimTranscript(transcript);
          if (isFinal) {
            setIsListening(false);
            onTranscriptComplete(transcript, intentHint);
            setInterimTranscript('');
          }
        },
        (err) => {
          setIsListening(false);
          setInterimTranscript('');
          setErrorMsg(err);
        },
        (fallbackTranscript) => {
          setIsListening(false);
          setInterimTranscript('');
          if (fallbackTranscript) {
            onTranscriptComplete(fallbackTranscript, intentHint);
          }
        }
      );
    }
  };

  const handleTypedSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const text = typedCommand.trim();
    if (!text || busy) return;
    setErrorMsg(null);
    onTranscriptComplete(text, intentHint);
    setTypedCommand('');
  };

  const showFloatingVoice = false; // managed smoothly by dashboards
  void showFloatingVoice;
  const isVendor = variant === 'vendor';
  const busy = Boolean(isProcessing || isTranscribing);

  const intentTabs = isVendor
    ? [
        { id: 'delivery', label: 'Route Log', icon: Layers },
        { id: 'add_flat', label: 'Add Flat', icon: PlusCircle },
        { id: 'ask', label: 'Vasooli Q&A', icon: HelpCircle },
      ]
    : [
        { id: 'log', label: 'Daily Log', icon: ClipboardList },
        { id: 'add_vendor', label: 'Add Vendor', icon: PlusCircle },
        { id: 'ask', label: 'Ask Hisaab', icon: HelpCircle },
      ];

  const inputPlaceholder = isVendor
    ? intentHint === 'add_flat'
      ? 'e.g. "Flat 405 Nandaniya ji daily 2 litres"...'
      : intentHint === 'ask'
      ? 'e.g. "Flat 402 ka balance?" or "Total vasooli"...'
      : 'Or type: "Flat 402 dedh litre, 104 chhutti"...'
    : intentHint === 'add_vendor'
    ? 'e.g. "Ramu Car Wash, rate 500 rupaye mahina"...'
    : intentHint === 'ask'
    ? 'e.g. "Is mahine paani ka bill kitna?"...'
    : 'Or type: "Aaj doodh dedh litre, 2 water can"...';

  return (
    <div className="flex flex-col items-center w-full py-4 space-y-3.5">
      {/* Intent Mode Selector Tabs */}
      <div className="inline-flex items-center gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200/80">
        {intentTabs.map((tab) => {
          const Icon = tab.icon;
          const active = intentHint === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setIntentHint(tab.id)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 transition-all ${
                active
                  ? isVendor
                    ? 'bg-emerald-600 text-white shadow-2xs'
                    : 'bg-blue-600 text-white shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Icon className="w-3 h-3" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Compact 1-Tap Language Selector */}
      <div className="inline-flex items-center gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200/80">
        {LANGUAGES.map((l) => (
          <button
            key={l.code}
            type="button"
            onClick={() => setLang(l.code)}
            className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all ${
              lang === l.code
                ? isVendor
                  ? 'bg-white text-emerald-700 shadow-2xs'
                  : 'bg-white text-blue-700 shadow-2xs'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            {l.label}
          </button>
        ))}
      </div>

      {/* Tactile Voice Mic Button */}
      <div className="relative flex flex-col items-center">
        <div className="relative flex items-center justify-center">
          {isListening && (
            <>
              <span
                className={`absolute w-32 h-32 rounded-full opacity-25 animate-ping ${
                  isVendor ? 'bg-emerald-500' : 'bg-blue-500'
                }`}
              />
              <span
                className={`absolute w-40 h-40 rounded-full opacity-15 animate-pulse ${
                  isVendor ? 'bg-teal-400' : 'bg-indigo-400'
                }`}
              />
            </>
          )}

          <button
            type="button"
            onClick={toggleListening}
            disabled={busy}
            aria-label={isListening ? 'Stop listening' : 'Tap to speak'}
            className={`relative z-10 w-24 h-24 rounded-full flex flex-col items-center justify-center text-white transition-all active:scale-95 ${
              isListening
                ? 'bg-rose-600 hover:bg-rose-700 shadow-xl shadow-rose-500/35 ring-4 ring-rose-100'
                : busy
                ? 'bg-amber-500 shadow-lg shadow-amber-500/30 ring-4 ring-amber-50'
                : isVendor
                ? 'bg-gradient-to-br from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 shadow-xl shadow-emerald-600/25 ring-4 ring-emerald-50'
                : 'bg-gradient-to-br from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 shadow-xl shadow-blue-600/25 ring-4 ring-blue-50'
            }`}
          >
            {busy ? (
              <Loader2 className="w-8 h-8 animate-spin" />
            ) : isListening ? (
              <Square className="w-7 h-7 fill-current" />
            ) : (
              <Mic className="w-9 h-9" />
            )}
          </button>
        </div>

        <span aria-live="polite" className="mt-2.5 text-xs font-bold text-slate-700">
          {isTranscribing
            ? 'Transcribing audio...'
            : isProcessing
            ? 'Updating your ledger...'
            : isListening
            ? 'Listening — tap to stop'
            : 'Tap mic & speak naturally'}
        </span>
      </div>

      {/* Live Waveform & Spoken Transcript Preview */}
      <AudioWaveform isListening={isListening} variant={variant} />

      {isListening && (
        <div
          className={`w-full flex items-center justify-center gap-2 border px-4 py-2.5 rounded-2xl text-xs font-semibold ${
            isVendor
              ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
              : 'bg-blue-50 border-blue-200 text-blue-950'
          }`}
        >
          <Volume2 className={`w-4 h-4 flex-shrink-0 ${isVendor ? 'text-emerald-600' : 'text-blue-600'}`} />
          <span className="truncate">{interimTranscript || 'बोलिए, सुन रहा हूँ...'}</span>
        </div>
      )}

      {/* Always-Ready Quick Command Input Bar */}
      <form onSubmit={handleTypedSubmit} className="w-full flex items-center gap-2">
        <input
          type="text"
          value={typedCommand}
          onChange={(e) => setTypedCommand(e.target.value)}
          disabled={busy}
          placeholder={inputPlaceholder}
          className="flex-1 text-sm font-medium text-slate-900 placeholder:text-slate-400 bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500 transition-all"
        />
        <button
          type="submit"
          disabled={busy || !typedCommand.trim()}
          aria-label="Send command"
          className={`px-4 py-2.5 rounded-xl text-white text-xs font-bold flex items-center gap-1.5 transition-all active:scale-95 disabled:opacity-40 ${
            isVendor ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-blue-600 hover:bg-blue-700'
          }`}
        >
          <Send className="w-4 h-4" />
          <span>Log</span>
        </button>
      </form>

      {errorMsg && (
        <div className="w-full flex items-start gap-2 rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-700 font-medium">
          <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Collapsible Examples Drawer (Clean by default, 1 tap to explore) */}
      {examples && examples.length > 0 && (
        <div className="w-full pt-1">
          <button
            type="button"
            onClick={() => setShowExamples((s) => !s)}
            className="w-full flex items-center justify-between text-xs font-semibold text-slate-500 hover:text-slate-800 py-1 px-1 transition-colors"
          >
            <span className="flex items-center gap-1.5">
              <HelpCircle className="w-3.5 h-3.5 text-slate-400" />
              <span>What can I say? (Tap an example to try)</span>
            </span>
            {showExamples ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>

          {showExamples && (
            <div className="mt-2 flex flex-wrap gap-1.5 animate-fade-in">
              {examples.map((ex, i) => (
                <button
                  key={i}
                  type="button"
                  disabled={busy}
                  onClick={() => onTranscriptComplete(ex.text, ex.hint ?? intentHint)}
                  className={`text-xs font-semibold px-3 py-1.5 rounded-xl border transition-all active:scale-95 ${
                    isVendor
                      ? 'bg-slate-50 hover:bg-emerald-50 border-slate-200 hover:border-emerald-300 text-slate-700 hover:text-emerald-800'
                      : 'bg-slate-50 hover:bg-blue-50 border-slate-200 hover:border-blue-300 text-slate-700 hover:text-blue-800'
                  }`}
                >
                  {ex.label}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

'use client';

import React, { useState, useEffect, useRef } from 'react';
import {
  Mic,
  MicOff,
  Volume2,
  Sparkles,
  AlertCircle,
  PlusCircle,
  HelpCircle,
  Layers,
  Building2,
  Keyboard,
  Send
} from 'lucide-react';
import { SpeechRecorder, isSpeechRecognitionSupported } from '@/lib/speech';
import { playMicStartBeep } from '@/lib/chime';
import AudioWaveform from '@/components/AudioWaveform';

interface MicButtonProps {
  onTranscriptComplete: (transcript: string) => void;
  isProcessing?: boolean;
  variant?: 'household' | 'vendor';
}

export default function MicButton({ onTranscriptComplete, isProcessing, variant = 'household' }: MicButtonProps) {
  const [isListening, setIsListening] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState('');
  const [lang, setLang] = useState<'hi-IN' | 'gu-IN' | 'mr-IN' | 'en-IN'>('hi-IN');
  const [supported, setSupported] = useState(true);
  const [mediaRecorderSupported, setMediaRecorderSupported] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [intentHint, setIntentHint] = useState<string>(variant === 'vendor' ? 'delivery' : 'log');

  // Inline typed-command fallback (works on 100% of browsers & quiet rooms)
  const [showTypeBar, setShowTypeBar] = useState(false);
  const [typedCommand, setTypedCommand] = useState('');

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

  useEffect(() => {
    setIntentHint(variant === 'vendor' ? 'delivery' : 'log');
  }, [variant]);

  const stopMediaTracks = () => {
    mediaStreamRef.current?.getTracks().forEach((t) => t.stop());
    mediaStreamRef.current = null;
  };

  // iOS Safari / Firefox audio recording fallback -> POST /api/transcribe (Groq Whisper)
  const toggleMediaRecorderFallback = async () => {
    if (isListening && mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      setIsListening(false);
      return;
    }

    if (!mediaRecorderSupported) {
      setShowTypeBar(true);
      setErrorMsg('Browser microphone capture unavailable. Type your Hindi/Hinglish command below.');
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
          setErrorMsg('Audio too short. Tap mic and speak clearly, or type your command below.');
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
            onTranscriptComplete(data.transcript.trim());
          } else if (data?.available === false) {
            setShowTypeBar(true);
            setErrorMsg(
              'iOS/Firefox voice fallback requires GROQ_API_KEY on server. Use Chrome/Edge or type your command below.'
            );
          } else {
            setShowTypeBar(true);
            setErrorMsg(data?.error || 'Could not transcribe audio. Try typing your command below.');
          }
        } catch {
          setShowTypeBar(true);
          setErrorMsg('Network error during audio transcription. Type your command below to queue offline.');
        } finally {
          setIsTranscribing(false);
        }
      };

      mediaRecorderRef.current = mr;
      playMicStartBeep();
      setIsListening(true);
      setInterimTranscript('Recording audio (Whisper fallback)... tap Stop when done');
      mr.start();
    } catch {
      stopMediaTracks();
      setShowTypeBar(true);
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
        onTranscriptComplete(interimTranscript);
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
            onTranscriptComplete(transcript);
            setInterimTranscript('');
          }
        },
        (err) => {
          setIsListening(false);
          setErrorMsg(err);
        }
      );
    }
  };

  const handleTypedSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const text = typedCommand.trim();
    if (!text || isProcessing) return;
    setErrorMsg(null);
    onTranscriptComplete(text);
    setTypedCommand('');
  };

  const isVendor = variant === 'vendor';
  const busy = Boolean(isProcessing || isTranscribing);

  return (
    <div className="flex flex-col items-center justify-center w-full px-4 my-5">
      {/* Top Intent Guidance Tabs */}
      <div className="flex items-center gap-1 bg-slate-200/70 p-1 rounded-2xl text-[11px] font-semibold mb-4 backdrop-blur-md">
        {isVendor ? (
          <>
            <button
              onClick={() => setIntentHint('delivery')}
              className={`flex items-center gap-1 px-3 py-1.5 rounded-xl transition-all ${
                intentHint === 'delivery'
                  ? 'bg-white text-emerald-800 shadow-sm font-bold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Layers className="w-3 h-3 text-emerald-600" />
              <span>Route Delivery</span>
            </button>

            <button
              onClick={() => setIntentHint('add_flat')}
              className={`flex items-center gap-1 px-3 py-1.5 rounded-xl transition-all ${
                intentHint === 'add_flat'
                  ? 'bg-white text-emerald-800 shadow-sm font-bold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Building2 className="w-3 h-3 text-teal-600" />
              <span>Add Flat</span>
            </button>

            <button
              onClick={() => setIntentHint('ask')}
              className={`flex items-center gap-1 px-3 py-1.5 rounded-xl transition-all ${
                intentHint === 'ask'
                  ? 'bg-white text-purple-700 shadow-sm font-bold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <HelpCircle className="w-3 h-3 text-purple-600" />
              <span>Poocho</span>
            </button>
          </>
        ) : (
          <>
            <button
              onClick={() => setIntentHint('log')}
              className={`flex items-center gap-1 px-3 py-1.5 rounded-xl transition-all ${
                intentHint === 'log'
                  ? 'bg-white text-blue-700 shadow-sm font-bold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Layers className="w-3 h-3 text-blue-600" />
              <span>Doorstep Log</span>
            </button>

            <button
              onClick={() => setIntentHint('vendor')}
              className={`flex items-center gap-1 px-3 py-1.5 rounded-xl transition-all ${
                intentHint === 'vendor'
                  ? 'bg-white text-emerald-700 shadow-sm font-bold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <PlusCircle className="w-3 h-3 text-emerald-600" />
              <span>Add Vendor</span>
            </button>

            <button
              onClick={() => setIntentHint('ask')}
              className={`flex items-center gap-1 px-3 py-1.5 rounded-xl transition-all ${
                intentHint === 'ask'
                  ? 'bg-white text-purple-700 shadow-sm font-bold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <HelpCircle className="w-3 h-3 text-purple-600" />
              <span>Poocho</span>
            </button>
          </>
        )}
      </div>

      {/* Main Interactive Mic Button with Ripple & Wave Animations */}
      <div className="relative flex items-center justify-center">
        {isListening && (
          <>
            <span className={`absolute w-36 h-36 rounded-full opacity-25 animate-ping ${
              isVendor ? 'bg-emerald-500' : 'bg-blue-500'
            }`} />
            <span className={`absolute w-48 h-48 rounded-full opacity-15 animate-pulse ${
              isVendor ? 'bg-teal-400' : 'bg-indigo-400'
            }`} />
            <div className="absolute -top-3 z-20 bg-red-600 text-white font-bold text-[10px] px-2.5 py-0.5 rounded-full uppercase tracking-wider animate-bounce shadow-md">
              Recording Live
            </div>
          </>
        )}

        <button
          onClick={toggleListening}
          disabled={busy}
          aria-label={isListening ? 'Stop listening' : 'Start speaking'}
          className={`relative z-10 w-28 h-28 rounded-full flex flex-col items-center justify-center text-white transition-all transform active:scale-95 shadow-xl ${
            isListening
              ? 'bg-gradient-to-tr from-red-600 to-rose-500 shadow-red-500/50 ring-4 ring-red-200'
              : busy
              ? 'bg-gradient-to-tr from-amber-500 to-orange-500 shadow-amber-500/40 animate-pulse'
              : isVendor
              ? 'bg-gradient-to-tr from-emerald-600 via-teal-600 to-emerald-700 hover:opacity-95 shadow-emerald-500/35 ring-4 ring-emerald-100'
              : 'bg-gradient-to-tr from-blue-600 via-indigo-600 to-purple-600 hover:opacity-95 shadow-indigo-500/35 ring-4 ring-indigo-100'
          }`}
        >
          {busy ? (
            <div className="flex flex-col items-center">
              <Sparkles className="w-8 h-8 animate-spin mb-1" />
              <span className="text-[11px] font-bold tracking-wide">
                {isTranscribing ? 'Transcribing...' : 'AI Processing...'}
              </span>
            </div>
          ) : isListening ? (
            <div className="flex flex-col items-center">
              <MicOff className="w-8 h-8 mb-1" />
              <span className="text-[11px] font-bold tracking-wide">रोकें (Stop)</span>
            </div>
          ) : (
            <div className="flex flex-col items-center">
              <Mic className="w-9 h-9 mb-1" />
              <span className="text-[11px] font-bold tracking-wide">बोलिए (Speak)</span>
            </div>
          )}
        </button>
      </div>

      {/* Wispr-Style Real-Time Reactive Audio Waveform Visualizer */}
      <AudioWaveform isListening={isListening} variant={variant} />

      {/* Language Switcher + Inline Type Command Toggle */}
      <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
        <button
          onClick={() => {
            setLang((prev) => {
              if (prev === 'hi-IN') return 'gu-IN';
              if (prev === 'gu-IN') return 'mr-IN';
              if (prev === 'mr-IN') return 'en-IN';
              return 'hi-IN';
            });
          }}
          className="text-[11px] font-medium text-slate-500 hover:text-slate-800 bg-white border border-slate-200 px-2.5 py-1 rounded-full shadow-2xs flex items-center gap-1.5 transition-all active:scale-95"
        >
          <span>🌐 Voice Lang:</span>
          <span className={`font-bold ${isVendor ? 'text-emerald-700' : 'text-blue-600'}`}>
            {lang === 'hi-IN' ? 'हिन्दी / Hinglish' : lang === 'gu-IN' ? 'ગુજરાતી (Gujarati)' : lang === 'mr-IN' ? 'मराठी (Marathi)' : 'English'}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setShowTypeBar((s) => !s)}
          className={`text-[11px] font-bold px-2.5 py-1 rounded-full border shadow-2xs flex items-center gap-1 transition-all active:scale-95 ${
            showTypeBar
              ? isVendor
                ? 'bg-emerald-600 text-white border-emerald-600'
                : 'bg-blue-600 text-white border-blue-600'
              : 'bg-white text-slate-600 hover:text-slate-900 border-slate-200'
          }`}
        >
          <Keyboard className="w-3 h-3" />
          <span>Type Command</span>
        </button>
      </div>

      {/* Inline Typed Command Fallback (Works offline & on every browser) */}
      {showTypeBar && (
        <form onSubmit={handleTypedSubmit} className="mt-3 w-full max-w-md flex items-center gap-1.5">
          <input
            type="text"
            value={typedCommand}
            onChange={(e) => setTypedCommand(e.target.value)}
            disabled={busy}
            placeholder={
              isVendor
                ? 'Type: Flat 402 dedh litre, Flat 501 do litre...'
                : 'Type: Aaj doodh dedh litre liya aur 2 water can aaye...'
            }
            className="flex-1 text-xs font-medium text-slate-900 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
          <button
            type="submit"
            disabled={busy || !typedCommand.trim()}
            className={`px-3 py-2 rounded-xl text-white text-xs font-bold flex items-center gap-1 transition-all disabled:opacity-50 ${
              isVendor ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-blue-600 hover:bg-blue-700'
            }`}
          >
            <Send className="w-3.5 h-3.5" />
            <span>Log</span>
          </button>
        </form>
      )}

      {/* Helper Prompt or Live Transcript Stream */}
      <div className="mt-3 min-h-[52px] max-w-md w-full text-center px-4">
        {isListening ? (
          <div className={`inline-flex items-center gap-2 border px-4 py-2.5 rounded-2xl text-xs font-semibold shadow-xs animate-pulse ${
            isVendor
              ? 'bg-gradient-to-r from-emerald-50 to-teal-50 border-emerald-200 text-emerald-950'
              : 'bg-gradient-to-r from-blue-50 to-indigo-50 border-blue-200 text-blue-950'
          }`}>
            <Volume2 className={`w-4 h-4 animate-bounce flex-shrink-0 ${isVendor ? 'text-emerald-600' : 'text-blue-600'}`} />
            <span className="truncate">{interimTranscript || 'बोलिए, RozHisaab सुन रहा है...'}</span>
          </div>
        ) : busy ? (
          <span className="text-xs text-slate-500 font-medium">
            {isTranscribing
              ? 'Audio transcribe ho raha hai (Whisper)...'
              : 'AI entry analyze karke hisaab me jod raha hai...'}
          </span>
        ) : isVendor && intentHint === 'add_flat' ? (
          <p className="text-xs text-emerald-900 bg-emerald-50 border border-emerald-200/80 rounded-xl py-1.5 px-3">
            बोलें: <span className="font-semibold">&quot;Add 405 flat number Nandaniya ji&quot;</span>
          </p>
        ) : isVendor && intentHint === 'ask' ? (
          <p className="text-xs text-purple-900 bg-purple-50 border border-purple-200/80 rounded-xl py-1.5 px-3">
            बोलें: <span className="font-semibold">&quot;Flat 402 ka kitna pending balance hai?&quot;</span>
          </p>
        ) : isVendor ? (
          <p className="text-xs text-emerald-950 bg-emerald-50/80 border border-emerald-200 rounded-xl py-1.5 px-3">
            बोलें: <span className="font-semibold">&quot;Gupta ji ko 2 L doodh extra diya&quot;</span> या <span className="font-semibold">&quot;Flat 402 dedh litre, 501 do litre&quot;</span>
          </p>
        ) : intentHint === 'vendor' ? (
          <p className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200/80 rounded-xl py-1.5 px-3">
            बोलें: <span className="font-semibold">&quot;Naya vendor add karo: Ramu Car Wash, rate 500 rupaye mahina, phone 9876543210&quot;</span>
          </p>
        ) : intentHint === 'ask' ? (
          <p className="text-xs text-purple-800 bg-purple-50 border border-purple-200/80 rounded-xl py-1.5 px-3">
            बोलें: <span className="font-semibold">&quot;Is mahine paani ka total kitna hisaab hua?&quot;</span>
          </p>
        ) : (
          <p className="text-xs text-slate-500">
            बोलें: <span className="text-slate-800 font-semibold">&quot;Aaj doodh dedh litre liya, 2 water can aaye aur didi chhutti pe hain&quot;</span>
          </p>
        )}

        {errorMsg && (
          <div className="mt-2 flex items-center justify-center gap-1.5 text-xs text-red-600 font-semibold">
            <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {!supported && (
          <p className="mt-2 text-[11px] text-amber-700 font-medium">
            {mediaRecorderSupported
              ? '🎙️ Safari/Firefox mode: Audio records via Whisper fallback, or tap "Type Command" above.'
              : '⌨️ Speech API unavailable in this browser — tap "Type Command" above to log by text.'}
          </p>
        )}
      </div>
    </div>
  );
}

'use client';

import React, { useEffect, useState } from 'react';
import { RotateCcw, CheckCircle2, X } from 'lucide-react';

interface UndoToastProps {
  message: string;
  entryId?: string | null;
  onUndo?: (id: string) => void;
  onDismiss?: () => void;
  durationSeconds?: number;
}

export default function UndoToast({
  message,
  entryId,
  onUndo,
  onDismiss,
  durationSeconds = 6
}: UndoToastProps) {
  const [timeLeft, setTimeLeft] = useState(durationSeconds);

  useEffect(() => {
    setTimeLeft(durationSeconds);
  }, [message, entryId, durationSeconds]);

  useEffect(() => {
    if (timeLeft <= 0) {
      onDismiss?.();
      return;
    }
    const timer = setTimeout(() => {
      setTimeLeft((prev) => prev - 1);
    }, 1000);
    return () => clearTimeout(timer);
  }, [timeLeft, onDismiss]);

  if (timeLeft <= 0) return null;

  return (
    <div className="fixed bottom-20 md:bottom-6 left-1/2 -translate-x-1/2 z-50 w-[calc(100%-2rem)] max-w-md bg-slate-900 text-white px-4 py-3 rounded-2xl shadow-2xl flex items-center justify-between gap-3 border border-slate-700/80 animate-slide-up">
      <div className="flex items-center gap-2.5 min-w-0">
        <CheckCircle2 className="w-5 h-5 text-emerald-400 flex-shrink-0" />
        <p className="text-xs font-semibold leading-snug line-clamp-2">{message}</p>
      </div>

      <div className="flex items-center gap-1.5 flex-shrink-0">
        {entryId && onUndo && (
          <button
            onClick={() => onUndo(entryId)}
            className="flex items-center gap-1 bg-amber-400/15 hover:bg-amber-400/25 active:scale-95 text-amber-300 px-3 py-1.5 rounded-xl text-xs font-bold border border-amber-400/30 transition-all"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Undo ({timeLeft}s)</span>
          </button>
        )}
        <button
          onClick={() => onDismiss?.()}
          className="p-1 text-slate-400 hover:text-white rounded-lg"
          aria-label="Dismiss"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}

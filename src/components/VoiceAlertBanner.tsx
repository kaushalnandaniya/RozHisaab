'use client';

import React from 'react';
import { AlertTriangle, X, Mic, Edit3 } from 'lucide-react';

export interface VoiceAlert {
  type: 'warning' | 'error';
  title: string;
  reason: string;
  rawTranscript: string;
  suggestion?: string;
}

interface VoiceAlertBannerProps {
  alert: VoiceAlert | null;
  onDismiss: () => void;
  onRetry: () => void;
  onManualOpen?: () => void;
  manualLabel?: string;
}

export default function VoiceAlertBanner({
  alert,
  onDismiss,
  onRetry,
  onManualOpen,
  manualLabel = 'Add Manually',
}: VoiceAlertBannerProps) {
  if (!alert) return null;

  return (
    <div className="bg-amber-50 border border-amber-300 rounded-2xl p-4 shadow-xs mb-5 animate-fade-in">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-amber-500 text-white flex items-center justify-center flex-shrink-0 mt-0.5">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div className="space-y-1.5">
            <h3 className="text-sm font-extrabold text-amber-950">
              {alert.title || 'Could not update ledger'}
            </h3>
            <p className="text-xs text-amber-900 font-medium">{alert.reason}</p>

            {alert.rawTranscript && (
              <p className="text-xs text-slate-700 bg-white border border-amber-200 rounded-xl px-3 py-1.5 inline-block">
                Heard: <span className="font-semibold italic">&ldquo;{alert.rawTranscript}&rdquo;</span>
              </p>
            )}

            {alert.suggestion && (
              <p className="text-xs text-amber-800">{alert.suggestion}</p>
            )}

            <div className="flex flex-wrap items-center gap-2 pt-1.5">
              <button
                onClick={onRetry}
                className="bg-amber-600 hover:bg-amber-700 active:scale-95 text-white text-xs font-bold px-3.5 py-2 rounded-xl flex items-center gap-1.5 transition-all"
              >
                <Mic className="w-3.5 h-3.5" />
                <span>Try Again</span>
              </button>

              {onManualOpen && (
                <button
                  onClick={onManualOpen}
                  className="bg-white hover:bg-amber-100/60 border border-amber-300 text-amber-950 text-xs font-bold px-3.5 py-2 rounded-xl flex items-center gap-1.5 transition-all"
                >
                  <Edit3 className="w-3.5 h-3.5 text-amber-700" />
                  <span>{manualLabel}</span>
                </button>
              )}
            </div>
          </div>
        </div>

        <button
          onClick={onDismiss}
          className="text-amber-700 hover:text-amber-950 p-1.5 rounded-xl hover:bg-amber-200/50 transition-colors"
          aria-label="Dismiss alert"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}

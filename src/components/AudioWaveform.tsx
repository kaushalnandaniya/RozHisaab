'use client';

import React, { useEffect, useRef } from 'react';

interface AudioWaveformProps {
  isListening: boolean;
  variant?: 'household' | 'vendor';
  barCount?: number;
}

/**
 * Lightweight live voice indicator waveform.
 * Deliberately avoids opening a second competing `getUserMedia` mic stream while
 * Web Speech API is active (which causes mic contention & permission glitches on Windows/Android).
 */
export default function AudioWaveform({
  isListening,
  variant = 'household',
  barCount = 22,
}: AudioWaveformProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !isListening) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let phase = 0;
    const isVendor = variant === 'vendor';
    const primaryColor = isVendor ? '#059669' : '#2563eb';
    const secondaryColor = isVendor ? '#10b981' : '#6366f1';
    const highlightColor = isVendor ? '#34d399' : '#93c5fd';

    const renderFrame = () => {
      phase += 0.1;
      const { width, height } = canvas;
      const centerY = height / 2;
      ctx.clearRect(0, 0, width, height);

      const barWidth = Math.floor(width / (barCount * 1.65));
      const totalWidth = barCount * barWidth + (barCount - 1) * 3;
      const startX = (width - totalWidth) / 2;

      for (let i = 0; i < barCount; i++) {
        const wave = (Math.sin(phase + i * 0.42) * 0.5 + Math.cos(phase * 0.75 + i * 0.23) * 0.5 + 1) * 0.48;
        const centerDist = Math.abs(i - barCount / 2) / (barCount / 2);
        const envelope = 1 - Math.pow(centerDist, 1.7);
        const dynamicHeight = Math.max(4, wave * (height * 0.85) * envelope + 3);

        const x = startX + i * (barWidth + 3);
        const y = centerY - dynamicHeight / 2;

        const gradient = ctx.createLinearGradient(0, y, 0, y + dynamicHeight);
        gradient.addColorStop(0, highlightColor);
        gradient.addColorStop(0.5, secondaryColor);
        gradient.addColorStop(1, primaryColor);

        ctx.fillStyle = gradient;
        ctx.beginPath();
        const radius = barWidth / 2;
        if (dynamicHeight >= barWidth) {
          ctx.roundRect(x, y, barWidth, dynamicHeight, radius);
        } else {
          ctx.rect(x, y, barWidth, dynamicHeight);
        }
        ctx.fill();
      }

      rafId = requestAnimationFrame(renderFrame);
    };

    rafId = requestAnimationFrame(renderFrame);
    return () => cancelAnimationFrame(rafId);
  }, [isListening, barCount, variant]);

  if (!isListening) return null;

  return (
    <div className="flex flex-col items-center justify-center my-1 w-full animate-fade-in">
      <div className="px-3.5 py-1.5 rounded-2xl bg-slate-900 shadow-md border border-slate-800 flex items-center gap-2.5">
        <span className="flex h-2 w-2 relative">
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-400 opacity-75" />
          <span className="relative inline-flex rounded-full h-2 w-2 bg-rose-500" />
        </span>
        <canvas
          ref={canvasRef}
          width={200}
          height={32}
          className="rounded-lg"
          aria-label="Live listening indicator"
        />
        <span className="text-[11px] font-bold text-slate-200 pr-1">Live</span>
      </div>
    </div>
  );
}

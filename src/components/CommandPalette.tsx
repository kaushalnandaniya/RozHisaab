'use client';

import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import {
  Search,
  Mic,
  BookOpen,
  Receipt,
  Settings,
  Users,
  Store,
  Home,
  ArrowRight,
  Sparkles,
  Loader2,
  CheckCircle2,
  AlertCircle,
  X,
  LogOut,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { todayISO } from '@/lib/dates';
import { playSuccessChime, playWarningChime } from '@/lib/chime';
import { isAudioMuted, setAudioMuted } from '@/lib/audio-prefs';

interface CommandPaletteProps {
  persona: 'household' | 'vendor';
  activeMemberName?: string;
  activeRouteId?: string;
  onSwitchPersona: () => Promise<void> | void;
  onLogout: () => Promise<void> | void;
}

interface PaletteAction {
  id: string;
  label: string;
  subtitle: string;
  keywords: string;
  icon: React.ComponentType<{ className?: string }>;
  run: () => void | Promise<void>;
}

export default function CommandPalette({
  persona,
  activeMemberName,
  activeRouteId,
  onSwitchPersona,
  onLogout,
}: CommandPaletteProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [runningVoice, setRunningVoice] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [muted, setMuted] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setMuted(isAudioMuted());
  }, [open]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen((prev) => !prev);
      } else if (e.key === 'Escape' && open) {
        e.preventDefault();
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  useEffect(() => {
    if (open) {
      setFeedback(null);
      setQuery('');
      setSelectedIdx(0);
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  const actions = useMemo<PaletteAction[]>(() => {
    const common: PaletteAction[] = [
      {
        id: 'switch-persona',
        label: persona === 'household' ? 'Switch to Vyapari (Vendor) Mode' : 'Switch to Ghar (Household) Mode',
        subtitle: persona === 'household' ? 'Open delivery route console' : 'Open family doorstep ledger',
        keywords: 'switch mode ghar vyapari vendor household',
        icon: persona === 'household' ? Store : Home,
        run: async () => {
          setOpen(false);
          await onSwitchPersona();
        },
      },
      {
        id: 'toggle-mute',
        label: muted ? 'Unmute Sound & Voice Replies' : 'Mute Sound & Voice Replies',
        subtitle: muted ? 'Turn confirmation chimes & TTS back on' : 'Silence chimes and speech replies',
        keywords: 'mute unmute audio sound voice tts chime quiet',
        icon: muted ? Volume2 : VolumeX,
        run: () => {
          const next = !muted;
          setAudioMuted(next);
          setMuted(next);
          setOpen(false);
        },
      },
      {
        id: 'sign-out',
        label: 'Sign Out / Exit Demo',
        subtitle: 'Return to the Login & Demo Launchpad',
        keywords: 'logout sign out exit demo login account',
        icon: LogOut,
        run: async () => {
          setOpen(false);
          await onLogout();
        },
      },
    ];

    if (persona === 'household') {
      return [
        {
          id: 'hh-today',
          label: 'Household Today & Voice Log',
          subtitle: 'Log daily deliveries, water cans & leaves',
          keywords: 'today home voice mic log milk water',
          icon: Mic,
          run: () => {
            setOpen(false);
            router.push('/household');
          },
        },
        {
          id: 'hh-ledger',
          label: 'Monthly Ledger, Budget & CSV Export',
          subtitle: 'View spend breakdown, budget meter & edit logs',
          keywords: 'ledger monthly budget analytics csv export history',
          icon: BookOpen,
          run: () => {
            setOpen(false);
            router.push('/household/ledger');
          },
        },
        {
          id: 'hh-settle',
          label: 'Settle Bills & UPI QR Receipts',
          subtitle: 'Generate WhatsApp summaries & pay vendors',
          keywords: 'settle bill pay upi qr whatsapp receipt',
          icon: Receipt,
          run: () => {
            setOpen(false);
            router.push('/household/settle');
          },
        },
        {
          id: 'hh-settings',
          label: 'Household Settings & Sync Code',
          subtitle: 'Manage family members, vendor rates & join code',
          keywords: 'settings rates members sync code join ai status',
          icon: Settings,
          run: () => {
            setOpen(false);
            router.push('/household/settings');
          },
        },
        ...common,
      ];
    }

    return [
      {
        id: 'v-route',
        label: 'Daily Delivery Route Run',
        subtitle: 'Voice log flats, 1-tap bulk deliver & quick collect',
        keywords: 'route today voice deliver flats milk dairy',
        icon: Mic,
        run: () => {
          setOpen(false);
          router.push('/vendor');
        },
      },
      {
        id: 'v-customers',
        label: 'Customer Roster & RWA CSV',
        subtitle: 'Manage flats, household links & export society CSV',
        keywords: 'customers flats roster csv rwa link',
        icon: Users,
        run: () => {
          setOpen(false);
          router.push('/vendor/customers');
        },
      },
      {
        id: 'v-invoices',
        label: 'Bills, Vasooli Progress & UPI QR',
        subtitle: 'Send WhatsApp reminders & record partial/full payments',
        keywords: 'bills invoices vasooli payment upi qr whatsapp reminders',
        icon: Receipt,
        run: () => {
          setOpen(false);
          router.push('/vendor/invoices');
        },
      },
      {
        id: 'v-settings',
        label: 'Business Profile & Delivery Routes',
        subtitle: 'Edit trade category, rate, UPI phone & society routes',
        keywords: 'settings business profile rate upi route',
        icon: Settings,
        run: () => {
          setOpen(false);
          router.push('/vendor/settings');
        },
      },
      ...common,
    ];
  }, [persona, muted, onSwitchPersona, onLogout, router]);

  const trimmed = query.trim();

  const filteredActions = useMemo(() => {
    if (!trimmed) return actions;
    const q = trimmed.toLowerCase();
    return actions.filter(
      (a) =>
        a.label.toLowerCase().includes(q) ||
        a.subtitle.toLowerCase().includes(q) ||
        a.keywords.includes(q)
    );
  }, [actions, trimmed]);

  const showDirectVoiceCommand = trimmed.length >= 3;
  const totalSelectable = filteredActions.length + (showDirectVoiceCommand ? 1 : 0);

  useEffect(() => {
    setSelectedIdx(0);
  }, [trimmed]);

  const runDirectCommand = async () => {
    if (!trimmed || runningVoice) return;
    setRunningVoice(true);
    setFeedback(null);

    try {
      const endpoint = persona === 'vendor' ? '/api/vendor/voice' : '/api/household/voice';
      const payload =
        persona === 'vendor'
          ? { transcript: trimmed, date: todayISO(), routeId: activeRouteId || undefined }
          : { transcript: trimmed, date: todayISO(), loggedBy: activeMemberName || undefined };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();

      if (!res.ok || data.error) {
        playWarningChime();
        setFeedback({ ok: false, text: data.error || 'Could not understand that command.' });
        return;
      }

      playSuccessChime();
      const summary =
        data.queryAnswer?.summary ||
        data.reply ||
        (data.savedEntries?.length
          ? `Logged ${data.savedEntries.length} household item(s) for today!`
          : data.savedDeliveries?.length
          ? `Logged ${data.savedDeliveries.length} flat delivery(s) for today!`
          : data.undo
          ? 'Last voice action undone.'
          : 'Command executed successfully!');

      setFeedback({ ok: true, text: summary });
      setQuery('');
      window.dispatchEvent(new CustomEvent('rozhisaab:data-updated'));
      router.refresh();
    } catch {
      playWarningChime();
      setFeedback({ ok: false, text: 'Network error while running command.' });
    } finally {
      setRunningVoice(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (totalSelectable > 0) setSelectedIdx((i) => (i + 1) % totalSelectable);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (totalSelectable > 0) setSelectedIdx((i) => (i - 1 + totalSelectable) % totalSelectable);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (showDirectVoiceCommand && selectedIdx === 0) {
        runDirectCommand();
      } else {
        const idx = showDirectVoiceCommand ? selectedIdx - 1 : selectedIdx;
        const chosen = filteredActions[idx];
        if (chosen) chosen.run();
      }
    }
  };

  return (
    <>
      {/* Trigger Pill for Navbar */}
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 text-xs font-semibold text-slate-500 hover:text-slate-800 transition-colors"
        title="Quick Command & Navigation (Ctrl+K)"
        aria-label="Open Quick Command Palette"
      >
        <Search className="w-3.5 h-3.5" />
        <span className="hidden lg:inline">Quick log or jump...</span>
        <kbd className="hidden lg:inline-flex items-center px-1.5 py-0.5 rounded bg-white border border-slate-200 text-[10px] font-mono font-bold text-slate-500">
          Ctrl K
        </kbd>
      </button>

      {/* Command Palette Modal */}
      {open && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-start justify-center pt-[10vh] px-4 animate-fade-in"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setOpen(false);
          }}
        >
          <div
            className="w-full max-w-xl bg-white border border-slate-200 rounded-3xl shadow-2xl overflow-hidden"
            onKeyDown={handleKeyDown}
          >
            {/* Search / Command Input */}
            <div className="flex items-center gap-3 px-4 py-3.5 border-b border-slate-100">
              <Search className="w-4 h-4 text-slate-400 flex-shrink-0" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={
                  persona === 'vendor'
                    ? 'Type a delivery ("Flat 402 1.5L") or jump to a page...'
                    : 'Type a doorstep log ("2L doodh") or jump to a page...'
                }
                className="flex-1 text-sm font-semibold text-slate-900 placeholder:text-slate-400 bg-transparent focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                aria-label="Close palette"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Inline Execution Result Banner */}
            {feedback && (
              <div
                className={`px-4 py-2.5 text-xs font-semibold flex items-center gap-2 border-b ${
                  feedback.ok
                    ? 'bg-emerald-50 border-emerald-100 text-emerald-900'
                    : 'bg-rose-50 border-rose-100 text-rose-800'
                }`}
              >
                {feedback.ok ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 text-rose-600 flex-shrink-0" />
                )}
                <span className="flex-1">{feedback.text}</span>
              </div>
            )}

            {/* Command Results List */}
            <div className="max-h-80 overflow-y-auto p-2 space-y-1">
              {showDirectVoiceCommand && (
                <button
                  type="button"
                  disabled={runningVoice}
                  onClick={runDirectCommand}
                  className={`w-full px-3.5 py-3 rounded-2xl flex items-center justify-between gap-3 text-left transition-colors ${
                    selectedIdx === 0
                      ? persona === 'vendor'
                        ? 'bg-emerald-600 text-white'
                        : 'bg-blue-600 text-white'
                      : 'bg-slate-50 hover:bg-slate-100 text-slate-900'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className={`w-8 h-8 rounded-xl flex items-center justify-center flex-shrink-0 ${
                        selectedIdx === 0 ? 'bg-white/20 text-white' : 'bg-blue-100 text-blue-700'
                      }`}
                    >
                      {runningVoice ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-extrabold truncate">
                        {runningVoice ? 'Running command...' : `Run Now: "${trimmed}"`}
                      </p>
                      <p className={`text-[11px] truncate ${selectedIdx === 0 ? 'text-white/80' : 'text-slate-500'}`}>
                        Executes instantly in {persona === 'vendor' ? 'Vyapari Route' : 'Ghar Ledger'} via offline Indic NLP
                      </p>
                    </div>
                  </div>
                  <ArrowRight className="w-4 h-4 flex-shrink-0 opacity-80" />
                </button>
              )}

              {filteredActions.map((action, i) => {
                const Icon = action.icon;
                const itemIdx = showDirectVoiceCommand ? i + 1 : i;
                const active = selectedIdx === itemIdx;
                return (
                  <button
                    key={action.id}
                    type="button"
                    onMouseEnter={() => setSelectedIdx(itemIdx)}
                    onClick={() => action.run()}
                    className={`w-full px-3.5 py-2.5 rounded-2xl flex items-center justify-between gap-3 text-left transition-colors ${
                      active ? 'bg-slate-100 text-slate-900' : 'hover:bg-slate-50 text-slate-700'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-8 h-8 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center flex-shrink-0">
                        <Icon className="w-4 h-4" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-900 truncate">{action.label}</p>
                        <p className="text-[11px] text-slate-500 truncate">{action.subtitle}</p>
                      </div>
                    </div>
                    <ArrowRight className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
                  </button>
                );
              })}
            </div>

            {/* Footer Hints */}
            <div className="px-4 py-2 bg-slate-50 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-400 font-medium">
              <span>Use ↑ ↓ to pick • Enter to run</span>
              <span>Esc to close</span>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

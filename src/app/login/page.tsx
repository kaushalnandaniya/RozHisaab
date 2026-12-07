'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Lock,
  User,
  Mail,
  ArrowRight,
  Home,
  Store,
  ShieldCheck,
  LogOut,
  Sparkles,
  Eye,
  EyeOff,
  Mic,
  CheckCircle2,
  QrCode,
  Zap,
  Loader2,
} from 'lucide-react';
import { playSuccessChime, playWarningChime } from '@/lib/chime';

interface AccountInfo {
  id: string;
  identifier: string;
  displayName: string;
}

function getSafeNextPath(raw: string | null): string | null {
  if (!raw) return null;
  if (!raw.startsWith('/') || raw.startsWith('//') || raw.startsWith('/login')) return null;
  return raw;
}

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [startingPersona, setStartingPersona] = useState<'household' | 'vendor'>('household');
  const [identifier, setIdentifier] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [demoBusy, setDemoBusy] = useState<'household' | 'vendor' | null>(null);
  const [nextPath, setNextPath] = useState<string | null>(null);

  const [currentAccount, setCurrentAccount] = useState<AccountInfo | null>(null);
  const [isDemoActive, setIsDemoActive] = useState(false);
  const [currentPersona, setCurrentPersona] = useState<'household' | 'vendor'>('household');

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('mode') === 'register') setMode('register');
      const safeNext = getSafeNextPath(params.get('next'));
      if (safeNext) {
        setNextPath(safeNext);
        if (safeNext.startsWith('/vendor')) setStartingPersona('vendor');
      }
    }

    fetch('/api/auth/me', { cache: 'no-store' })
      .then((r) => r.json())
      .then((data) => {
        if (data?.authenticated && data.account) {
          setCurrentAccount(data.account);
          setCurrentPersona(data.activePersona === 'vendor' ? 'vendor' : 'household');
        } else if (data?.demoMode) {
          setIsDemoActive(true);
          setCurrentPersona(data.activePersona === 'vendor' ? 'vendor' : 'household');
        }
      })
      .catch(() => {});
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const endpoint = mode === 'register' ? '/api/auth/register' : '/api/auth/login';
      const payload =
        mode === 'register'
          ? { identifier, displayName, password, startingPersona }
          : { identifier, password };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();

      if (!res.ok) {
        playWarningChime();
        setError(data.error || 'Authentication failed.');
        return;
      }

      playSuccessChime();
      const loginPersona = data.activePersona === 'vendor' ? 'vendor' : 'household';
      const personaHome = loginPersona === 'vendor' ? '/vendor' : '/household';
      const target =
        mode === 'login' && nextPath && nextPath.startsWith(personaHome) ? nextPath : personaHome;
      router.push(target);
      router.refresh();
    } catch {
      setError('Network error. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLaunchDemo = async (persona: 'household' | 'vendor') => {
    if (demoBusy || submitting) return;
    setError(null);
    setDemoBusy(persona);

    try {
      const res = await fetch('/api/auth/demo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ persona }),
      });
      const data = await res.json();
      if (!res.ok) {
        playWarningChime();
        setError(data.error || 'Could not launch demo workspace.');
        return;
      }

      playSuccessChime();
      const target =
        nextPath &&
        ((persona === 'vendor' && nextPath.startsWith('/vendor')) ||
          (persona === 'household' && nextPath.startsWith('/household')))
          ? nextPath
          : data.redirectTo || (persona === 'vendor' ? '/vendor' : '/household');

      router.push(target);
      router.refresh();
    } catch {
      setError('Network error while starting demo mode.');
    } finally {
      setDemoBusy(null);
    }
  };

  const handleSignOut = async () => {
    await fetch('/api/auth/logout', { method: 'POST' });
    setCurrentAccount(null);
    setIsDemoActive(false);
    router.refresh();
  };

  return (
    <div className="min-h-screen bg-[radial-gradient(ellipse_at_top_left,_#eff6ff_0%,_#f6f8fb_45%,_#ecfdf5_100%)] flex items-center justify-center p-4 sm:p-6 lg:p-10">
      <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
        {/* Left Hero Column (Product Story & Isolated Workspace Roles) */}
        <div className="lg:col-span-6 space-y-5 text-center lg:text-left">
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/95 border border-blue-200/80 shadow-2xs text-xs font-bold text-blue-700">
            <Zap className="w-3.5 h-3.5 text-amber-500" />
            <span>Offline Indic Voice Engine · Hindi · Gujarati · Marathi · English</span>
          </div>

          <div className="space-y-2.5">
            <div className="flex items-center justify-center lg:justify-start gap-3">
              <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-blue-600 via-indigo-600 to-emerald-600 text-white flex items-center justify-center text-2xl shadow-lg shadow-blue-500/25 flex-shrink-0">
                🎙️
              </div>
              <h1 className="text-3xl sm:text-4xl font-black tracking-tight text-slate-900">
                RozHisaab
              </h1>
            </div>
            <p className="text-base sm:text-lg font-extrabold text-slate-800 leading-snug">
              Speak daily milk, 20L water cans, presswala &amp; maid logs in 3 seconds — zero month-end disputes.
            </p>
          </div>

          {/* Live Voice Parse Preview Card */}
          <div className="hidden sm:block surface-card rounded-2xl p-4 text-left space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-[11px] font-extrabold uppercase tracking-wider text-blue-600">
                <Mic className="w-3.5 h-3.5" />
                <span>Speak Naturally — Parsed in &lt;1ms</span>
              </div>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-500">
                Works Offline
              </span>
            </div>
            <p className="text-xs font-semibold text-slate-800 italic">
              &ldquo;Aaj doodh dedh litre liya, 2 water can aaye aur 1 khali jar wapas diya, aur Sunita didi chhutti pe hain.&rdquo;
            </p>
            <div className="flex flex-wrap gap-1.5 pt-0.5">
              <span className="px-2.5 py-1 rounded-lg bg-blue-50 border border-blue-100 text-[11px] font-bold text-blue-800">
                🥛 Milk 1.5L
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-cyan-50 border border-cyan-100 text-[11px] font-bold text-cyan-800">
                💧 Water +2 cans (-1 jar)
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-100 text-[11px] font-bold text-amber-800">
                🧹 Maid Chhutti
              </span>
            </div>
          </div>

          {/* 2 Isolated Workspace Role Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-left">
            <div className="surface-card rounded-2xl p-3.5 space-y-1.5 border-blue-100">
              <div className="flex items-center gap-2">
                <span className="w-7 h-7 rounded-xl bg-blue-600 text-white flex items-center justify-center flex-shrink-0">
                  <Home className="w-3.5 h-3.5" />
                </span>
                <div>
                  <p className="text-xs font-black text-slate-900">Ghar App</p>
                  <p className="text-[10px] font-bold text-blue-600 uppercase tracking-wider">For Families</p>
                </div>
              </div>
              <p className="text-[11px] text-slate-500 leading-relaxed">
                Doorstep entries, empty water jars, budget tracking &amp; UPI settlement.
              </p>
            </div>

            <div className="surface-card rounded-2xl p-3.5 space-y-1.5 border-emerald-100">
              <div className="flex items-center gap-2">
                <span className="w-7 h-7 rounded-xl bg-emerald-600 text-white flex items-center justify-center flex-shrink-0">
                  <Store className="w-3.5 h-3.5" />
                </span>
                <div>
                  <p className="text-xs font-black text-slate-900">Vyapari App</p>
                  <p className="text-[10px] font-bold text-emerald-600 uppercase tracking-wider">For Route Vendors</p>
                </div>
              </div>
              <p className="text-[11px] text-slate-500 leading-relaxed">
                Multi-flat delivery rounds, chhutti calendar &amp; instant WhatsApp bills.
              </p>
            </div>
          </div>

          {/* 3 Compact Feature Badges (Desktop) */}
          <div className="hidden lg:flex items-center gap-4 text-[11px] font-semibold text-slate-500 pt-1">
            <span className="inline-flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
              Optional 2-Sided Sync Code
            </span>
            <span className="inline-flex items-center gap-1">
              <QrCode className="w-3.5 h-3.5 text-blue-600" />
              Verified UPI QR Receipts
            </span>
            <span className="inline-flex items-center gap-1">
              <ShieldCheck className="w-3.5 h-3.5 text-indigo-600" />
              Strict Workspace Isolation
            </span>
          </div>
        </div>

        {/* Right Auth + Demo Card Column */}
        <div className="lg:col-span-6 w-full max-w-md mx-auto space-y-4">
          {/* Already Signed In Card */}
          {currentAccount ? (
            <div className="bg-white border border-slate-200 rounded-3xl p-6 shadow-md space-y-4">
              <div className="flex items-center gap-3 pb-3 border-b border-slate-100">
                <div className="w-11 h-11 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center flex-shrink-0">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-400">Signed in to Private Account</p>
                  <p className="text-base font-black text-slate-900 truncate">{currentAccount.displayName}</p>
                  <p className="text-[11px] font-mono text-slate-500 truncate">{currentAccount.identifier}</p>
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5 flex items-center justify-between gap-3">
                <div>
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider ${
                      currentPersona === 'vendor'
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-blue-100 text-blue-800'
                    }`}
                  >
                    {currentPersona === 'vendor' ? 'Vyapari Account' : 'Household Account'}
                  </span>
                  <p className="text-xs text-slate-600 mt-1">
                    {currentPersona === 'vendor'
                      ? 'Isolated delivery routes, customers, and Vasooli billing.'
                      : 'Isolated family doorstep logs, empty jars, and monthly settlement.'}
                  </p>
                </div>
              </div>

              <Link
                href={currentPersona === 'vendor' ? '/vendor' : '/household'}
                className={`w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl text-xs font-black text-white shadow-sm transition-all ${
                  currentPersona === 'vendor'
                    ? 'bg-emerald-600 hover:bg-emerald-700'
                    : 'bg-blue-600 hover:bg-blue-700'
                }`}
              >
                {currentPersona === 'vendor' ? <Store className="w-4 h-4" /> : <Home className="w-4 h-4" />}
                <span>{currentPersona === 'vendor' ? 'Open Vyapari Console' : 'Open Ghar Ledger'}</span>
                <ArrowRight className="w-4 h-4" />
              </Link>

              <button
                type="button"
                onClick={handleSignOut}
                className="w-full py-2.5 rounded-xl border border-slate-200 hover:bg-rose-50 hover:border-rose-200 hover:text-rose-700 text-slate-600 text-xs font-bold flex items-center justify-center gap-1.5 transition-all"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign Out &amp; Switch Account</span>
              </button>
            </div>
          ) : (
            /* Sign In / Register Card */
            <div className="bg-white border border-slate-200/90 rounded-3xl p-6 shadow-md space-y-5">
              {isDemoActive && (
                <div className="flex items-center justify-between gap-2 bg-amber-50 border border-amber-200 rounded-2xl px-3.5 py-2.5 text-xs">
                  <span className="font-bold text-amber-900">Demo session is currently open</span>
                  <Link
                    href={currentPersona === 'vendor' ? '/vendor' : '/household'}
                    className="font-extrabold text-amber-800 hover:text-amber-950 underline underline-offset-2 flex-shrink-0"
                  >
                    Resume →
                  </Link>
                </div>
              )}

              <div className="grid grid-cols-2 gap-1.5 bg-slate-100 p-1 rounded-2xl border border-slate-200 text-xs font-bold">
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setError(null);
                  }}
                  className={`py-2.5 rounded-xl transition-all ${
                    mode === 'login' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('register');
                    setError(null);
                  }}
                  className={`py-2.5 rounded-xl transition-all ${
                    mode === 'register' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  Create Account
                </button>
              </div>

              {error && (
                <div className="rounded-2xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-semibold text-rose-700">
                  {error}
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-3.5 text-xs">
                {mode === 'register' && (
                  <>
                    <div>
                      <label className="font-bold text-slate-700 block mb-1">Your Name (Apna Naam)</label>
                      <div className="relative">
                        <User className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                        <input
                          type="text"
                          required
                          minLength={2}
                          placeholder="e.g. Kaushal Sharma or Raju Dairy"
                          value={displayName}
                          onChange={(e) => setDisplayName(e.target.value)}
                          className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50 font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white transition-colors"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="font-bold text-slate-700 block mb-1.5">
                        Dedicated Workspace <span className="text-slate-400 font-normal">(Separated Apps)</span>
                      </label>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setStartingPersona('household')}
                          className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl border font-bold transition-all ${
                            startingPersona === 'household'
                              ? 'bg-blue-50 border-blue-500 text-blue-800 ring-2 ring-blue-100'
                              : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                          }`}
                        >
                          <Home className="w-3.5 h-3.5" />
                          <span>Ghar (Family)</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setStartingPersona('vendor')}
                          className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl border font-bold transition-all ${
                            startingPersona === 'vendor'
                              ? 'bg-emerald-50 border-emerald-500 text-emerald-800 ring-2 ring-emerald-100'
                              : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                          }`}
                        >
                          <Store className="w-3.5 h-3.5" />
                          <span>Vyapari (Vendor)</span>
                        </button>
                      </div>
                    </div>
                  </>
                )}

                <div>
                  <label className="font-bold text-slate-700 block mb-1">Email or Mobile Number</label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                    <input
                      type="text"
                      required
                      minLength={4}
                      autoComplete="username"
                      placeholder="you@example.com or 9876543210"
                      value={identifier}
                      onChange={(e) => setIdentifier(e.target.value)}
                      className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50 font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white transition-colors"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="font-bold text-slate-700">Password</label>
                    {mode === 'register' && (
                      <span
                        className={`text-[10px] font-bold ${
                          password.length >= 8
                            ? 'text-emerald-600'
                            : password.length >= 6
                            ? 'text-blue-600'
                            : 'text-slate-400'
                        }`}
                      >
                        {password.length >= 8
                          ? 'Strong'
                          : password.length >= 6
                          ? 'Good'
                          : 'Min 6 chars'}
                      </span>
                    )}
                  </div>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                      placeholder="At least 6 characters"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full pl-9 pr-10 py-2.5 rounded-xl border border-slate-200 bg-slate-50 font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white transition-colors"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      className="absolute right-2.5 top-2 p-1 rounded-lg text-slate-400 hover:text-slate-700 transition-colors"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting || demoBusy !== null}
                  className="w-full py-3 rounded-xl bg-slate-900 hover:bg-slate-800 active:scale-[0.99] disabled:opacity-60 text-white font-black text-xs flex items-center justify-center gap-2 shadow-md transition-all"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Please wait...</span>
                    </>
                  ) : (
                    <>
                      <span>
                        {mode === 'register' ? 'Create Private Workspace' : 'Sign In to My Workspace'}
                      </span>
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </button>
              </form>

              <p className="text-[11px] text-slate-400 text-center">
                Private Household &amp; Vyapari ledgers secured by scrypt + signed HTTP-only cookies.
              </p>
            </div>
          )}

          {/* Explicit Opt-In Live Demo Launchpad (shown when not signed into a private account) */}
          {!currentAccount && (
          <div className="bg-white/95 border border-amber-200/90 rounded-3xl p-4 sm:p-5 shadow-xs space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="space-y-0.5">
                <div className="flex items-center gap-1.5 text-xs font-extrabold text-slate-900">
                  <Sparkles className="w-4 h-4 text-amber-500" />
                  <span>Try Interactive Live Demo</span>
                </div>
                <p className="text-[11px] text-slate-500">
                  No sign-up or API keys required — pre-loaded with sample deliveries &amp; bills.
                </p>
              </div>
              <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-extrabold uppercase tracking-wider flex-shrink-0">
                1-Click
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={demoBusy !== null || submitting}
                onClick={() => handleLaunchDemo('household')}
                className="p-3 rounded-2xl bg-blue-50 hover:bg-blue-100 active:scale-[0.98] disabled:opacity-60 border border-blue-200 text-left transition-all group"
              >
                <div className="flex items-center justify-between">
                  <span className="w-7 h-7 rounded-xl bg-blue-600 text-white flex items-center justify-center">
                    {demoBusy === 'household' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Home className="w-3.5 h-3.5" />
                    )}
                  </span>
                  <ArrowRight className="w-3.5 h-3.5 text-blue-500 group-hover:translate-x-0.5 transition-transform" />
                </div>
                <p className="text-xs font-extrabold text-blue-950 mt-2">Demo Ghar</p>
                <p className="text-[10px] font-medium text-blue-700/80">Sharma Family · SHARMA-402</p>
              </button>

              <button
                type="button"
                disabled={demoBusy !== null || submitting}
                onClick={() => handleLaunchDemo('vendor')}
                className="p-3 rounded-2xl bg-emerald-50 hover:bg-emerald-100 active:scale-[0.98] disabled:opacity-60 border border-emerald-200 text-left transition-all group"
              >
                <div className="flex items-center justify-between">
                  <span className="w-7 h-7 rounded-xl bg-emerald-600 text-white flex items-center justify-center">
                    {demoBusy === 'vendor' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Store className="w-3.5 h-3.5" />
                    )}
                  </span>
                  <ArrowRight className="w-3.5 h-3.5 text-emerald-500 group-hover:translate-x-0.5 transition-transform" />
                </div>
                <p className="text-xs font-extrabold text-emerald-950 mt-2">Demo Vyapari</p>
                <p className="text-[10px] font-medium text-emerald-700/80">Raju Dairy · 4 Flats Seeded</p>
              </button>
            </div>
          </div>
          )}
        </div>
      </div>
    </div>
  );
}

'use client';

import React, { useState, useRef, useEffect } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Mic,
  Users,
  Receipt,
  Settings,
  Store,
  MapPin,
  LogIn,
  LogOut,
  ChevronDown,
  Check,
  Volume2,
  VolumeX,
  Search
} from 'lucide-react';
import { playSuccessChime } from '@/lib/chime';
import { isAudioMuted, setAudioMuted, subscribeAudioPref } from '@/lib/audio-prefs';
import CommandPalette from '@/components/CommandPalette';
import { useVendor } from './VendorContext';

const VENDOR_NAV = [
  { label: 'Route', href: '/vendor', icon: Mic },
  { label: 'Customers', href: '/vendor/customers', icon: Users },
  { label: 'Bills', href: '/vendor/invoices', icon: Receipt },
  { label: 'Settings', href: '/vendor/settings', icon: Settings },
];

export default function VendorNavbar() {
  const pathname = usePathname();
  const { account, business, routes, activeRoute, trade, switchRoute, logout } = useVendor();
  const [menuOpen, setMenuOpen] = useState(false);
  const [muted, setMuted] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setMuted(isAudioMuted());
    return subscribeAudioPref(setMuted);
  }, []);

  const toggleMute = () => {
    const next = !muted;
    setAudioMuted(next);
    setMuted(next);
  };

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  return (
    <>
      {/* Desktop Top Header — Clean Light-Surface Emerald Theme */}
      <header className="hidden md:block sticky top-0 z-40 bg-white/90 backdrop-blur-xl border-b border-slate-200/80 shadow-[0_1px_2px_rgba(15,23,42,0.03)] print:hidden">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between gap-4">
          {/* Left: Business Identity */}
          <Link href="/vendor" className="flex items-center gap-2.5 group flex-shrink-0">
            <div className="w-9 h-9 rounded-xl flex items-center justify-center text-white shadow-sm bg-gradient-to-br from-emerald-600 to-teal-600 group-hover:from-emerald-700 group-hover:to-teal-700 transition-all">
              <span className="text-lg">{trade.icon}</span>
            </div>
            <div className="leading-tight">
              <span className="text-base font-extrabold tracking-tight text-slate-900 block truncate max-w-[170px]">
                {business.businessName}
              </span>
              <span className="text-[11px] font-medium text-emerald-700 block truncate max-w-[170px]">
                {activeRoute.name}
              </span>
            </div>
          </Link>

          {/* Center: Primary Tabs */}
          <nav className="flex items-center gap-1 bg-slate-100/90 p-1 rounded-2xl border border-slate-200/80">
            {VENDOR_NAV.map((item) => {
              const Icon = item.icon;
              const isActive = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all ${
                    isActive
                      ? 'bg-white text-emerald-700 shadow-xs ring-1 ring-slate-200/70'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
                  }`}
                >
                  <Icon className={`w-4 h-4 ${isActive ? 'text-emerald-600' : 'text-slate-400'}`} />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>

          {/* Right: Quick Command + Audio Mute + Isolated Workspace Badge + Route/Account Menu */}
          <div className="flex items-center gap-2 flex-shrink-0">
            <button
              type="button"
              onClick={() => window.dispatchEvent(new Event('rozhisaab:open-palette'))}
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
            <button
              type="button"
              onClick={toggleMute}
              className={`p-2 rounded-xl border transition-colors ${
                muted
                  ? 'bg-slate-100 border-slate-200 text-slate-400 hover:text-slate-700'
                  : 'bg-white border-slate-200 text-slate-600 hover:text-emerald-700 hover:bg-emerald-50/60'
              }`}
              title={muted ? 'Sound & voice replies muted (click to unmute)' : 'Mute sound & voice replies'}
              aria-label={muted ? 'Unmute audio' : 'Mute audio'}
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>

            <span className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-bold shadow-2xs">
              <Store className="w-3.5 h-3.5" />
              <span>Vyapari App</span>
            </span>

            <div className="relative" ref={menuRef}>
              <button
                onClick={() => setMenuOpen((o) => !o)}
                className="flex items-center gap-2 pl-2.5 pr-2.5 py-1.5 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 transition-all text-xs font-bold text-slate-800"
                aria-expanded={menuOpen}
              >
                <MapPin className="w-3.5 h-3.5 text-emerald-600" />
                <span className="max-w-[110px] truncate">{activeRoute.name}</span>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
              </button>

              {menuOpen && (
                <div className="absolute right-0 mt-2 w-64 bg-white border border-slate-200 rounded-2xl shadow-xl p-3 space-y-3 z-50 animate-fade-in">
                  <div>
                    <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider px-1 mb-1.5 flex items-center gap-1">
                      <MapPin className="w-3 h-3" />
                      <span>Delivery Routes ({routes.length})</span>
                    </p>
                    <div className="space-y-1 max-h-40 overflow-y-auto">
                      {routes.map((r) => (
                        <button
                          key={r.id}
                          onClick={() => {
                            playSuccessChime();
                            switchRoute(r.id);
                            setMenuOpen(false);
                          }}
                          className={`w-full px-2.5 py-2 rounded-xl text-xs font-bold flex items-center justify-between transition-colors ${
                            r.id === activeRoute.id
                              ? 'bg-emerald-600 text-white'
                              : 'hover:bg-slate-100 text-slate-700'
                          }`}
                        >
                          <span className="truncate">{r.name}</span>
                          {r.id === activeRoute.id && <Check className="w-3.5 h-3.5 flex-shrink-0" />}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="pt-2 border-t border-slate-100">
                    {account ? (
                      <div className="flex items-center justify-between gap-2 px-1">
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-slate-900 truncate">{account.displayName}</p>
                          <p className="text-[11px] text-slate-400 truncate">{account.identifier}</p>
                        </div>
                        <button
                          onClick={() => {
                            setMenuOpen(false);
                            logout();
                          }}
                          className="text-xs font-bold text-rose-600 hover:bg-rose-50 px-2.5 py-1.5 rounded-lg flex items-center gap-1"
                        >
                          <LogOut className="w-3.5 h-3.5" />
                          <span>Sign out</span>
                        </button>
                      </div>
                    ) : (
                      <Link
                        href="/login"
                        onClick={() => setMenuOpen(false)}
                        className="w-full py-2 px-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition-colors"
                      >
                        <LogIn className="w-3.5 h-3.5" />
                        <span>Sign In / Create Account</span>
                      </Link>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* Mobile Top Bar */}
      <header className="md:hidden sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-slate-200 px-4 h-14 flex items-center justify-between gap-2 print:hidden">
        <div className="flex items-center gap-2 min-w-0">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-emerald-600 text-white text-xs font-bold shadow-2xs flex-shrink-0">
            <Store className="w-3.5 h-3.5" />
            <span>Vyapari</span>
          </span>
          <span className="text-xs font-extrabold text-slate-900 truncate">{business.businessName}</span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => window.dispatchEvent(new Event('rozhisaab:open-palette'))}
            className="p-2 rounded-xl bg-slate-50 border border-slate-200 text-slate-600 hover:text-emerald-700"
            aria-label="Open quick command palette"
            title="Quick log or jump"
          >
            <Search className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={toggleMute}
            className="p-2 rounded-xl bg-slate-50 border border-slate-200 text-slate-600"
            aria-label={muted ? 'Unmute audio' : 'Mute audio'}
          >
            {muted ? <VolumeX className="w-4 h-4 text-slate-400" /> : <Volume2 className="w-4 h-4" />}
          </button>
          <button
            onClick={() => setMenuOpen((o) => !o)}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-bold text-emerald-800 max-w-[160px]"
          >
            <MapPin className="w-3.5 h-3.5 text-emerald-600 flex-shrink-0" />
            <span className="truncate">{activeRoute.name}</span>
            <ChevronDown className="w-3.5 h-3.5 flex-shrink-0" />
          </button>
        </div>
      </header>

      {/* Mobile Route & Account Drawer */}
      {menuOpen && (
        <div className="md:hidden fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-end sm:items-center justify-center p-3 animate-fade-in">
          <div className="bg-white w-full max-w-sm rounded-3xl p-5 shadow-2xl space-y-4">
            <div>
              <h3 className="text-sm font-extrabold text-slate-900">{business.businessName}</h3>
              <p className="text-xs text-slate-500">₹{business.unitRate}/{trade.label} • Select Active Route</p>
            </div>

            <div className="space-y-1.5">
              {routes.map((r) => (
                <button
                  key={r.id}
                  onClick={() => {
                    playSuccessChime();
                    switchRoute(r.id);
                    setMenuOpen(false);
                  }}
                  className={`w-full px-3.5 py-2.5 rounded-xl text-xs font-bold flex items-center justify-between ${
                    r.id === activeRoute.id
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-100 text-slate-700'
                  }`}
                >
                  <span className="truncate">{r.name}</span>
                  {r.id === activeRoute.id && <Check className="w-4 h-4" />}
                </button>
              ))}
            </div>

            <div className="pt-2 border-t border-slate-100 flex items-center gap-2">
              {account ? (
                <button
                  onClick={() => {
                    setMenuOpen(false);
                    logout();
                  }}
                  className="flex-1 py-2.5 rounded-xl bg-rose-50 text-rose-700 border border-rose-200 text-xs font-bold flex items-center justify-center gap-1.5"
                >
                  <LogOut className="w-4 h-4" />
                  <span>Sign Out ({account.displayName})</span>
                </button>
              ) : (
                <Link
                  href="/login"
                  onClick={() => setMenuOpen(false)}
                  className="flex-1 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-bold flex items-center justify-center gap-1.5"
                >
                  <LogIn className="w-4 h-4" />
                  <span>Sign In / Register</span>
                </Link>
              )}
              <button
                onClick={() => setMenuOpen(false)}
                className="px-4 py-2.5 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mobile Bottom Tab Bar */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-xl border-t border-slate-200/90 px-2 pt-1.5 pb-safe shadow-[0_-4px_20px_rgba(15,23,42,0.06)] print:hidden">
        <div className="grid grid-cols-4 gap-1 max-w-md mx-auto">
          {VENDOR_NAV.map((item) => {
            const Icon = item.icon;
            const isActive = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex flex-col items-center justify-center py-1.5 rounded-2xl transition-all ${
                  isActive ? 'text-emerald-700 font-extrabold' : 'text-slate-500 font-medium'
                }`}
              >
                <span
                  className={`px-3 py-1 rounded-full transition-colors ${
                    isActive ? 'bg-emerald-50 text-emerald-600' : ''
                  }`}
                >
                  <Icon className={`w-5 h-5 ${isActive ? 'stroke-[2.4]' : 'stroke-[1.8]'}`} />
                </span>
                <span className="text-[11px] mt-0.5">{item.label}</span>
              </Link>
            );
          })}
        </div>
      </nav>
      {/* Single mounted CommandPalette visible on both desktop & mobile */}
      <CommandPalette
        persona="vendor"
        activeRouteId={activeRoute.id}
        onLogout={logout}
        hideTrigger
      />
    </>
  );
}

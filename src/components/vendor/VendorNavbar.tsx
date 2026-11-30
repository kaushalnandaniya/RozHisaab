'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Mic, FileText, Send, Settings, Store, Home, MapPin, LogIn, LogOut } from 'lucide-react';
import { playSuccessChime } from '@/lib/chime';
import { useVendor } from './VendorContext';

const VENDOR_NAV = [
  { label: 'Route Run', href: '/vendor', icon: Mic, desktopLabel: 'Route Voice Run' },
  { label: 'Grahak Khata', href: '/vendor/customers', icon: FileText, desktopLabel: 'Apartment Customer Book' },
  { label: 'Vasooli & Bills', href: '/vendor/invoices', icon: Send, desktopLabel: 'Vasooli & Invoices' },
  { label: 'Rate Card', href: '/vendor/settings', icon: Settings, desktopLabel: 'Rate Card & Routes' },
];

export default function VendorNavbar() {
  const pathname = usePathname();
  const { account, business, routes, activeRoute, trade, switchRoute, switchToHousehold, logout } = useVendor();

  return (
    <>
      {/* Desktop Top Navbar — Strictly Vendor Console Theme */}
      <header className="hidden md:block sticky top-0 z-40 bg-slate-900 border-b border-slate-800 text-white shadow-xs">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between">
          <Link href="/vendor" className="flex items-center gap-3 group">
            <div className="w-10 h-10 rounded-2xl flex items-center justify-center text-white shadow-md bg-gradient-to-tr from-emerald-600 to-teal-600 shadow-emerald-500/20 group-hover:scale-105 transition-all">
              <span className="text-xl">{trade.icon}</span>
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-lg font-black tracking-tight">RozHisaab</span>
                <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                  🛵 Vyapari Console
                </span>
              </div>
              <p className="text-[11px] font-medium text-slate-400">
                {business.businessName} • {activeRoute.name}
              </p>
            </div>
          </Link>

          <nav className="flex items-center gap-1.5 p-1.5 rounded-2xl border bg-slate-800/80 border-slate-700/60 shadow-inner">
            {VENDOR_NAV.map((item) => {
              const Icon = item.icon;
              const isActive = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold transition-all ${
                    isActive
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'text-slate-400 hover:text-white hover:bg-slate-700/50'
                  }`}
                >
                  <Icon className={`w-3.5 h-3.5 ${isActive ? 'text-white' : 'opacity-60'}`} />
                  <span>{item.desktopLabel}</span>
                </Link>
              );
            })}
          </nav>

          <div className="flex items-center gap-3">
            {/* Hard Route Workspace Switcher */}
            <div className="flex items-center p-1 rounded-2xl border bg-slate-800 border-slate-700 text-xs font-bold">
              <button
                onClick={() => {
                  playSuccessChime();
                  switchToHousehold();
                }}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-slate-400 hover:text-white transition-all"
                title="Switch to Ghar (Household) Workspace"
              >
                <Home className="w-3.5 h-3.5" />
                <span>Ghar</span>
              </button>
              <span className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 text-white shadow-2xs font-extrabold">
                <Store className="w-3.5 h-3.5" />
                <span>Vyapari</span>
              </span>
            </div>

            {/* Active Route Selector / Badge */}
            {routes.length > 1 ? (
              <div className="flex items-center gap-1.5 bg-slate-800 border border-emerald-500/30 px-2.5 py-1 rounded-2xl text-xs font-bold text-emerald-400">
                <MapPin className="w-3.5 h-3.5 flex-shrink-0" />
                <select
                  value={activeRoute.id}
                  onChange={(e) => {
                    playSuccessChime();
                    switchRoute(e.target.value);
                  }}
                  className="bg-transparent text-emerald-300 font-bold text-xs focus:outline-none cursor-pointer max-w-[160px]"
                  title="Switch Delivery Route"
                >
                  {routes.map((r) => (
                    <option key={r.id} value={r.id} className="bg-slate-900 text-white">
                      {r.name}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div className="flex items-center gap-1.5 bg-slate-800 border border-emerald-500/30 px-3 py-1.5 rounded-2xl text-xs font-bold text-emerald-400">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                <span className="max-w-[140px] truncate">{business.businessName}</span>
              </div>
            )}

            {/* Account / Sign In Pill */}
            {account ? (
              <button
                onClick={() => logout()}
                className="flex items-center gap-1.5 bg-slate-800 hover:bg-rose-950/60 hover:text-rose-300 border border-slate-700 px-2.5 py-1.5 rounded-xl text-xs font-bold text-slate-300 transition-all"
                title={`Signed in as ${account.displayName} (${account.identifier}) — Click to sign out`}
              >
                <span className="max-w-[75px] truncate">{account.displayName}</span>
                <LogOut className="w-3.5 h-3.5" />
              </button>
            ) : (
              <Link
                href="/login"
                className="flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-500 text-white px-3 py-1.5 rounded-xl text-xs font-bold transition-all"
                title="Currently in Demo Mode — Sign in for your private workspace"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>Sign In</span>
              </Link>
            )}
          </div>
        </div>
      </header>

      {/* Mobile Top Header */}
      <div className="md:hidden px-4 py-2 flex items-center justify-between text-xs border-b bg-slate-900 border-slate-800 text-white">
        <div className="flex items-center p-0.5 rounded-xl border bg-slate-800 border-slate-700 text-[11px] font-bold">
          <button
            onClick={() => {
              playSuccessChime();
              switchToHousehold();
            }}
            className="px-2.5 py-1 rounded-lg text-slate-400"
          >
            🏠 Ghar
          </button>
          <span className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white shadow-2xs">🛵 Vyapari</span>
        </div>

        <div className="flex items-center gap-1.5">
          <div className="text-[11px] font-bold text-emerald-400 bg-emerald-500/10 border border-emerald-500/30 px-2.5 py-1 rounded-lg truncate max-w-[130px]">
            {activeRoute.name}
          </div>
          {account ? (
            <button
              onClick={() => logout()}
              className="p-1.5 rounded-lg bg-slate-800 text-slate-300 hover:text-rose-400"
              title={`Sign out (${account.displayName})`}
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          ) : (
            <Link
              href="/login"
              className="p-1.5 rounded-lg bg-emerald-600 text-white"
              title="Sign In"
            >
              <LogIn className="w-3.5 h-3.5" />
            </Link>
          )}
        </div>
      </div>

      {/* Mobile Bottom Navbar */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-40 backdrop-blur-md px-2 py-1 shadow-lg border-t bg-slate-900/95 border-slate-800 text-slate-400">
        <div className="flex justify-around items-center max-w-md mx-auto">
          {VENDOR_NAV.map((item) => {
            const Icon = item.icon;
            const isActive = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex flex-col items-center py-1.5 px-3 rounded-xl transition-all ${
                  isActive ? 'text-emerald-400 font-black' : 'hover:text-white font-medium'
                }`}
              >
                <Icon className={`w-5 h-5 ${isActive ? 'stroke-[2.5]' : 'stroke-2'}`} />
                <span className="text-[10px] mt-1">{item.label}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </>
  );
}

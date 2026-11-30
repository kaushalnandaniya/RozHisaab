'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Mic,
  FileText,
  Send,
  Settings,
  Users,
  Share2,
  Check,
  Store,
  Home,
  UserCheck,
  LogIn,
  LogOut
} from 'lucide-react';
import { playSuccessChime } from '@/lib/chime';
import { useHousehold } from './HouseholdContext';

const HOUSEHOLD_NAV = [
  { label: 'Aaj Ka Log', href: '/household', icon: Mic, desktopLabel: 'Doorstep Voice Log' },
  { label: 'Mahine Ka Ledger', href: '/household/ledger', icon: FileText, desktopLabel: 'Monthly Ledger' },
  { label: 'Settle Bills', href: '/household/settle', icon: Send, desktopLabel: 'Settle via WhatsApp & UPI' },
  { label: 'Mere Vendors', href: '/household/settings', icon: Settings, desktopLabel: 'Vendors & Settings' },
];

export default function HouseholdNavbar() {
  const pathname = usePathname();
  const { account, household, members, activeMember, switchMember, switchToVendor, logout } = useHousehold();
  const [copied, setCopied] = useState(false);
  const [showMemberModal, setShowMemberModal] = useState(false);

  const copyHouseholdInvite = () => {
    const text = `Namaste! Join our RozHisaab Family Doorstep Ledger using Household Code: *${household.syncCode}*. Track daily milk, water & presswala together! https://github.com/kaushalnandaniya/RozHisaab`;
    navigator.clipboard.writeText(text);
    playSuccessChime();
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  const handleMemberPick = async (memberId: string) => {
    setShowMemberModal(false);
    playSuccessChime();
    await switchMember({ activeMemberId: memberId });
  };

  return (
    <>
      {/* Desktop Top Navbar — Strictly Household Theme */}
      <header className="hidden md:block sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-slate-200 text-slate-900 shadow-xs">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between">
          <Link href="/household" className="flex items-center gap-3 group">
            <div className="w-10 h-10 rounded-2xl flex items-center justify-center text-white shadow-md bg-gradient-to-tr from-blue-600 via-indigo-600 to-purple-600 shadow-blue-500/20 group-hover:scale-105 transition-all">
              <span className="text-xl">🎙️</span>
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-lg font-black tracking-tight">RozHisaab</span>
                <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-blue-600 text-white shadow-2xs">
                  🏠 Ghar Ka Hisaab
                </span>
              </div>
              <p className="text-[11px] font-medium text-slate-400">
                {household.name} • Doorstep Daily Ledger
              </p>
            </div>
          </Link>

          <nav className="flex items-center gap-1.5 p-1.5 rounded-2xl border bg-slate-100/80 border-slate-200/60 shadow-inner">
            {HOUSEHOLD_NAV.map((item) => {
              const Icon = item.icon;
              const isActive = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold transition-all ${
                    isActive
                      ? 'bg-white text-blue-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-white/50'
                  }`}
                >
                  <Icon className={`w-3.5 h-3.5 ${isActive ? 'text-blue-600' : 'opacity-60'}`} />
                  <span>{item.desktopLabel}</span>
                </Link>
              );
            })}
          </nav>

          <div className="flex items-center gap-3">
            {/* Hard Route Workspace Switcher */}
            <div className="flex items-center p-1 rounded-2xl border bg-slate-100 border-slate-200 text-xs font-bold">
              <span className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white text-blue-700 shadow-2xs font-extrabold">
                <Home className="w-3.5 h-3.5" />
                <span>Ghar</span>
              </span>
              <button
                onClick={() => {
                  playSuccessChime();
                  switchToVendor();
                }}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-slate-500 hover:text-emerald-700 transition-all"
                title="Switch to Vyapari (Vendor) Workspace"
              >
                <Store className="w-3.5 h-3.5" />
                <span>Vyapari</span>
              </button>
            </div>

            {/* Active Family Member & Sync Code */}
            <div className="flex items-center gap-2 bg-blue-50/70 border border-blue-200/80 px-3 py-1.5 rounded-2xl text-xs">
              <button
                onClick={() => setShowMemberModal(true)}
                className="font-bold text-blue-900 hover:text-blue-700 flex items-center gap-1"
                title="Switch Active Family Member"
              >
                <UserCheck className="w-3.5 h-3.5 text-blue-600" />
                <span>{activeMember.name}</span>
                <span className="text-[10px] text-blue-400">▾</span>
              </button>

              <span className="text-slate-300">|</span>

              <button
                onClick={copyHouseholdInvite}
                className="font-semibold text-blue-700 flex items-center gap-1 hover:text-blue-950"
                title="Copy Household Code"
              >
                <Users className="w-3.5 h-3.5" />
                <span className="font-mono text-[11px] font-bold">{household.syncCode}</span>
                {copied ? <Check className="w-3 h-3 text-emerald-600" /> : <Share2 className="w-3 h-3 text-blue-400" />}
              </button>
            </div>

            {/* Account / Sign In Pill */}
            {account ? (
              <button
                onClick={() => logout()}
                className="flex items-center gap-1.5 bg-slate-100 hover:bg-rose-50 hover:text-rose-700 border border-slate-200 px-2.5 py-1.5 rounded-xl text-xs font-bold text-slate-700 transition-all"
                title={`Signed in as ${account.displayName} (${account.identifier}) — Click to sign out`}
              >
                <span className="max-w-[80px] truncate">{account.displayName}</span>
                <LogOut className="w-3.5 h-3.5" />
              </button>
            ) : (
              <Link
                href="/login"
                className="flex items-center gap-1.5 bg-slate-900 hover:bg-slate-800 text-white px-3 py-1.5 rounded-xl text-xs font-bold transition-all"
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
      <div className="md:hidden px-4 py-2 flex items-center justify-between text-xs border-b bg-white border-slate-200 text-slate-900">
        <div className="flex items-center p-0.5 rounded-xl border bg-slate-100 border-slate-200 text-[11px] font-bold">
          <span className="px-2.5 py-1 rounded-lg bg-white text-blue-700 shadow-2xs">🏠 Ghar</span>
          <button
            onClick={() => {
              playSuccessChime();
              switchToVendor();
            }}
            className="px-2.5 py-1 rounded-lg text-slate-500"
          >
            🛵 Vyapari
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            onClick={() => setShowMemberModal(true)}
            className="text-[11px] font-bold text-slate-800 bg-slate-50 border border-slate-200 px-2 py-1 rounded-lg"
          >
            👤 {activeMember.name}
          </button>
          <button
            onClick={copyHouseholdInvite}
            className="text-[11px] font-mono font-bold text-blue-700 bg-blue-50 border border-blue-200 px-2 py-1 rounded-lg flex items-center gap-1"
          >
            <span>{household.syncCode}</span>
            {copied ? <Check className="w-3 h-3 text-emerald-600" /> : <Share2 className="w-3 h-3 text-blue-400" />}
          </button>
          {account ? (
            <button
              onClick={() => logout()}
              className="p-1.5 rounded-lg bg-slate-100 text-slate-600 hover:text-rose-600"
              title={`Sign out (${account.displayName})`}
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          ) : (
            <Link
              href="/login"
              className="text-[11px] font-bold bg-slate-900 text-white px-2 py-1 rounded-lg flex items-center gap-1"
            >
              <LogIn className="w-3 h-3" />
            </Link>
          )}
        </div>
      </div>

      {/* Mobile Bottom Navbar */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-40 backdrop-blur-md px-2 py-1 shadow-lg border-t bg-white/95 border-slate-200 text-slate-500">
        <div className="flex justify-around items-center max-w-md mx-auto">
          {HOUSEHOLD_NAV.map((item) => {
            const Icon = item.icon;
            const isActive = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex flex-col items-center py-1.5 px-3 rounded-xl transition-all ${
                  isActive ? 'text-blue-600 font-bold' : 'hover:text-slate-900 font-medium'
                }`}
              >
                <Icon className={`w-5 h-5 ${isActive ? 'stroke-[2.5]' : 'stroke-2'}`} />
                <span className="text-[10px] mt-1">{item.label}</span>
              </Link>
            );
          })}
        </div>
      </nav>

      {/* Persisted Family Member Switcher Modal */}
      {showMemberModal && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-white w-full max-w-xs rounded-3xl p-5 shadow-2xl border border-slate-200">
            <h3 className="text-sm font-bold text-slate-900 mb-1">Aap Kaun Hain? (Active Member)</h3>
            <p className="text-xs text-slate-400 mb-3">Har entry ke saath aapka naam DB mein record hoga</p>

            <div className="space-y-1.5 max-h-60 overflow-y-auto">
              {members.map((m) => (
                <button
                  key={m.id}
                  onClick={() => handleMemberPick(m.id)}
                  className={`w-full p-2.5 rounded-xl text-xs font-bold text-left flex items-center justify-between transition-all ${
                    activeMember.id === m.id
                      ? 'bg-blue-600 text-white shadow-2xs'
                      : 'bg-slate-50 hover:bg-slate-100 text-slate-800'
                  }`}
                >
                  <span>{m.name}</span>
                  {activeMember.id === m.id && <Check className="w-4 h-4" />}
                </button>
              ))}
            </div>

            <button
              onClick={() => setShowMemberModal(false)}
              className="w-full mt-3 text-xs font-semibold text-slate-500 hover:text-slate-800 py-1.5"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </>
  );
}

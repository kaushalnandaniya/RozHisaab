import React from 'react';
import { HouseholdProvider } from '@/components/household/HouseholdContext';
import HouseholdNavbar from '@/components/household/HouseholdNavbar';
import KeyNoticeBanner from '@/components/KeyNoticeBanner';

export default function HouseholdLayout({ children }: { children: React.ReactNode }) {
  return (
    <HouseholdProvider>
      <div className="min-h-screen bg-slate-50/70 text-slate-900 pb-24 md:pb-12">
        <HouseholdNavbar />
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-4">
          <div className="mb-4 rounded-2xl overflow-hidden border border-emerald-200/80 shadow-2xs">
            <KeyNoticeBanner />
          </div>
          {children}
        </div>
      </div>
    </HouseholdProvider>
  );
}

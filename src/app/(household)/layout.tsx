import React from 'react';
import { HouseholdProvider } from '@/components/household/HouseholdContext';
import HouseholdNavbar from '@/components/household/HouseholdNavbar';

export default function HouseholdLayout({ children }: { children: React.ReactNode }) {
  return (
    <HouseholdProvider>
      <div className="min-h-screen bg-[#f8fafc] text-slate-900 pb-24 md:pb-12">
        <HouseholdNavbar />
        <main className="max-w-6xl mx-auto px-4 sm:px-6 pt-5 sm:pt-6">
          {children}
        </main>
      </div>
    </HouseholdProvider>
  );
}

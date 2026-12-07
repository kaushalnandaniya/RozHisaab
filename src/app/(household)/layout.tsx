import React from 'react';
import { redirect } from 'next/navigation';
import { hasWorkspaceAccess } from '@/lib/auth';
import { getWorkspaceSession } from '@/lib/db/context';
import { HouseholdProvider } from '@/components/household/HouseholdContext';
import HouseholdNavbar from '@/components/household/HouseholdNavbar';
import DemoModeBanner from '@/components/DemoModeBanner';

export const dynamic = 'force-dynamic';

export default async function HouseholdLayout({ children }: { children: React.ReactNode }) {
  const access = await hasWorkspaceAccess();
  if (!access.allowed) {
    redirect('/login?next=/household');
  }

  const session = await getWorkspaceSession();
  if (session.activePersona !== 'household') {
    redirect('/vendor');
  }

  return (
    <HouseholdProvider>
      <div className="min-h-screen bg-[#f8fafc] text-slate-900 pb-24 md:pb-12">
        <HouseholdNavbar />
        {access.isDemo && <DemoModeBanner persona="household" />}
        <main className="max-w-6xl mx-auto px-4 sm:px-6 pt-5 sm:pt-6">
          {children}
        </main>
      </div>
    </HouseholdProvider>
  );
}

import React from 'react';
import { redirect } from 'next/navigation';
import { hasWorkspaceAccess } from '@/lib/auth';
import { getWorkspaceSession } from '@/lib/db/context';
import { VendorProvider } from '@/components/vendor/VendorContext';
import VendorNavbar from '@/components/vendor/VendorNavbar';
import DemoModeBanner from '@/components/DemoModeBanner';

export const dynamic = 'force-dynamic';

export default async function VendorLayout({ children }: { children: React.ReactNode }) {
  const access = await hasWorkspaceAccess();
  if (!access.allowed) {
    redirect('/login?next=/vendor');
  }

  const session = await getWorkspaceSession();
  if (session.activePersona !== 'vendor') {
    redirect('/household');
  }

  return (
    <VendorProvider>
      <div className="min-h-screen bg-[#f6f8fb] text-slate-900 pb-24 md:pb-12">
        <VendorNavbar />
        {access.isDemo && <DemoModeBanner persona="vendor" />}
        <main className="max-w-6xl mx-auto px-4 sm:px-6 pt-5 sm:pt-6">
          {children}
        </main>
      </div>
    </VendorProvider>
  );
}

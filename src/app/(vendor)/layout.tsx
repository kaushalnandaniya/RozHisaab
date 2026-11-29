import React from 'react';
import { VendorProvider } from '@/components/vendor/VendorContext';
import VendorNavbar from '@/components/vendor/VendorNavbar';
import KeyNoticeBanner from '@/components/KeyNoticeBanner';

export default function VendorLayout({ children }: { children: React.ReactNode }) {
  return (
    <VendorProvider>
      <div className="min-h-screen bg-slate-950/5 text-slate-900 pb-24 md:pb-12">
        <VendorNavbar />
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-4">
          <div className="mb-4 rounded-2xl overflow-hidden border border-emerald-200/80 shadow-2xs">
            <KeyNoticeBanner />
          </div>
          {children}
        </div>
      </div>
    </VendorProvider>
  );
}

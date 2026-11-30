import React from 'react';
import { VendorProvider } from '@/components/vendor/VendorContext';
import VendorNavbar from '@/components/vendor/VendorNavbar';

export default function VendorLayout({ children }: { children: React.ReactNode }) {
  return (
    <VendorProvider>
      <div className="min-h-screen bg-[#f8fafc] text-slate-900 pb-24 md:pb-12">
        <VendorNavbar />
        <main className="max-w-6xl mx-auto px-4 sm:px-6 pt-5 sm:pt-6">
          {children}
        </main>
      </div>
    </VendorProvider>
  );
}

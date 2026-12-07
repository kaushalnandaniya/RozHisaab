import type { Metadata, Viewport } from 'next';
import './globals.css';
import PwaRegistrar from '@/components/PwaRegistrar';

export const metadata: Metadata = {
  title: 'RozHisaab | Voice-First Doorstep Ledger for India',
  description: 'Log daily Indian doorstep services (milk, water cans, presswala, maid) in 3 seconds by voice. Zero typing, zero billing disputes.',
  manifest: '/manifest.json',
  icons: {
    icon: [
      { url: '/favicon.ico' },
      { url: '/icon-192.png', sizes: '192x192', type: 'image/png' },
    ],
    apple: '/icon-192.png',
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  themeColor: '#2563EB',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="hi" className="h-full antialiased">
      <body className="min-h-full bg-[#f6f8fb] text-slate-900 flex flex-col font-sans selection:bg-blue-100 selection:text-blue-900">
        <PwaRegistrar />
        {children}
      </body>
    </html>
  );
}

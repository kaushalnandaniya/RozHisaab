'use client';

import React, { useEffect, useState } from 'react';
import { WifiOff } from 'lucide-react';

export default function PwaRegistrar() {
  const [isOffline, setIsOffline] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    setIsOffline(!navigator.onLine);
    const handleOnline = () => setIsOffline(false);
    const handleOffline = () => setIsOffline(true);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    if ('serviceWorker' in navigator) {
      if (process.env.NODE_ENV !== 'production') {
        // Unregister any old dev Service Workers & purge cached _next chunks so SSR HTML & CSR JS never mismatch
        navigator.serviceWorker.getRegistrations().then((regs) => {
          regs.forEach((reg) => {
            void reg.unregister();
          });
        }).catch(() => {});
        if ('caches' in window) {
          caches.keys().then((keys) => {
            keys.forEach((k) => {
              if (k.startsWith('rozhisaab-')) {
                void caches.delete(k);
              }
            });
          }).catch(() => {});
        }
      } else {
        navigator.serviceWorker
          .register('/sw.js')
          .then((reg) => reg.update().catch(() => {}))
          .catch(() => {});
      }
    }

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  if (!isOffline) return null;

  return (
    <div className="fixed top-3 left-1/2 -translate-x-1/2 z-50 bg-amber-950 text-amber-100 border border-amber-700/80 px-4 py-2 rounded-full shadow-lg flex items-center gap-2 text-xs font-bold">
      <WifiOff className="w-3.5 h-3.5 text-amber-400" />
      <span>Offline Mode — Entries will queue locally & auto-sync when back online</span>
    </div>
  );
}

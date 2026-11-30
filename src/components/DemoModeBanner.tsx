'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Sparkles, UserPlus, LogOut } from 'lucide-react';

interface DemoModeBannerProps {
  persona: 'household' | 'vendor';
}

export default function DemoModeBanner({ persona }: DemoModeBannerProps) {
  const router = useRouter();
  const [exiting, setExiting] = useState(false);

  const handleExitDemo = async () => {
    setExiting(true);
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } finally {
      router.push('/login');
      router.refresh();
    }
  };

  return (
    <div className="bg-amber-50/95 border-b border-amber-200/80 print:hidden">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 text-amber-900 min-w-0">
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-200/80 text-amber-950 font-extrabold text-[10px] uppercase tracking-wider flex-shrink-0">
            <Sparkles className="w-3 h-3" />
            Live Demo
          </span>
          <span className="font-medium truncate">
            {persona === 'vendor'
              ? 'Exploring sample Raju Doodh Dairy route (changes are shared in demo).'
              : 'Exploring sample Sharma Household (SHARMA-402) workspace.'}
          </span>
        </div>

        <div className="flex items-center gap-2 flex-shrink-0">
          <Link
            href="/login?mode=register"
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-bold text-[11px] transition-colors"
          >
            <UserPlus className="w-3 h-3" />
            <span>Create Private Account</span>
          </Link>
          <button
            type="button"
            onClick={handleExitDemo}
            disabled={exiting}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white hover:bg-amber-100 border border-amber-300 text-amber-900 font-bold text-[11px] transition-colors disabled:opacity-60"
          >
            <LogOut className="w-3 h-3" />
            <span>{exiting ? 'Exiting...' : 'Exit Demo'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

'use client';

import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';

export interface HouseholdInfo {
  id: string;
  name: string;
  syncCode: string;
}

export interface FamilyMemberInfo {
  id: string;
  name: string;
  isActive: boolean;
}

export interface AccountSummary {
  id: string;
  identifier: string;
  displayName: string;
}

interface HouseholdContextValue {
  account: AccountSummary | null;
  household: HouseholdInfo;
  members: FamilyMemberInfo[];
  activeMember: FamilyMemberInfo;
  loading: boolean;
  refreshProfile: () => Promise<void>;
  switchMember: (memberIdOrName: { activeMemberId?: string; activeMemberName?: string }) => Promise<void>;
  addMember: (name: string) => Promise<void>;
  removeMember: (memberId: string) => Promise<void>;
  updateHousehold: (patch: { name?: string; syncCode?: string; joinSyncCode?: string; selectedServices?: string[] }) => Promise<{ ok: boolean; error?: string }>;
  switchToVendor: () => Promise<void>;
  logout: () => Promise<void>;
}

const DEFAULT_HOUSEHOLD: HouseholdInfo = {
  id: '',
  name: 'Sharma Household',
  syncCode: 'SHARMA-402',
};

const DEFAULT_MEMBER: FamilyMemberInfo = {
  id: '',
  name: 'Kaushal',
  isActive: true,
};

const HouseholdContext = createContext<HouseholdContextValue | null>(null);

export function HouseholdProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [account, setAccount] = useState<AccountSummary | null>(null);
  const [household, setHousehold] = useState<HouseholdInfo>(DEFAULT_HOUSEHOLD);
  const [members, setMembers] = useState<FamilyMemberInfo[]>([DEFAULT_MEMBER]);
  const [activeMember, setActiveMember] = useState<FamilyMemberInfo>(DEFAULT_MEMBER);
  const [loading, setLoading] = useState(true);

  const applyPayload = useCallback((data: any) => {
    if (data && 'account' in data) setAccount(data.account || null);
    if (data?.household) setHousehold(data.household);
    if (Array.isArray(data?.members) && data.members.length > 0) setMembers(data.members);
    if (data?.activeMember) setActiveMember(data.activeMember);
  }, []);

  const refreshProfile = useCallback(async () => {
    try {
      const res = await fetch('/api/household/profile', { cache: 'no-store' });
      const data = await res.json();
      applyPayload(data);
    } catch (e) {
      console.error('Failed to load household profile:', e);
    } finally {
      setLoading(false);
    }
  }, [applyPayload]);

  useEffect(() => {
    // Sync server session persona when entering /household/*
    fetch('/api/session', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ activePersona: 'household' }),
    }).catch(() => {});
    refreshProfile();
  }, [refreshProfile]);

  const mutateProfile = useCallback(
    async (body: Record<string, unknown>) => {
      const res = await fetch('/api/household/profile', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) {
        return { ok: false, error: data.error || 'Update failed' };
      }
      applyPayload(data);
      return { ok: true };
    },
    [applyPayload]
  );

  const switchMember = useCallback(
    async (opts: { activeMemberId?: string; activeMemberName?: string }) => {
      await mutateProfile(opts);
    },
    [mutateProfile]
  );

  const addMember = useCallback(
    async (name: string) => {
      if (!name.trim()) return;
      await mutateProfile({ addMemberName: name.trim() });
    },
    [mutateProfile]
  );

  const removeMember = useCallback(
    async (memberId: string) => {
      await mutateProfile({ removeMemberId: memberId });
    },
    [mutateProfile]
  );

  const updateHousehold = useCallback(
    async (patch: { name?: string; syncCode?: string; joinSyncCode?: string; selectedServices?: string[] }) => {
      return mutateProfile(patch);
    },
    [mutateProfile]
  );

  const switchToVendor = useCallback(async () => {
    try {
      await fetch('/api/session', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ activePersona: 'vendor' }),
      });
    } finally {
      router.push('/vendor');
    }
  }, [router]);

  const logout = useCallback(async () => {
    await fetch('/api/auth/logout', { method: 'POST' });
    setAccount(null);
    router.push('/login');
    router.refresh();
  }, [router]);

  return (
    <HouseholdContext.Provider
      value={{
        account,
        household,
        members,
        activeMember,
        loading,
        refreshProfile,
        switchMember,
        addMember,
        removeMember,
        updateHousehold,
        switchToVendor,
        logout,
      }}
    >
      {children}
    </HouseholdContext.Provider>
  );
}

export function useHousehold(): HouseholdContextValue {
  const ctx = useContext(HouseholdContext);
  if (!ctx) throw new Error('useHousehold must be used inside <HouseholdProvider>');
  return ctx;
}

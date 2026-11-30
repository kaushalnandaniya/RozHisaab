'use client';

import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { tradeMeta, TradeMeta } from '@/lib/persona';

export interface VendorBusinessInfo {
  id: string;
  businessName: string;
  category: string;
  defaultUnit: string;
  unitRate: number;
  upiPhone: string;
}

export interface DeliveryRouteInfo {
  id: string;
  name: string;
  isActive: boolean;
  customerCount?: number;
}

export interface AccountSummary {
  id: string;
  identifier: string;
  displayName: string;
}

interface VendorContextValue {
  account: AccountSummary | null;
  business: VendorBusinessInfo;
  routes: DeliveryRouteInfo[];
  activeRoute: DeliveryRouteInfo;
  trade: TradeMeta;
  loading: boolean;
  refreshProfile: () => Promise<void>;
  updateVendor: (patch: {
    businessName?: string;
    category?: string;
    unitRate?: number;
    upiPhone?: string;
    routeName?: string;
    activeRouteId?: string;
    newRouteName?: string;
    deleteRouteId?: string;
  }) => Promise<void>;
  switchRoute: (routeId: string) => Promise<void>;
  switchToHousehold: () => Promise<void>;
  logout: () => Promise<void>;
}

const DEFAULT_BUSINESS: VendorBusinessInfo = {
  id: '',
  businessName: 'Raju Doodh Dairy',
  category: 'milk',
  defaultUnit: 'litres',
  unitRate: 68,
  upiPhone: '9876543210',
};

const DEFAULT_ROUTE: DeliveryRouteInfo = {
  id: '',
  name: 'Gokuldham Heights - Tower A',
  isActive: true,
  customerCount: 0,
};

const VendorContext = createContext<VendorContextValue | null>(null);

export function VendorProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [account, setAccount] = useState<AccountSummary | null>(null);
  const [business, setBusiness] = useState<VendorBusinessInfo>(DEFAULT_BUSINESS);
  const [routes, setRoutes] = useState<DeliveryRouteInfo[]>([DEFAULT_ROUTE]);
  const [activeRoute, setActiveRoute] = useState<DeliveryRouteInfo>(DEFAULT_ROUTE);
  const [loading, setLoading] = useState(true);

  const applyPayload = useCallback((data: any) => {
    if (data && 'account' in data) setAccount(data.account || null);
    if (data?.business) setBusiness(data.business);
    if (Array.isArray(data?.routes) && data.routes.length > 0) setRoutes(data.routes);
    if (data?.activeRoute) setActiveRoute(data.activeRoute);
  }, []);

  const refreshProfile = useCallback(async () => {
    try {
      const res = await fetch('/api/vendor/profile', { cache: 'no-store' });
      const data = await res.json();
      applyPayload(data);
    } catch (e) {
      console.error('Failed to load vendor profile:', e);
    } finally {
      setLoading(false);
    }
  }, [applyPayload]);

  useEffect(() => {
    // Sync server session persona when entering /vendor/*
    fetch('/api/session', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ activePersona: 'vendor' }),
    }).catch(() => {});
    refreshProfile();
  }, [refreshProfile]);

  const updateVendor = useCallback(
    async (patch: Record<string, unknown>) => {
      const res = await fetch('/api/vendor/profile', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      const data = await res.json();
      if (res.ok) applyPayload(data);
    },
    [applyPayload]
  );

  const switchRoute = useCallback(
    async (routeId: string) => {
      await updateVendor({ activeRouteId: routeId });
    },
    [updateVendor]
  );

  const switchToHousehold = useCallback(async () => {
    try {
      await fetch('/api/session', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ activePersona: 'household' }),
      });
    } finally {
      router.push('/household');
    }
  }, [router]);

  const logout = useCallback(async () => {
    await fetch('/api/auth/logout', { method: 'POST' });
    setAccount(null);
    router.push('/login');
    router.refresh();
  }, [router]);

  const trade = tradeMeta(business.category);

  return (
    <VendorContext.Provider
      value={{
        account,
        business,
        routes,
        activeRoute,
        trade,
        loading,
        refreshProfile,
        updateVendor,
        switchRoute,
        switchToHousehold,
        logout,
      }}
    >
      {children}
    </VendorContext.Provider>
  );
}

export function useVendor(): VendorContextValue {
  const ctx = useContext(VendorContext);
  if (!ctx) throw new Error('useVendor must be used inside <VendorProvider>');
  return ctx;
}

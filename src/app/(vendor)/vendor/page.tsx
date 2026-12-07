'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import VendorDashboard from '@/components/VendorDashboard';
import VoiceAlertBanner, { VoiceAlert } from '@/components/VoiceAlertBanner';
import UndoToast from '@/components/UndoToast';
import { useVendor } from '@/components/vendor/VendorContext';
import { speakHindi } from '@/lib/tts';
import { playSuccessChime, playWarningChime, playUndoChime } from '@/lib/chime';
import { todayISO } from '@/lib/dates';
import { enqueueVoiceCommand, flushVoiceQueue, getQueuedVoiceCommands } from '@/lib/offline-queue';
import { WifiOff, RefreshCw } from 'lucide-react';

interface CustomerDelivery {
  id: string;
  customerId: string;
  deliveryDate: string;
  quantity: number;
  unit: string;
  action: string;
  amount: number;
  notes?: string;
  confirmationStatus?: string;
  disputeNote?: string | null;
}

interface Customer {
  id: string;
  flatNumber: string;
  customerName: string;
  phone?: string;
  dailyQuantity: number;
  linkedHouseholdCode?: string | null;
  pendingBalance: number;
  deliveries?: CustomerDelivery[];
}

type VendorUndoToken =
  | { type: 'batch'; value: string }
  | { type: 'delivery'; customerId: string; deliveryId: string };

export default function VendorHomePage() {
  const router = useRouter();
  const { business, activeRoute } = useVendor();

  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loadingCustomers, setLoadingCustomers] = useState(true);
  const [selectedDate, setSelectedDate] = useState<string>(() => todayISO());
  const [isProcessing, setIsProcessing] = useState(false);
  const [bulkBusy, setBulkBusy] = useState(false);

  const [vendorBatchNotice, setVendorBatchNotice] = useState<any[] | null>(null);
  const [addedCustomerNotice, setAddedCustomerNotice] = useState<any | null>(null);
  const [queryAnswer, setQueryAnswer] = useState<{ title: string; summary: string } | null>(null);
  const [voiceAlert, setVoiceAlert] = useState<VoiceAlert | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [undoToken, setUndoToken] = useState<VendorUndoToken | null>(null);
  const [addFlatSignal, setAddFlatSignal] = useState(0);
  const [offlinePendingCount, setOfflinePendingCount] = useState(0);
  const [syncingOffline, setSyncingOffline] = useState(false);

  const fetchCustomers = useCallback(async (showLoader: boolean = false) => {
    if (showLoader) setLoadingCustomers(true);
    try {
      const qs = activeRoute.id ? `?routeId=${encodeURIComponent(activeRoute.id)}` : '';
      const res = await fetch(`/api/vendor/customers${qs}`, { cache: 'no-store' });
      const data = await res.json();
      if (data.customers) setCustomers(data.customers);
    } catch (e) {
      console.error(e);
    } finally {
      setLoadingCustomers(false);
    }
  }, [activeRoute.id]);

  const refreshOfflineCount = useCallback(async () => {
    const queued = await getQueuedVoiceCommands('vendor');
    setOfflinePendingCount(queued.length);
  }, []);

  const syncOfflineQueue = useCallback(async () => {
    setSyncingOffline(true);
    try {
      const { synced } = await flushVoiceQueue('vendor');
      await refreshOfflineCount();
      if (synced > 0) {
        playSuccessChime();
        setToastMessage(`Synced ${synced} offline route log${synced === 1 ? '' : 's'}!`);
        await fetchCustomers(false);
      }
    } finally {
      setSyncingOffline(false);
    }
  }, [fetchCustomers, refreshOfflineCount]);

  useEffect(() => {
    setVendorBatchNotice(null);
    setAddedCustomerNotice(null);
    setQueryAnswer(null);
    setVoiceAlert(null);
    fetchCustomers(true);
    refreshOfflineCount();
  }, [activeRoute.id, fetchCustomers, refreshOfflineCount]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onOnline = () => {
      void syncOfflineQueue();
    };
    const onDataUpdated = () => {
      void fetchCustomers(false);
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('rozhisaab:data-updated', onDataUpdated);
    if (navigator.onLine) {
      void syncOfflineQueue();
    }
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('rozhisaab:data-updated', onDataUpdated);
    };
  }, [syncOfflineQueue, fetchCustomers]);

  const handleTranscript = async (transcript: string, intentHint?: string) => {
    if (!transcript.trim()) return;
    setIsProcessing(true);
    setVendorBatchNotice(null);
    setAddedCustomerNotice(null);
    setQueryAnswer(null);
    setVoiceAlert(null);

    const payload = {
      transcript,
      intentHint,
      date: selectedDate,
      routeId: activeRoute.id || undefined,
    };

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      await enqueueVoiceCommand({
        scope: 'vendor',
        endpoint: '/api/vendor/voice',
        payload,
        transcript,
      });
      await refreshOfflineCount();
      setToastMessage('Route delivery queued offline — will auto-sync when signal returns.');
      setIsProcessing(false);
      return;
    }

    try {
      const res = await fetch('/api/vendor/voice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();

      if (data.error || !data.success) {
        playWarningChime();
        if (data.spokenResponseHindi) speakHindi(data.spokenResponseHindi);
        setVoiceAlert({
          type: 'warning',
          title: 'Route log not updated',
          reason: data.reason || 'Flat number or customer did not match this route.',
          rawTranscript: transcript,
          suggestion: data.suggestion || 'Try saying: "Flat 402 dedh litre, Flat 501 do litre, Flat 104 chhutti".',
        });
        return;
      }

      if (data.intent === 'undo_last') {
        setUndoToken(null);
        if (data.undo) {
          playUndoChime();
          setToastMessage(data.message);
          speakHindi(data.spokenResponseHindi);
          await fetchCustomers(false);
        } else {
          playWarningChime();
          setToastMessage(data.message);
          speakHindi(data.spokenResponseHindi);
        }
        return;
      }

      if (data.intent === 'query_hisaab') {
        playSuccessChime();
        speakHindi(data.spokenResponseHindi);
        if (data.queryAnswer) setQueryAnswer(data.queryAnswer);
        return;
      }

      if (data.intent === 'add_customer') {
        playSuccessChime();
        speakHindi(data.spokenResponseHindi);
        setAddedCustomerNotice(data.savedCustomer || data.newCustomer);
        await fetchCustomers(false);
        return;
      }

      if (data.intent === 'vendor_delivery' && data.updatedCustomers) {
        playSuccessChime();
        speakHindi(data.spokenResponseHindi);
        setVendorBatchNotice(data.updatedCustomers);
        if (data.batchId) {
          setUndoToken({ type: 'batch', value: data.batchId });
          setToastMessage(data.spokenResponseHindi);
        }
        if (Array.isArray(data.unmatchedTargets) && data.unmatchedTargets.length > 0) {
          setVoiceAlert({
            type: 'warning',
            title: 'Some flats were not found',
            reason: `${data.unmatchedTargets.join(', ')} not found on ${activeRoute.name}.`,
            rawTranscript: transcript,
            suggestion: 'Matched flats were updated. Use "Add Flat" to add missing flats to this route.',
          });
        }
        await fetchCustomers(false);
      }
    } catch (err) {
      console.error('Vendor voice error:', err);
      await enqueueVoiceCommand({
        scope: 'vendor',
        endpoint: '/api/vendor/voice',
        payload,
        transcript,
      });
      await refreshOfflineCount();
      setToastMessage('Network unreachable — route delivery queued offline for auto-sync.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleBulkDeliver = async () => {
    setBulkBusy(true);
    setVendorBatchNotice(null);
    setVoiceAlert(null);
    try {
      const res = await fetch('/api/vendor/customers/bulk-deliver', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          date: selectedDate,
          routeId: activeRoute.id || undefined,
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        if (data.count > 0) {
          playSuccessChime();
          speakHindi(`Route ke ${data.count} flats ki delivery note ho gayi!`);
          setUndoToken(data.batchId ? { type: 'batch', value: data.batchId } : null);
          setToastMessage(data.message);
          setVendorBatchNotice(data.updatedCustomers || null);
          await fetchCustomers(false);
        } else {
          playWarningChime();
          setToastMessage(data.message || 'All regular flats already logged for this date.');
        }
      }
    } catch (err) {
      console.error('Bulk deliver error:', err);
      setToastMessage('Network error during bulk route delivery.');
    } finally {
      setBulkBusy(false);
    }
  };

  const handleQuickFeedback = (
    message: string,
    undo?: { customerId: string; deliveryId: string }
  ) => {
    setToastMessage(message);
    setUndoToken(undo ? { type: 'delivery', customerId: undo.customerId, deliveryId: undo.deliveryId } : null);
  };

  const handleUndo = async () => {
    const token = undoToken;
    setUndoToken(null);
    setToastMessage(null);
    if (!token) return;

    if (token.type === 'delivery') {
      try {
        await fetch('/api/vendor/customers', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            customerId: token.customerId,
            deleteDeliveryId: token.deliveryId,
          }),
        });
        playUndoChime();
        setToastMessage('Delivery undone.');
        await fetchCustomers(false);
      } catch (e) {
        console.error(e);
      }
      return;
    }

    await handleTranscript('cancel karo');
  };

  const undoId = undoToken ? (undoToken.type === 'batch' ? undoToken.value : undoToken.deliveryId) : null;

  return (
    <>
      {offlinePendingCount > 0 && (
        <div className="mb-4 bg-amber-50 border border-amber-200 rounded-2xl px-4 py-3 flex items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 text-amber-950 font-bold">
            <WifiOff className="w-4 h-4 text-amber-600 flex-shrink-0" />
            <span>
              {offlinePendingCount} offline route log{offlinePendingCount === 1 ? '' : 's'} queued locally
            </span>
          </div>
          <button
            onClick={() => syncOfflineQueue()}
            disabled={syncingOffline}
            className="bg-amber-600 hover:bg-amber-700 text-white font-bold px-3 py-1.5 rounded-xl flex items-center gap-1 transition-all disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncingOffline ? 'animate-spin' : ''}`} />
            <span>{syncingOffline ? 'Syncing...' : 'Sync Now'}</span>
          </button>
        </div>
      )}

      <VoiceAlertBanner
        alert={voiceAlert}
        onDismiss={() => setVoiceAlert(null)}
        onRetry={() => {
          setVoiceAlert(null);
          speakHindi('Boliye, sun raha hoon');
        }}
        onManualOpen={() => {
          setVoiceAlert(null);
          setAddFlatSignal((n) => n + 1);
        }}
        manualLabel="Add New Flat"
      />

      <VendorDashboard
        businessName={business.businessName}
        vendorCategory={business.category}
        routeName={activeRoute.name}
        merchantUpiPhone={business.upiPhone}
        merchantRate={business.unitRate}
        customers={customers}
        loadingCustomers={loadingCustomers}
        selectedDate={selectedDate}
        onSelectDate={setSelectedDate}
        isProcessing={isProcessing}
        bulkBusy={bulkBusy}
        vendorBatchNotice={vendorBatchNotice}
        addedCustomerNotice={addedCustomerNotice}
        queryAnswer={queryAnswer}
        addFlatSignal={addFlatSignal}
        onTranscript={handleTranscript}
        onBulkDeliver={handleBulkDeliver}
        onQuickFeedback={handleQuickFeedback}
        onRefreshCustomers={() => fetchCustomers(false)}
        onOpenOnboarding={() => router.push('/vendor/settings')}
      />

      {toastMessage && (
        <UndoToast
          message={toastMessage}
          entryId={undoId}
          onUndo={undoId ? handleUndo : undefined}
          onDismiss={() => {
            setToastMessage(null);
            setUndoToken(null);
          }}
          durationSeconds={6}
        />
      )}
    </>
  );
}

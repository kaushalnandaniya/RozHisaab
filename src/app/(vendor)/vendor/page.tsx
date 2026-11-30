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
import confetti from 'canvas-confetti';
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
}

interface Customer {
  id: string;
  flatNumber: string;
  customerName: string;
  phone?: string;
  dailyQuantity: number;
  pendingBalance: number;
  deliveries?: CustomerDelivery[];
}

export default function VendorHomePage() {
  const router = useRouter();
  const { business, activeRoute } = useVendor();

  const [customers, setCustomers] = useState<Customer[]>([]);
  const [selectedDate, setSelectedDate] = useState<string>(() => todayISO());
  const [isProcessing, setIsProcessing] = useState(false);
  const [bulkBusy, setBulkBusy] = useState(false);

  const [vendorBatchNotice, setVendorBatchNotice] = useState<any[] | null>(null);
  const [addedCustomerNotice, setAddedCustomerNotice] = useState<any | null>(null);
  const [queryAnswer, setQueryAnswer] = useState<{ title: string; summary: string } | null>(null);
  const [voiceAlert, setVoiceAlert] = useState<VoiceAlert | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [undoBatchId, setUndoBatchId] = useState<string | null>(null);
  const [addFlatSignal, setAddFlatSignal] = useState(0);
  const [offlinePendingCount, setOfflinePendingCount] = useState(0);
  const [syncingOffline, setSyncingOffline] = useState(false);

  const fetchCustomers = useCallback(async () => {
    try {
      const qs = activeRoute.id ? `?routeId=${encodeURIComponent(activeRoute.id)}` : '';
      const res = await fetch(`/api/vendor/customers${qs}`, { cache: 'no-store' });
      const data = await res.json();
      if (data.customers) setCustomers(data.customers);
    } catch (e) {
      console.error(e);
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
        setToastMessage(`Synced ${synced} offline route voice log${synced === 1 ? '' : 's'}!`);
        await fetchCustomers();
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
    fetchCustomers();
    refreshOfflineCount();
  }, [activeRoute.id, fetchCustomers, refreshOfflineCount]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onOnline = () => {
      void syncOfflineQueue();
    };
    window.addEventListener('online', onOnline);
    if (navigator.onLine) {
      void syncOfflineQueue();
    }
    return () => window.removeEventListener('online', onOnline);
  }, [syncOfflineQueue]);

  // Dedicated /api/vendor/voice endpoint (zero household code paths!)
  const handleTranscript = async (transcript: string) => {
    if (!transcript.trim()) return;
    setIsProcessing(true);
    setVendorBatchNotice(null);
    setAddedCustomerNotice(null);
    setQueryAnswer(null);
    setVoiceAlert(null);

    const payload = {
      transcript,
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
          title: 'Route Hisaab Update Nahi Hua',
          reason: data.reason || 'Flat number ya customer match nahi hua.',
          rawTranscript: transcript,
          suggestion: data.suggestion || 'Kripya flat number ya customer ka naam saaf boliye (jaise Flat 402 dedh litre).',
        });
        return;
      }

      if (data.intent === 'undo_last') {
        if (data.undo) {
          playUndoChime();
          setToastMessage(`↩️ ${data.message}`);
          speakHindi(data.spokenResponseHindi);
          await fetchCustomers();
        } else {
          playWarningChime();
          setToastMessage(`⚠️ ${data.message}`);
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
        confetti({ particleCount: 45, spread: 70, origin: { y: 0.8 } });
        speakHindi(data.spokenResponseHindi);
        setAddedCustomerNotice(data.savedCustomer || data.newCustomer);
        await fetchCustomers();
        return;
      }

      if (data.intent === 'vendor_delivery' && data.updatedCustomers) {
        playSuccessChime();
        confetti({ particleCount: 45, spread: 70, origin: { y: 0.8 } });
        speakHindi(data.spokenResponseHindi);
        setVendorBatchNotice(data.updatedCustomers);
        if (data.batchId) {
          setUndoBatchId(data.batchId);
          setToastMessage(data.spokenResponseHindi);
        }
        if (Array.isArray(data.unmatchedTargets) && data.unmatchedTargets.length > 0) {
          setVoiceAlert({
            type: 'warning',
            title: 'Kuch Flats Match Nahi Hue',
            reason: `${data.unmatchedTargets.join(', ')} aapke route (${activeRoute.name}) mein nahi mile.`,
            rawTranscript: transcript,
            suggestion: 'Baaki matched flats update ho gaye hain. Naya flat add karne ke liye "Add Flat" use karein.',
          });
        }
        await fetchCustomers();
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
          confetti({ particleCount: 55, spread: 75, origin: { y: 0.8 } });
          speakHindi(`Route ke ${data.count} flats ki delivery note ho gayi!`);
          setUndoBatchId(data.batchId || null);
          setToastMessage(data.message);
          setVendorBatchNotice(data.updatedCustomers || null);
          await fetchCustomers();
        } else {
          playWarningChime();
          setToastMessage(data.message || 'All regular flats already logged for this date.');
        }
      }
    } catch (err) {
      console.error('Bulk deliver error:', err);
    } finally {
      setBulkBusy(false);
    }
  };

  const handleUndoBatch = async () => {
    setUndoBatchId(null);
    setToastMessage(null);
    await handleTranscript('cancel karo');
  };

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
        manualLabel="Naya Flat Add Karein"
      />

      <VendorDashboard
        businessName={business.businessName}
        vendorCategory={business.category}
        routeName={activeRoute.name}
        merchantUpiPhone={business.upiPhone}
        merchantRate={business.unitRate}
        customers={customers}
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
        onRefreshCustomers={fetchCustomers}
        onOpenOnboarding={() => router.push('/vendor/settings')}
      />

      {toastMessage && (
        <UndoToast
          message={toastMessage}
          entryId={undoBatchId}
          onUndo={undoBatchId ? handleUndoBatch : undefined}
          onDismiss={() => {
            setToastMessage(null);
            setUndoBatchId(null);
          }}
          durationSeconds={6}
        />
      )}
    </>
  );
}

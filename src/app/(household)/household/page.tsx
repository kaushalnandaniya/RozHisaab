'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import HouseholdDashboard, {
  VendorConfirmationItem,
  HouseholdQuickLogPayload
} from '@/components/HouseholdDashboard';
import VoiceAlertBanner, { VoiceAlert } from '@/components/VoiceAlertBanner';
import UndoToast from '@/components/UndoToast';
import { useHousehold } from '@/components/household/HouseholdContext';
import { speakHindi } from '@/lib/tts';
import { playSuccessChime, playWarningChime, playUndoChime } from '@/lib/chime';
import { todayISO } from '@/lib/dates';
import { enqueueVoiceCommand, flushVoiceQueue, getQueuedVoiceCommands } from '@/lib/offline-queue';
import confetti from 'canvas-confetti';
import { X, WifiOff, RefreshCw } from 'lucide-react';

interface Entry {
  id: string;
  vendorId: string;
  quantity: number;
  unit: string;
  action: string;
  amountCalculated: number;
  metadata?: string;
  loggedBy?: string;
  createdAt: string;
  vendor: {
    displayName: string;
    icon?: string;
    color?: string;
    category: string;
  };
}

interface Vendor {
  id: string;
  displayName: string;
  category: string;
  unit: string;
  unitRate: number;
  icon?: string;
  jarDepositBalance?: number;
}

export default function HouseholdHomePage() {
  const router = useRouter();
  const { household, activeMember } = useHousehold();

  const [entries, setEntries] = useState<Entry[]>([]);
  const [vendors, setVendors] = useState<Vendor[]>([]);
  const [confirmations, setConfirmations] = useState<VendorConfirmationItem[]>([]);
  const [confirmBusyId, setConfirmBusyId] = useState<string | null>(null);
  const [quickLogBusyId, setQuickLogBusyId] = useState<string | null>(null);
  const [totalToday, setTotalToday] = useState(0);
  const [selectedDate, setSelectedDate] = useState<string>(() => todayISO());

  const [isProcessing, setIsProcessing] = useState(false);
  const [queryAnswer, setQueryAnswer] = useState<{ title: string; summary: string } | null>(null);
  const [addedVendorNotice, setAddedVendorNotice] = useState<any | null>(null);
  const [voiceAlert, setVoiceAlert] = useState<VoiceAlert | null>(null);

  // Atomic batchId (from voice) OR single entryId (from manual) for UndoToast
  const [undoToken, setUndoToken] = useState<{ type: 'batch' | 'id'; value: string } | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [offlinePendingCount, setOfflinePendingCount] = useState(0);
  const [syncingOffline, setSyncingOffline] = useState(false);

  // Manual entry modal (Household ONLY)
  const [showManualModal, setShowManualModal] = useState(false);
  const [manualVendorId, setManualVendorId] = useState('');
  const [manualQty, setManualQty] = useState('1');
  const [manualAction, setManualAction] = useState('received');

  const fetchVendors = useCallback(async () => {
    try {
      const res = await fetch('/api/household/vendors', { cache: 'no-store' });
      const data = await res.json();
      if (data.vendors) {
        setVendors(data.vendors);
        setManualVendorId((prev) => prev || (data.vendors[0]?.id ?? ''));
      }
    } catch (e) {
      console.error(e);
    }
  }, []);

  const fetchEntries = useCallback(async (dateStr: string) => {
    try {
      const res = await fetch(`/api/household/entries?date=${dateStr}`, { cache: 'no-store' });
      const data = await res.json();
      if (data.entries) {
        setEntries(data.entries);
        const sum = data.entries.reduce(
          (acc: number, curr: Entry) => (curr.action === 'advance' ? acc : acc + (curr.amountCalculated || 0)),
          0
        );
        setTotalToday(sum);
      }
    } catch (err) {
      console.error(err);
    }
  }, []);

  const fetchConfirmations = useCallback(async () => {
    try {
      const res = await fetch('/api/household/confirmations', { cache: 'no-store' });
      const data = await res.json();
      if (Array.isArray(data.confirmations)) {
        setConfirmations(data.confirmations);
      }
    } catch (err) {
      console.error(err);
    }
  }, []);

  const refreshOfflineCount = useCallback(async () => {
    const queued = await getQueuedVoiceCommands('household');
    setOfflinePendingCount(queued.length);
  }, []);

  const syncOfflineQueue = useCallback(async () => {
    setSyncingOffline(true);
    try {
      const { synced } = await flushVoiceQueue('household');
      await refreshOfflineCount();
      if (synced > 0) {
        playSuccessChime();
        setToastMessage(`Synced ${synced} offline voice entr${synced === 1 ? 'y' : 'ies'} to your ledger!`);
        await Promise.all([fetchEntries(selectedDate), fetchVendors(), fetchConfirmations()]);
      }
    } finally {
      setSyncingOffline(false);
    }
  }, [fetchEntries, fetchVendors, fetchConfirmations, refreshOfflineCount, selectedDate]);

  useEffect(() => {
    fetchVendors();
    fetchEntries(selectedDate);
    fetchConfirmations();
    refreshOfflineCount();
  }, [household.id, selectedDate, fetchVendors, fetchEntries, fetchConfirmations, refreshOfflineCount]);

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

  const handleConfirmDecision = async (
    deliveryId: string,
    decision: 'confirm' | 'dispute',
    disputeNote?: string
  ) => {
    setConfirmBusyId(deliveryId);
    try {
      const res = await fetch('/api/household/confirmations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ deliveryId, decision, disputeNote }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        if (decision === 'confirm') {
          playSuccessChime();
          confetti({ particleCount: 30, spread: 55, origin: { y: 0.8 } });
          setToastMessage('Vendor delivery confirmed & auto-logged to your household ledger!');
        } else {
          playWarningChime();
          setToastMessage('Dispute flag sent to vendor.');
        }
        await Promise.all([fetchConfirmations(), fetchEntries(selectedDate), fetchVendors()]);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setConfirmBusyId(null);
    }
  };

  const handleQuickLog = async ({ vendor, quantity, action, emptyReturned }: HouseholdQuickLogPayload) => {
    setQuickLogBusyId(vendor.id);
    try {
      const res = await fetch('/api/household/entries', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          vendorId: vendor.id,
          vendorCategory: vendor.category,
          vendorName: vendor.displayName,
          quantity,
          unit: vendor.unit,
          action,
          emptyReturned,
          entryDate: selectedDate,
          loggedBy: activeMember.name,
          rawTranscript: 'Quick 1-tap log',
        }),
      });
      const data = await res.json();
      if (res.ok && data.entry?.id) {
        playSuccessChime();
        setUndoToken({ type: 'id', value: data.entry.id });
        const summaryLabel =
          action === 'absent'
            ? `${vendor.displayName} marked on leave`
            : action === 'skipped'
            ? `${vendor.displayName} marked skipped`
            : action === 'returned'
            ? `Returned ${emptyReturned || 1} empty jar to ${vendor.displayName}`
            : `Logged ${quantity} ${vendor.unit} — ${vendor.displayName}`;
        setToastMessage(summaryLabel);
        await Promise.all([fetchEntries(selectedDate), fetchVendors()]);
      }
    } catch (err) {
      console.error('Quick log error:', err);
    } finally {
      setQuickLogBusyId(null);
    }
  };

  // Single atomic call to /api/household/voice (persists multi-item logs server-side with shared batchId!)
  const handleTranscript = async (transcript: string) => {
    if (!transcript.trim()) return;
    setIsProcessing(true);
    setQueryAnswer(null);
    setAddedVendorNotice(null);
    setVoiceAlert(null);

    const payload = {
      transcript,
      date: selectedDate,
      loggedBy: activeMember.name,
    };

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      await enqueueVoiceCommand({
        scope: 'household',
        endpoint: '/api/household/voice',
        payload,
        transcript,
      });
      await refreshOfflineCount();
      setToastMessage('Saved offline — will auto-sync as soon as internet returns.');
      setIsProcessing(false);
      return;
    }

    try {
      const res = await fetch('/api/household/voice', {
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
          title: 'Hisaab Update Nahi Hua',
          reason: data.reason || 'Aapki aawaaz mein koi doorstep service samajh nahi aayi.',
          rawTranscript: transcript,
          suggestion: data.suggestion || 'Boliye: "Aaj doodh dedh litre liya aur 2 water can aaye" ya "Didi aaj chhutti pe hain".',
        });
        return;
      }

      if (data.intent === 'undo_last') {
        setUndoToken(null);
        if (data.undo) {
          playUndoChime();
          setToastMessage(`↩️ ${data.message}`);
          speakHindi(data.spokenResponseHindi);
          await Promise.all([fetchEntries(selectedDate), fetchVendors()]);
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

      if (data.intent === 'add_vendor') {
        playSuccessChime();
        confetti({ particleCount: 40, spread: 70, origin: { y: 0.8 } });
        speakHindi(data.spokenResponseHindi);
        setAddedVendorNotice(data.savedVendor || data.newVendor);
        await fetchVendors();
        return;
      }

      if (data.intent === 'log_entry') {
        playSuccessChime();
        speakHindi(data.spokenResponseHindi);
        confetti({ particleCount: 35, spread: 60, origin: { y: 0.85 } });

        if (data.batchId) {
          setUndoToken({ type: 'batch', value: data.batchId });
          setToastMessage(data.spokenResponseHindi);
        }
        await Promise.all([fetchEntries(selectedDate), fetchVendors()]);
      }
    } catch (err) {
      console.error('Household voice error:', err);
      await enqueueVoiceCommand({
        scope: 'household',
        endpoint: '/api/household/voice',
        payload,
        transcript,
      });
      await refreshOfflineCount();
      setToastMessage('Network unreachable — command queued offline for auto-sync.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const vendor = vendors.find((v) => v.id === manualVendorId);
    if (!vendor) return;
    const numericVal = parseFloat(manualQty) || 0;

    try {
      const res = await fetch('/api/household/entries', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          vendorId: vendor.id,
          vendorCategory: vendor.category,
          vendorName: vendor.displayName,
          quantity: manualAction === 'absent' ? 0 : manualAction === 'advance' ? 1 : numericVal || 1,
          advanceAmount: manualAction === 'advance' ? numericVal : undefined,
          unit: manualAction === 'advance' ? 'rupees' : vendor.unit,
          action: manualAction,
          entryDate: selectedDate,
          loggedBy: activeMember.name,
          rawTranscript: 'Manual entry',
        }),
      });
      const data = await res.json();
      if (data.entry?.id) {
        setUndoToken({ type: 'id', value: data.entry.id });
        setToastMessage(`${vendor.displayName} entry save ho gayi!`);
      }
      playSuccessChime();
      setShowManualModal(false);
      await Promise.all([fetchEntries(selectedDate), fetchVendors()]);
    } catch (err) {
      console.error(err);
    }
  };

  const handleUndo = async () => {
    if (!undoToken) return;
    try {
      const qs =
        undoToken.type === 'batch'
          ? `batchId=${encodeURIComponent(undoToken.value)}`
          : `id=${encodeURIComponent(undoToken.value)}`;
      await fetch(`/api/household/entries?${qs}`, { method: 'DELETE' });
      setUndoToken(null);
      setToastMessage(null);
      playUndoChime();
      speakHindi('Entry wapas le li gayi');
      await Promise.all([fetchEntries(selectedDate), fetchVendors()]);
    } catch (err) {
      console.error(err);
    }
  };

  const handleDeleteEntry = async (id: string) => {
    try {
      await fetch(`/api/household/entries?id=${id}`, { method: 'DELETE' });
      speakHindi('Entry hata di gayi');
      await Promise.all([fetchEntries(selectedDate), fetchVendors()]);
    } catch (err) {
      console.error(err);
    }
  };

  return (
    <>
      {offlinePendingCount > 0 && (
        <div className="mb-4 bg-amber-50 border border-amber-200 rounded-2xl px-4 py-3 flex items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 text-amber-950 font-bold">
            <WifiOff className="w-4 h-4 text-amber-600 flex-shrink-0" />
            <span>
              {offlinePendingCount} offline voice command{offlinePendingCount === 1 ? '' : 's'} queued locally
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
          setShowManualModal(true);
        }}
        manualLabel="Manual Entry Add Karein"
      />

      <HouseholdDashboard
        activeMember={activeMember.name}
        householdCode={household.syncCode}
        entries={entries}
        vendors={vendors}
        confirmations={confirmations}
        confirmBusyId={confirmBusyId}
        quickLogBusyId={quickLogBusyId}
        totalToday={totalToday}
        selectedDate={selectedDate}
        isProcessing={isProcessing}
        queryAnswer={queryAnswer}
        addedVendorNotice={addedVendorNotice}
        onTranscript={handleTranscript}
        onSelectDate={setSelectedDate}
        onQuickLog={handleQuickLog}
        onDeleteEntry={handleDeleteEntry}
        onConfirmDecision={handleConfirmDecision}
        onOpenManualModal={(preselectVendorId) => {
          if (preselectVendorId) setManualVendorId(preselectVendorId);
          setShowManualModal(true);
        }}
        onOpenOnboarding={() => router.push('/household/settings')}
      />

      {/* Household Manual Entry Modal */}
      {showManualModal && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-white w-full max-w-sm rounded-3xl p-5 shadow-2xl border border-slate-200">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-bold text-slate-900">Manual Entry Add Karein</h3>
              <button onClick={() => setShowManualModal(false)} className="text-slate-400 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleManualSubmit} className="space-y-3">
              <div>
                <label className="text-xs font-semibold text-slate-500 block mb-1">Vendor Chunein</label>
                <select
                  value={manualVendorId}
                  onChange={(e) => setManualVendorId(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold text-slate-800"
                >
                  {vendors.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.icon} {v.displayName} (₹{v.unitRate}/{v.unit})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-xs font-semibold text-slate-500 block mb-1">
                    {manualAction === 'advance' ? 'Advance Amount (₹)' : 'Quantity'}
                  </label>
                  <input
                    type="number"
                    step={manualAction === 'advance' ? '10' : '0.25'}
                    min="0"
                    disabled={manualAction === 'absent'}
                    value={manualAction === 'absent' ? '0' : manualQty}
                    onChange={(e) => setManualQty(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold text-slate-900 disabled:opacity-50"
                  />
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-500 block mb-1">Action</label>
                  <select
                    value={manualAction}
                    onChange={(e) => {
                      const next = e.target.value;
                      setManualAction(next);
                      if (next === 'advance' && parseFloat(manualQty) < 10) setManualQty('500');
                      if (next !== 'advance' && parseFloat(manualQty) >= 50) setManualQty('1');
                    }}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold text-slate-800"
                  >
                    <option value="received">Liya / Delivered</option>
                    <option value="absent">Chhutti / Absent</option>
                    <option value="given">Diya (Press)</option>
                    <option value="advance">Cash Advance</option>
                  </select>
                </div>
              </div>

              <button
                type="submit"
                className="w-full mt-2 bg-blue-600 hover:bg-blue-700 active:scale-95 text-white font-bold py-2.5 rounded-xl text-xs shadow-md transition-all"
              >
                Hisaab Save Karein ({activeMember.name})
              </button>
            </form>
          </div>
        </div>
      )}

      {toastMessage && (
        <UndoToast
          message={toastMessage}
          entryId={undoToken ? undoToken.value : null}
          onUndo={undoToken ? handleUndo : undefined}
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

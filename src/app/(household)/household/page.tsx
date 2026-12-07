'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import HouseholdDashboard, {
  VendorConfirmationItem,
  HouseholdQuickLogPayload
} from '@/components/HouseholdDashboard';
import EntryEditorModal, { EditableEntry } from '@/components/EntryEditorModal';
import VoiceAlertBanner, { VoiceAlert } from '@/components/VoiceAlertBanner';
import UndoToast from '@/components/UndoToast';
import { useHousehold } from '@/components/household/HouseholdContext';
import { speakHindi } from '@/lib/tts';
import { playSuccessChime, playWarningChime, playUndoChime } from '@/lib/chime';
import { shiftISODate, todayISO } from '@/lib/dates';
import { enqueueVoiceCommand, flushVoiceQueue, getQueuedVoiceCommands } from '@/lib/offline-queue';
import { WifiOff, RefreshCw } from 'lucide-react';

interface Entry {
  id: string;
  vendorId: string;
  entryDate: string;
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
  const [loadingEntries, setLoadingEntries] = useState(true);
  const [canRepeatYesterday, setCanRepeatYesterday] = useState(false);
  const [repeatBusy, setRepeatBusy] = useState(false);

  const [totalToday, setTotalToday] = useState(0);
  const [selectedDate, setSelectedDate] = useState<string>(() => todayISO());

  const [isProcessing, setIsProcessing] = useState(false);
  const [queryAnswer, setQueryAnswer] = useState<{ title: string; summary: string } | null>(null);
  const [addedVendorNotice, setAddedVendorNotice] = useState<any | null>(null);
  const [voiceAlert, setVoiceAlert] = useState<VoiceAlert | null>(null);

  const [undoToken, setUndoToken] = useState<{ type: 'batch' | 'id'; value: string } | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [offlinePendingCount, setOfflinePendingCount] = useState(0);
  const [syncingOffline, setSyncingOffline] = useState(false);

  // Unified Add / Edit Entry Modal state
  const [editorOpen, setEditorOpen] = useState(false);
  const [editorDefaultVendorId, setEditorDefaultVendorId] = useState<string | undefined>(undefined);
  const [editingEntry, setEditingEntry] = useState<EditableEntry | null>(null);

  const fetchVendors = useCallback(async () => {
    try {
      const res = await fetch('/api/household/vendors', { cache: 'no-store' });
      const data = await res.json();
      if (data.vendors) setVendors(data.vendors);
    } catch (e) {
      console.error(e);
    }
  }, []);

  const fetchEntries = useCallback(async (dateStr: string) => {
    setLoadingEntries(true);
    try {
      const prevDate = shiftISODate(dateStr, -1);
      const [res, prevRes] = await Promise.all([
        fetch(`/api/household/entries?date=${dateStr}`, { cache: 'no-store' }),
        fetch(`/api/household/entries?date=${prevDate}`, { cache: 'no-store' }),
      ]);
      const data = await res.json();
      if (data.entries) {
        setEntries(data.entries);
        const sum = data.entries.reduce(
          (acc: number, curr: Entry) => (curr.action === 'advance' ? acc : acc + (curr.amountCalculated || 0)),
          0
        );
        setTotalToday(sum);
      }
      const prevData = await prevRes.json();
      const hasRepeatable = Array.isArray(prevData.entries)
        ? prevData.entries.some((e: Entry) => e.action === 'received' || e.action === 'given')
        : false;
      setCanRepeatYesterday(hasRepeatable);
    } catch (err) {
      console.error(err);
    } finally {
      setLoadingEntries(false);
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
    const onDataUpdated = () => {
      void Promise.all([fetchEntries(selectedDate), fetchVendors(), fetchConfirmations()]);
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
  }, [syncOfflineQueue, fetchEntries, fetchVendors, fetchConfirmations, selectedDate]);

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
          setUndoToken(data.entry?.id ? { type: 'id', value: data.entry.id } : null);
          setToastMessage('Vendor delivery confirmed & logged to your household ledger.');
        } else {
          playWarningChime();
          setUndoToken(null);
          setToastMessage('Dispute note sent to vendor.');
        }
        await Promise.all([fetchConfirmations(), fetchEntries(selectedDate), fetchVendors()]);
      }
    } catch (err) {
      console.error(err);
      setToastMessage('Network error updating confirmation.');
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
      } else {
        playWarningChime();
        setToastMessage(data.error || 'Could not log entry.');
      }
    } catch (err) {
      console.error('Quick log error:', err);
      playWarningChime();
      setToastMessage('Network error while saving entry.');
    } finally {
      setQuickLogBusyId(null);
    }
  };

  const handleRepeatYesterday = async () => {
    setRepeatBusy(true);
    try {
      const sourceDate = shiftISODate(selectedDate, -1);
      const res = await fetch('/api/household/entries', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'repeat_date',
          sourceDate,
          entryDate: selectedDate,
          loggedBy: activeMember.name,
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        playSuccessChime();
        if (data.batchId) setUndoToken({ type: 'batch', value: data.batchId });
        setToastMessage(`Repeated ${data.count} regular deliver${data.count === 1 ? 'y' : 'ies'} from previous day.`);
        await Promise.all([fetchEntries(selectedDate), fetchVendors()]);
      } else {
        playWarningChime();
        setToastMessage(data.error || 'Nothing to repeat from previous day.');
      }
    } catch (err) {
      console.error(err);
      setToastMessage('Network error repeating deliveries.');
    } finally {
      setRepeatBusy(false);
    }
  };

  const handleTranscript = async (transcript: string, intentHint?: string) => {
    if (!transcript.trim()) return;
    setIsProcessing(true);
    setQueryAnswer(null);
    setAddedVendorNotice(null);
    setVoiceAlert(null);

    const payload = {
      transcript,
      intentHint,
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
      setToastMessage('Saved offline — will auto-sync when internet returns.');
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
          title: 'Could not update ledger',
          reason: data.reason || 'No doorstep service was recognized in your command.',
          rawTranscript: transcript,
          suggestion: data.suggestion || 'Try: "Aaj doodh dedh litre liya aur 2 water can aaye" or "Didi aaj chhutti pe hain".',
        });
        return;
      }

      if (data.intent === 'undo_last') {
        setUndoToken(null);
        if (data.undo) {
          playUndoChime();
          setToastMessage(data.message);
          speakHindi(data.spokenResponseHindi);
          await Promise.all([fetchEntries(selectedDate), fetchVendors()]);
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

      if (data.intent === 'add_vendor') {
        playSuccessChime();
        speakHindi(data.spokenResponseHindi);
        setAddedVendorNotice(data.savedVendor || data.newVendor);
        await fetchVendors();
        return;
      }

      if (data.intent === 'log_entry') {
        playSuccessChime();
        speakHindi(data.spokenResponseHindi);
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

  const handleSaveEntry = async (payload: {
    id?: string;
    vendorId: string;
    vendorCategory: string;
    vendorName: string;
    entryDate: string;
    quantity: number;
    unit: string;
    action: string;
    emptyReturned?: number;
    advanceAmount?: number;
    notes?: string;
  }) => {
    const isEdit = Boolean(payload.id);
    try {
      const res = await fetch('/api/household/entries', {
        method: isEdit ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...payload,
          loggedBy: activeMember.name,
          rawTranscript: isEdit ? undefined : 'Manual entry',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        return { ok: false, error: data.error || 'Could not save entry.' };
      }

      playSuccessChime();
      if (isEdit) {
        setUndoToken(null);
        setToastMessage(`Updated ${payload.vendorName} entry.`);
      } else if (data.entry?.id) {
        setUndoToken({ type: 'id', value: data.entry.id });
        setToastMessage(`Saved ${payload.vendorName} entry.`);
      }
      await Promise.all([fetchEntries(selectedDate), fetchVendors()]);
      return { ok: true };
    } catch {
      return { ok: false, error: 'Network error while saving entry.' };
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
      setToastMessage('Entry undone.');
      playUndoChime();
      speakHindi('Entry wapas le li gayi');
      await Promise.all([fetchEntries(selectedDate), fetchVendors()]);
    } catch (err) {
      console.error(err);
    }
  };

  const handleDeleteEntry = async (id: string) => {
    try {
      const res = await fetch(`/api/household/entries?id=${id}`, { method: 'DELETE' });
      if (res.ok) {
        playUndoChime();
        setUndoToken(null);
        setToastMessage('Entry deleted.');
        await Promise.all([fetchEntries(selectedDate), fetchVendors()]);
      }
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
          setEditingEntry(null);
          setEditorDefaultVendorId(undefined);
          setEditorOpen(true);
        }}
        manualLabel="Add Entry Manually"
      />

      <HouseholdDashboard
        activeMember={activeMember.name}
        householdName={household.name}
        householdCode={household.syncCode}
        entries={entries}
        vendors={vendors}
        confirmations={confirmations}
        confirmBusyId={confirmBusyId}
        quickLogBusyId={quickLogBusyId}
        loadingEntries={loadingEntries}
        canRepeatYesterday={canRepeatYesterday}
        repeatBusy={repeatBusy}
        totalToday={totalToday}
        selectedDate={selectedDate}
        isProcessing={isProcessing}
        queryAnswer={queryAnswer}
        addedVendorNotice={addedVendorNotice}
        onTranscript={handleTranscript}
        onSelectDate={setSelectedDate}
        onQuickLog={handleQuickLog}
        onRepeatYesterday={handleRepeatYesterday}
        onEditEntry={(entry) => {
          setEditingEntry(entry);
          setEditorDefaultVendorId(entry.vendorId);
          setEditorOpen(true);
        }}
        onDeleteEntry={handleDeleteEntry}
        onConfirmDecision={handleConfirmDecision}
        onOpenManualModal={(preselectVendorId) => {
          setEditingEntry(null);
          setEditorDefaultVendorId(preselectVendorId);
          setEditorOpen(true);
        }}
        onOpenOnboarding={() => router.push('/household/settings')}
        onDataChanged={async () => {
          await Promise.all([fetchEntries(selectedDate), fetchVendors()]);
        }}
      />

      <EntryEditorModal
        isOpen={editorOpen}
        vendors={vendors}
        defaultDate={selectedDate}
        defaultVendorId={editorDefaultVendorId}
        initialEntry={editingEntry}
        activeMemberName={activeMember.name}
        onClose={() => {
          setEditorOpen(false);
          setEditingEntry(null);
        }}
        onSave={handleSaveEntry}
      />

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

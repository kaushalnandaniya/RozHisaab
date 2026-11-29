'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import HouseholdDashboard from '@/components/HouseholdDashboard';
import VoiceAlertBanner, { VoiceAlert } from '@/components/VoiceAlertBanner';
import UndoToast from '@/components/UndoToast';
import { useHousehold } from '@/components/household/HouseholdContext';
import { speakHindi } from '@/lib/tts';
import { playSuccessChime, playWarningChime, playUndoChime } from '@/lib/chime';
import { shiftISODate, todayISO } from '@/lib/dates';
import confetti from 'canvas-confetti';
import { X } from 'lucide-react';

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
  const [totalToday, setTotalToday] = useState(0);
  const [selectedDate, setSelectedDate] = useState<string>(() => todayISO());
  const [dateLabel, setDateLabel] = useState<string>('Aaj');

  const [isProcessing, setIsProcessing] = useState(false);
  const [queryAnswer, setQueryAnswer] = useState<{ title: string; summary: string } | null>(null);
  const [addedVendorNotice, setAddedVendorNotice] = useState<any | null>(null);
  const [voiceAlert, setVoiceAlert] = useState<VoiceAlert | null>(null);

  // Atomic batchId (from voice) OR single entryId (from manual) for UndoToast
  const [undoToken, setUndoToken] = useState<{ type: 'batch' | 'id'; value: string } | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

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

  useEffect(() => {
    fetchVendors();
    fetchEntries(selectedDate);
  }, [household.id, selectedDate, fetchVendors, fetchEntries]);

  const setDateFilter = (type: 'today' | 'yesterday') => {
    const today = todayISO();
    setDateLabel(type === 'yesterday' ? 'Kal' : 'Aaj');
    setSelectedDate(type === 'yesterday' ? shiftISODate(today, -1) : today);
  };

  // Single atomic call to /api/household/voice (persists multi-item logs server-side with shared batchId!)
  const handleTranscript = async (transcript: string) => {
    if (!transcript.trim()) return;
    setIsProcessing(true);
    setQueryAnswer(null);
    setAddedVendorNotice(null);
    setVoiceAlert(null);

    try {
      const res = await fetch('/api/household/voice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          transcript,
          date: selectedDate,
          loggedBy: activeMember.name,
        }),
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
        totalToday={totalToday}
        selectedDate={selectedDate}
        dateLabel={dateLabel}
        isProcessing={isProcessing}
        queryAnswer={queryAnswer}
        addedVendorNotice={addedVendorNotice}
        onTranscript={handleTranscript}
        onDateFilter={setDateFilter}
        onDeleteEntry={handleDeleteEntry}
        onOpenManualModal={() => setShowManualModal(true)}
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

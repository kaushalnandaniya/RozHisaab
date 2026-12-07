'use client';

import React, { useState, useEffect } from 'react';
import { X, Minus, Plus, Calendar, StickyNote, Droplets, IndianRupee } from 'lucide-react';
import { todayISO } from '@/lib/dates';

export interface EditorVendor {
  id: string;
  displayName: string;
  category: string;
  unit: string;
  unitRate: number;
  icon?: string;
}

export interface EditableEntry {
  id: string;
  vendorId: string;
  entryDate: string;
  quantity: number;
  unit: string;
  action: string;
  amountCalculated: number;
  metadata?: string | null;
}

interface EntryEditorModalProps {
  isOpen: boolean;
  vendors: EditorVendor[];
  defaultDate: string;
  defaultVendorId?: string;
  initialEntry?: EditableEntry | null;
  activeMemberName?: string;
  onClose: () => void;
  onSave: (payload: {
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
  }) => Promise<{ ok: boolean; error?: string }>;
}

function parseEntryMeta(raw: string | null | undefined): { emptyReturned: number; notes: string } {
  if (!raw) return { emptyReturned: 0, notes: '' };
  try {
    const obj = JSON.parse(raw);
    return {
      emptyReturned: Number(obj?.emptyReturned) || 0,
      notes: typeof obj?.notes === 'string' ? obj.notes : '',
    };
  } catch {
    return { emptyReturned: 0, notes: '' };
  }
}

export default function EntryEditorModal({
  isOpen,
  vendors,
  defaultDate,
  defaultVendorId,
  initialEntry = null,
  activeMemberName,
  onClose,
  onSave,
}: EntryEditorModalProps) {
  const isEditing = Boolean(initialEntry);

  const [vendorId, setVendorId] = useState('');
  const [action, setAction] = useState('received');
  const [qtyStr, setQtyStr] = useState('1');
  const [emptyReturned, setEmptyReturned] = useState(0);
  const [entryDate, setEntryDate] = useState(defaultDate);
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    if (initialEntry) {
      const meta = parseEntryMeta(initialEntry.metadata);
      setVendorId(initialEntry.vendorId);
      setAction(initialEntry.action || 'received');
      setQtyStr(
        initialEntry.action === 'advance'
          ? String(initialEntry.amountCalculated || 500)
          : String(initialEntry.quantity ?? 1)
      );
      setEmptyReturned(meta.emptyReturned);
      setEntryDate(initialEntry.entryDate || defaultDate);
      setNotes(meta.notes);
    } else {
      const firstId = defaultVendorId || vendors[0]?.id || '';
      const v = vendors.find((x) => x.id === firstId) || vendors[0];
      setVendorId(firstId);
      setAction(v?.category === 'laundry' ? 'given' : 'received');
      setQtyStr(v?.category === 'milk' ? '1.5' : '1');
      setEmptyReturned(0);
      setEntryDate(defaultDate);
      setNotes('');
    }
  }, [isOpen, initialEntry, defaultVendorId, defaultDate, vendors]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const selectedVendor = vendors.find((v) => v.id === vendorId) || vendors[0];
  const isWater = selectedVendor?.category === 'water';
  const isAdvance = action === 'advance';
  const isZeroQtyAction = action === 'absent' || action === 'skipped';
  const isReturnOnly = action === 'returned';

  const stepSize = isAdvance ? 100 : selectedVendor?.category === 'milk' ? 0.5 : 1;
  const numericVal = Math.max(0, parseFloat(qtyStr) || 0);

  const liveAmount = isAdvance
    ? numericVal
    : isZeroQtyAction || isReturnOnly
    ? 0
    : numericVal * (selectedVendor?.unitRate || 0);

  const quickPresets = isAdvance
    ? [200, 500, 1000, 2000]
    : selectedVendor?.category === 'milk'
    ? [0.5, 1, 1.5, 2, 2.5, 3]
    : selectedVendor?.category === 'laundry'
    ? [2, 4, 6, 8, 10]
    : [1, 2, 3, 4];

  const adjustQty = (delta: number) => {
    const next = Math.max(0, Math.round((numericVal + delta) * 100) / 100);
    setQtyStr(String(next));
  };

  const handleVendorPick = (v: EditorVendor) => {
    setVendorId(v.id);
    if (!isEditing) {
      if (v.category === 'laundry' && action === 'received') setAction('given');
      else if (v.category !== 'laundry' && action === 'given') setAction('received');
      if (v.category !== 'water' && action === 'returned') setAction('received');
      if (!isAdvance && !isZeroQtyAction) {
        setQtyStr(v.category === 'milk' ? '1.5' : '1');
      }
    }
  };

  const handleActionPick = (nextAction: string) => {
    setAction(nextAction);
    if (nextAction === 'advance' && numericVal < 50) {
      setQtyStr('500');
    } else if (nextAction !== 'advance' && action === 'advance') {
      setQtyStr(selectedVendor?.category === 'milk' ? '1.5' : '1');
    } else if (nextAction === 'returned') {
      setEmptyReturned((prev) => (prev > 0 ? prev : 1));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedVendor) return;
    if (isAdvance && numericVal <= 0) {
      setError('Please enter an advance amount greater than ₹0.');
      return;
    }
    if (!isZeroQtyAction && !isReturnOnly && !isAdvance && numericVal <= 0) {
      setError('Please enter a quantity greater than 0.');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const result = await onSave({
        id: initialEntry?.id,
        vendorId: selectedVendor.id,
        vendorCategory: selectedVendor.category,
        vendorName: selectedVendor.displayName,
        entryDate,
        quantity: isZeroQtyAction ? 0 : isReturnOnly ? 0 : isAdvance ? 1 : numericVal,
        unit: isAdvance ? 'rupees' : selectedVendor.unit,
        action,
        emptyReturned: isWater ? (isReturnOnly ? Math.max(1, emptyReturned) : emptyReturned) : undefined,
        advanceAmount: isAdvance ? numericVal : undefined,
        notes: notes.trim() || undefined,
      });

      if (result.ok) {
        onClose();
      } else {
        setError(result.error || 'Could not save entry.');
      }
    } finally {
      setSaving(false);
    }
  };

  const actionOptions = [
    { id: selectedVendor?.category === 'laundry' ? 'given' : 'received', label: selectedVendor?.category === 'laundry' ? 'Clothes Given' : 'Delivered' },
    { id: 'absent', label: 'Leave (Chhutti)' },
    { id: 'skipped', label: 'Skipped' },
    { id: 'advance', label: 'Cash Advance' },
    ...(isWater ? [{ id: 'returned', label: 'Return Empty Jars' }] : []),
  ];

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-fade-in"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <div className="bg-white w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 shadow-2xl border border-slate-200 max-h-[92vh] overflow-y-auto animate-modal-pop">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div>
            <h3 className="text-base font-extrabold text-slate-900">
              {isEditing ? 'Edit Delivery Entry' : 'Add Delivery Entry'}
            </h3>
            {activeMemberName && !isEditing && (
              <p className="text-xs text-slate-500">Logging as {activeMemberName}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-xl transition-colors"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {error && (
          <div className="mt-3 rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-700">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          {/* 1. Visual Vendor Chip Picker */}
          <div>
            <label className="text-xs font-bold text-slate-600 block mb-2">Service / Vendor</label>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {vendors.map((v) => {
                const active = v.id === selectedVendor?.id;
                return (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => handleVendorPick(v)}
                    className={`p-2.5 rounded-2xl border text-left transition-all flex items-center gap-2 ${
                      active
                        ? 'border-blue-600 bg-blue-50 ring-2 ring-blue-500/20'
                        : 'border-slate-200 bg-white hover:bg-slate-50'
                    }`}
                  >
                    <span className="text-xl leading-none flex-shrink-0">{v.icon || '📦'}</span>
                    <div className="min-w-0">
                      <span className="text-xs font-bold text-slate-900 block truncate">
                        {v.displayName.split('(')[0].trim()}
                      </span>
                      <span className="text-[10px] text-slate-500 block tabular-nums">
                        ₹{v.unitRate}/{v.unit}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. Action Type Chips */}
          <div>
            <label className="text-xs font-bold text-slate-600 block mb-2">Entry Type</label>
            <div className="flex flex-wrap gap-1.5">
              {actionOptions.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleActionPick(opt.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all ${
                    action === opt.id
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* 3. Tactile Quantity / Advance Stepper */}
          {!isZeroQtyAction && !isReturnOnly && (
            <div className="bg-slate-50 border border-slate-200/80 rounded-2xl p-3.5 space-y-3">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-slate-700">
                  {isAdvance ? 'Cash Advance Amount (₹)' : `Quantity (${selectedVendor?.unit || 'units'})`}
                </label>
                {!isAdvance && selectedVendor && (
                  <span className="text-xs font-semibold text-slate-500 tabular-nums">
                    Rate: ₹{selectedVendor.unitRate}/{selectedVendor.unit}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => adjustQty(-stepSize)}
                  className="w-11 h-11 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-700 active:scale-95 transition-all"
                  aria-label="Decrease"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <input
                  type="number"
                  step={isAdvance ? '10' : '0.25'}
                  min="0"
                  value={qtyStr}
                  onChange={(e) => setQtyStr(e.target.value)}
                  className="flex-1 h-11 text-center text-lg font-extrabold text-slate-900 bg-white border border-slate-200 rounded-xl tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
                />
                <button
                  type="button"
                  onClick={() => adjustQty(stepSize)}
                  className="w-11 h-11 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-700 active:scale-95 transition-all"
                  aria-label="Increase"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {quickPresets.map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setQtyStr(String(p))}
                    className={`px-2.5 py-1 rounded-lg text-xs font-bold tabular-nums transition-all ${
                      numericVal === p
                        ? 'bg-blue-600 text-white'
                        : 'bg-white border border-slate-200 text-slate-700 hover:bg-blue-50 hover:text-blue-700'
                    }`}
                  >
                    {isAdvance ? `₹${p}` : `${p} ${selectedVendor?.unit === 'litres' ? 'L' : selectedVendor?.unit || ''}`}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* 4. Water Empty Jars Returned Stepper */}
          {isWater && !isZeroQtyAction && !isAdvance && (
            <div className="bg-cyan-50/70 border border-cyan-200 rounded-2xl p-3.5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Droplets className="w-4 h-4 text-cyan-700 flex-shrink-0" />
                <div>
                  <span className="text-xs font-bold text-cyan-950 block">Empty Jars Returned</span>
                  <span className="text-[11px] text-cyan-700">Updates home jar balance automatically</span>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setEmptyReturned((v) => Math.max(isReturnOnly ? 1 : 0, v - 1))}
                  className="w-8 h-8 rounded-lg bg-white border border-cyan-200 text-cyan-900 flex items-center justify-center active:scale-95"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <span className="w-8 text-center text-sm font-extrabold text-cyan-950 tabular-nums">
                  {emptyReturned}
                </span>
                <button
                  type="button"
                  onClick={() => setEmptyReturned((v) => v + 1)}
                  className="w-8 h-8 rounded-lg bg-white border border-cyan-200 text-cyan-900 flex items-center justify-center active:scale-95"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* 5. Date & Optional Note */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="font-bold text-slate-600 mb-1 flex items-center gap-1">
                <Calendar className="w-3.5 h-3.5 text-slate-400" />
                <span>Date</span>
              </label>
              <input
                type="date"
                value={entryDate}
                max={todayISO()}
                onChange={(e) => setEntryDate(e.target.value)}
                className="w-full font-semibold text-slate-900 px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white"
              />
            </div>

            <div>
              <label className="font-bold text-slate-600 mb-1 flex items-center gap-1">
                <StickyNote className="w-3.5 h-3.5 text-slate-400" />
                <span>Note (Optional)</span>
              </label>
              <input
                type="text"
                placeholder="e.g. Guests at home"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full font-medium text-slate-900 px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white"
              />
            </div>
          </div>

          {/* Submit CTA with Live Rupee Total */}
          <button
            type="submit"
            disabled={saving}
            className="w-full py-3.5 bg-blue-600 hover:bg-blue-700 active:scale-[0.99] disabled:opacity-50 text-white font-bold text-sm rounded-2xl shadow-sm flex items-center justify-center gap-2 transition-all"
          >
            <span>{saving ? 'Saving...' : isEditing ? 'Update Entry' : 'Save Entry'}</span>
            {liveAmount > 0 && (
              <span className="bg-white/20 px-2.5 py-0.5 rounded-lg text-xs font-extrabold tabular-nums inline-flex items-center">
                {isAdvance ? '-' : ''}
                <IndianRupee className="w-3 h-3" />
                {liveAmount.toFixed(0)}
              </span>
            )}
          </button>
        </form>
      </div>
    </div>
  );
}

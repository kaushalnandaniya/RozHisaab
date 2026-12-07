'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useVendor } from '@/components/vendor/VendorContext';
import {
  Store,
  Building2,
  Phone,
  IndianRupee,
  Save,
  Check,
  Plus,
  Trash2,
  X,
  MessageSquare,
  MapPin,
  Search
} from 'lucide-react';
import { playSuccessChime } from '@/lib/chime';
import { formatQty, tradeMeta } from '@/lib/persona';
import UndoToast from '@/components/UndoToast';

interface Customer {
  id: string;
  flatNumber: string;
  customerName: string;
  phone?: string;
  dailyQuantity: number;
  linkedHouseholdCode?: string | null;
  pendingBalance: number;
}

export default function VendorSettingsPage() {
  const { business, routes, activeRoute, updateVendor, switchRoute } = useVendor();

  const [businessName, setBusinessName] = useState(business.businessName);
  const [vendorCategory, setVendorCategory] = useState(business.category);
  const [routeName, setRouteName] = useState(activeRoute.name);
  const [merchantUpiPhone, setMerchantUpiPhone] = useState(business.upiPhone);
  const [merchantRate, setMerchantRate] = useState(String(business.unitRate));
  const [newRouteInput, setNewRouteInput] = useState('');

  const [customers, setCustomers] = useState<Customer[]>([]);
  const [saved, setSaved] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [confirmDeleteRouteId, setConfirmDeleteRouteId] = useState<string | null>(null);
  const [confirmDeleteFlatId, setConfirmDeleteFlatId] = useState<string | null>(null);
  const [flatSearch, setFlatSearch] = useState('');
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Add Flat modal
  const [showAddFlat, setShowAddFlat] = useState(false);
  const [newFlat, setNewFlat] = useState('');
  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newQty, setNewQty] = useState('1.5');
  const [newSyncCode, setNewSyncCode] = useState('');
  const [addError, setAddError] = useState<string | null>(null);

  useEffect(() => {
    setBusinessName(business.businessName);
    setVendorCategory(business.category);
    setMerchantUpiPhone(business.upiPhone);
    setMerchantRate(String(business.unitRate));
  }, [business]);

  useEffect(() => {
    setRouteName(activeRoute.name);
  }, [activeRoute]);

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

  useEffect(() => {
    fetchCustomers();
  }, [activeRoute.id, fetchCustomers]);

  const trade = tradeMeta(vendorCategory);
  const numericRate = parseFloat(merchantRate) || 0;

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    try {
      await updateVendor({
        businessName: businessName.trim(),
        category: vendorCategory,
        routeName: routeName.trim(),
        upiPhone: merchantUpiPhone.trim(),
        unitRate: parseFloat(merchantRate) || 68,
      });
      playSuccessChime();
      setSaved(true);
      setToastMsg('Business profile saved!');
      setTimeout(() => setSaved(false), 2500);
    } finally {
      setIsSaving(false);
    }
  };

  const handleCreateRoute = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRouteInput.trim()) return;
    await updateVendor({ newRouteName: newRouteInput.trim() });
    playSuccessChime();
    setToastMsg(`Created & switched to route "${newRouteInput.trim()}".`);
    setNewRouteInput('');
  };

  const handleDeleteRoute = async (id: string) => {
    await updateVendor({ deleteRouteId: id });
    playSuccessChime();
    setConfirmDeleteRouteId(null);
    setToastMsg('Delivery route deleted.');
  };

  const handleDeleteFlat = async (id: string) => {
    await fetch(`/api/vendor/customers?id=${id}`, { method: 'DELETE' });
    playSuccessChime();
    setConfirmDeleteFlatId(null);
    setToastMsg('Flat removed from route.');
    await fetchCustomers();
  };

  const handleAddFlatSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFlat.trim()) return;
    setAddError(null);

    const res = await fetch('/api/vendor/customers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        routeId: activeRoute.id || undefined,
        flatNumber: newFlat.trim().toLowerCase().startsWith('flat') ? newFlat.trim() : `Flat ${newFlat.trim()}`,
        customerName: newName.trim() || 'Resident',
        phone: newPhone.trim() || undefined,
        dailyQuantity: parseFloat(newQty) || 0,
        linkedHouseholdCode: newSyncCode.trim().toUpperCase() || undefined,
      }),
    });

    const data = await res.json();
    if (!res.ok) {
      setAddError(data.error || 'Could not add flat.');
      return;
    }

    playSuccessChime();
    setShowAddFlat(false);
    setToastMsg(`Added ${newFlat.trim()} to ${activeRoute.name}.`);
    setNewFlat('');
    setNewName('');
    setNewPhone('');
    setNewSyncCode('');
    await fetchCustomers();
  };

  const sampleQty = trade.quickSteps[Math.min(1, trade.quickSteps.length - 1)];
  const sampleMonthlyTotal = Math.round(sampleQty * 30 * numericRate);
  const samplePreviewMessage = `🙏 *Namaste Gupta Ji*,\n\n*${businessName} - Bill Summary* 📋\n${routeName} • Flat 302\n-----------------------------------\n${trade.icon} *Daily ${trade.item}:* ${formatQty(sampleQty)} ${trade.short}/day (Rate: ₹${merchantRate}/${trade.label})\n💰 *Estimated Monthly:* ₹${sampleMonthlyTotal.toLocaleString('en-IN')}\n\n📲 *Pay via UPI:* upi://pay?pa=${merchantUpiPhone}@upi&pn=${encodeURIComponent(businessName)}&am=${sampleMonthlyTotal}\n\n_Hisaab generated hands-free via RozHisaab_`;

  return (
    <div className="space-y-6 text-slate-900">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900">
            Business Settings &amp; Routes
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            {businessName} • Manage rates, UPI phone, delivery routes, and apartment flats
          </p>
        </div>
        <span className="text-xs font-bold px-3 py-1.5 rounded-xl bg-emerald-50 text-emerald-800 border border-emerald-200 self-start sm:self-auto">
          {trade.icon} ₹{merchantRate}/{trade.label}
        </span>
      </div>

      {/* SECTION 1: Business Profile */}
      <div className="surface-card rounded-3xl p-6 space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <Store className="w-5 h-5 text-emerald-600" />
            <h2 className="text-sm font-black text-slate-900 tracking-tight">Dukan & Vyapar Profile</h2>
          </div>
          <span className="text-xs text-slate-400 font-medium">Rate changes only affect future deliveries</span>
        </div>

        <form onSubmit={handleSaveProfile} className="space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="font-bold text-slate-700 block mb-1">Dukan / Business Ka Naam</label>
              <input
                type="text"
                required
                value={businessName}
                onChange={(e) => setBusinessName(e.target.value)}
                className="w-full font-bold text-slate-900 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50"
              />
            </div>

            <div>
              <label className="font-bold text-slate-700 block mb-1">Trade / Business Category</label>
              <select
                value={vendorCategory}
                onChange={(e) => setVendorCategory(e.target.value)}
                className="w-full font-bold text-slate-900 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50"
              >
                <option value="milk">🥛 Doodhwala (Milk Dairy Route)</option>
                <option value="water">💧 Paani Wala (20L Water Can Agency)</option>
                <option value="laundry">👔 Presswala (Ironing & Laundry)</option>
                <option value="tiffin">🍱 Tiffin Service (Daily Dabba Delivery)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="font-bold text-slate-700 block mb-1">Active Route Name</label>
              <input
                type="text"
                required
                value={routeName}
                onChange={(e) => setRouteName(e.target.value)}
                className="w-full font-bold text-slate-900 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50"
              />
            </div>
            <div>
              <label className="font-bold text-slate-700 block mb-1">Selling Rate (₹ per {trade.label})</label>
              <div className="relative">
                <IndianRupee className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-3" />
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  required
                  value={merchantRate}
                  onChange={(e) => setMerchantRate(e.target.value)}
                  className="w-full font-bold text-slate-900 pl-8 pr-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50"
                />
              </div>
            </div>
            <div>
              <label className="font-bold text-slate-700 block mb-1">UPI Mobile Number</label>
              <div className="relative">
                <Phone className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-3" />
                <input
                  type="tel"
                  required
                  value={merchantUpiPhone}
                  onChange={(e) => setMerchantUpiPhone(e.target.value)}
                  className="w-full font-bold text-slate-900 pl-8 pr-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50"
                />
              </div>
            </div>
          </div>

          <button
            type="submit"
            disabled={isSaving}
            className="bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white font-black text-xs px-5 py-2.5 rounded-xl shadow-md transition-all flex items-center gap-1.5"
          >
            {saved ? <Check className="w-4 h-4" /> : <Save className="w-4 h-4" />}
            <span>{saved ? 'Saved Successfully!' : isSaving ? 'Saving...' : 'Save Business Settings'}</span>
          </button>
        </form>
      </div>

      {/* SECTION 2: Multi-Route Manager */}
      <div className="surface-card rounded-3xl p-6 space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <MapPin className="w-5 h-5 text-emerald-600" />
            <h2 className="text-sm font-black text-slate-900 tracking-tight">
              Delivery Routes / Societies ({routes.length})
            </h2>
          </div>
          <span className="text-xs text-slate-400 font-medium">Each route has an isolated customer book</span>
        </div>

        <div className="flex flex-wrap gap-2">
          {routes.map((r) => (
            <div
              key={r.id}
              className={`inline-flex items-center gap-1.5 rounded-xl border text-xs font-bold ${
                r.id === activeRoute.id
                  ? 'bg-emerald-600 border-emerald-600 text-white shadow-xs'
                  : 'bg-slate-50 border-slate-200 text-slate-700'
              }`}
            >
              <button
                onClick={() => {
                  playSuccessChime();
                  switchRoute(r.id);
                }}
                className="px-3 py-2 flex items-center gap-1.5"
              >
                <span>{r.name}</span>
                <span className={`text-[10px] px-1.5 py-0.5 rounded-md ${
                  r.id === activeRoute.id ? 'bg-white/20 text-white' : 'bg-slate-200 text-slate-600'
                }`}>
                  {r.customerCount ?? 0} flats
                </span>
              </button>
              {routes.length > 1 &&
                (confirmDeleteRouteId === r.id ? (
                  <div className="flex items-center gap-1 pr-2">
                    <button
                      type="button"
                      onClick={() => handleDeleteRoute(r.id)}
                      className="text-[10px] font-bold px-2 py-1 rounded-lg bg-rose-600 text-white"
                    >
                      Delete
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteRouteId(null)}
                      className="text-[10px] font-bold px-1.5 py-1 rounded-lg bg-white/80 text-slate-700"
                    >
                      No
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteRouteId(r.id)}
                    className={`pr-2.5 ${r.id === activeRoute.id ? 'text-white/70 hover:text-white' : 'text-slate-400 hover:text-rose-600'}`}
                    title="Delete route"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                ))}
            </div>
          ))}
        </div>

        <form onSubmit={handleCreateRoute} className="flex gap-2 text-xs max-w-md">
          <input
            type="text"
            placeholder="Add new route (e.g. Shanti Niketan - Tower B)"
            value={newRouteInput}
            onChange={(e) => setNewRouteInput(e.target.value)}
            className="flex-1 font-bold text-slate-900 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50"
          />
          <button type="submit" className="bg-slate-900 hover:bg-slate-800 text-white font-bold px-4 py-2 rounded-xl flex items-center gap-1">
            <Plus className="w-3.5 h-3.5" />
            <span>Add Route</span>
          </button>
        </form>
      </div>

      {/* SECTION 3: Active Route Flats */}
      <div className="surface-card rounded-3xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
          <div>
            <div className="flex items-center gap-2">
              <Building2 className="w-5 h-5 text-emerald-600" />
              <h2 className="text-sm font-black text-slate-900 tracking-tight">
                {activeRoute.name} — Apartment Flats ({customers.length})
              </h2>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
            <div className="relative w-44 sm:w-52">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={flatSearch}
                onChange={(e) => setFlatSearch(e.target.value)}
                placeholder="Search flats..."
                className="w-full pl-8 pr-3 py-2 text-xs font-medium bg-slate-50 border border-slate-200 rounded-xl text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
              />
            </div>

            <button
              onClick={() => {
                setAddError(null);
                setShowAddFlat(true);
              }}
              className="bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white font-bold text-xs px-3.5 py-2 rounded-xl shadow-xs transition-all flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Flat</span>
            </button>
          </div>
        </div>

        <div className="space-y-2">
          {customers
            .filter((c) => {
              const q = flatSearch.trim().toLowerCase();
              return !q || `${c.flatNumber} ${c.customerName} ${c.phone || ''}`.toLowerCase().includes(q);
            })
            .map((c) => (
            <div key={c.id} className="p-3.5 rounded-2xl border border-slate-100 bg-slate-50/70 flex items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-3">
                <span className="font-mono font-black text-xs bg-slate-900 text-white px-2.5 py-1 rounded-xl">
                  {c.flatNumber}
                </span>
                <div>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="font-bold text-slate-900">{c.customerName}</span>
                    {c.linkedHouseholdCode && (
                      <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded-md bg-blue-50 text-blue-700 border border-blue-200">
                        🔗 {c.linkedHouseholdCode}
                      </span>
                    )}
                  </div>
                  <span className="text-[11px] text-slate-400 font-medium">
                    Daily: <strong>{c.dailyQuantity > 0 ? `${formatQty(c.dailyQuantity)} ${trade.short}` : 'On demand'}</strong>
                    {c.phone ? ` • Phone: ${c.phone}` : ''}
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-3">
                <span className="font-black text-emerald-700 bg-emerald-50 border border-emerald-200/60 px-2.5 py-1 rounded-xl">
                  ₹{c.pendingBalance.toFixed(0)} Due
                </span>
                {confirmDeleteFlatId === c.id ? (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => handleDeleteFlat(c.id)}
                      className="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-rose-600 text-white"
                    >
                      Remove
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteFlatId(null)}
                      className="text-[11px] font-bold px-2 py-1 rounded-lg bg-slate-200 text-slate-700"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteFlatId(c.id)}
                    className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-all"
                    title="Remove from Route"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* SECTION 4: WhatsApp Bill Preview */}
      <div className="bg-white border border-slate-200/80 rounded-3xl p-6 shadow-xs space-y-3">
        <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
          <MessageSquare className="w-4 h-4 text-emerald-600" />
          <h3 className="text-xs font-black uppercase tracking-wider text-slate-500">
            Customer WhatsApp Bill Template (Live Preview)
          </h3>
        </div>
        <div className="bg-emerald-50/60 border border-emerald-200/80 rounded-2xl p-4 font-mono text-xs text-slate-800 whitespace-pre-line shadow-inner">
          {samplePreviewMessage}
        </div>
      </div>

      {/* Add Flat Modal */}
      {showAddFlat && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setShowAddFlat(false);
          }}
        >
          <div className="bg-white w-full max-w-sm rounded-3xl p-5 shadow-2xl border border-slate-200 text-xs text-slate-900 animate-modal-pop">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-black text-slate-900">Add Flat to {activeRoute.name}</h3>
              <button onClick={() => setShowAddFlat(false)} className="text-slate-400 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>
            {addError && (
              <div className="mb-3 rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-700">
                {addError}
              </div>
            )}
            <form onSubmit={handleAddFlatSubmit} className="space-y-3">
              <div>
                <label className="font-bold text-slate-700 block mb-1">Flat Number</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Flat 602"
                  value={newFlat}
                  onChange={(e) => setNewFlat(e.target.value)}
                  className="w-full font-bold text-slate-900 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50"
                />
              </div>
              <div>
                <label className="font-bold text-slate-700 block mb-1">Resident / Customer Name</label>
                <input
                  type="text"
                  placeholder="e.g. Agarwal Ji"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  className="w-full font-bold text-slate-900 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50"
                />
              </div>
              <div>
                <label className="font-bold text-slate-700 block mb-1">Phone Number (WhatsApp)</label>
                <input
                  type="tel"
                  placeholder="Optional 10-digit number"
                  value={newPhone}
                  onChange={(e) => setNewPhone(e.target.value)}
                  className="w-full font-bold text-slate-900 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50"
                />
              </div>
              <div>
                <label className="font-bold text-slate-700 block mb-1">Daily Regular Quantity ({trade.unit})</label>
                <input
                  type="number"
                  step="0.25"
                  min="0"
                  value={newQty}
                  onChange={(e) => setNewQty(e.target.value)}
                  className="w-full font-bold text-slate-900 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50"
                />
              </div>
              <div>
                <label className="font-bold text-slate-700 block mb-1">
                  Household Sync Code <span className="text-slate-400 font-normal">(Optional 2-sided link)</span>
                </label>
                <input
                  type="text"
                  placeholder="e.g. SHARMA-402"
                  value={newSyncCode}
                  onChange={(e) => setNewSyncCode(e.target.value.toUpperCase())}
                  className="w-full font-mono font-bold uppercase text-slate-900 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50"
                />
              </div>
              <button type="submit" className="w-full mt-2 py-3 bg-emerald-600 hover:bg-emerald-700 text-white font-black rounded-xl">
                Add Flat to Route
              </button>
            </form>
          </div>
        </div>
      )}
      {toastMsg && (
        <UndoToast message={toastMsg} onDismiss={() => setToastMsg(null)} durationSeconds={3} />
      )}
    </div>
  );
}

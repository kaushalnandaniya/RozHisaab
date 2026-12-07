'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import CustomerCalendarModal from '@/components/CustomerCalendarModal';
import { useVendor } from '@/components/vendor/VendorContext';
import {
  IndianRupee,
  Download,
  Printer,
  ChevronLeft,
  ChevronRight,
  Search,
  Calendar,
  ArrowRight,
  Send
} from 'lucide-react';
import { formatMonthLabel, monthOf, shiftMonth } from '@/lib/dates';
import { formatQty } from '@/lib/persona';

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
  linkedHouseholdCode?: string | null;
  totalBilled: number;
  totalPaid: number;
  pendingBalance: number;
  deliveries?: CustomerDelivery[];
}

export default function VendorCustomersPage() {
  const { business, activeRoute, trade } = useVendor();
  const [activeMonth, setActiveMonth] = useState<string>(() => monthOf());
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [selectedCalendarCustomerId, setSelectedCalendarCustomerId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'dues' | 'paid'>('all');
  const [loading, setLoading] = useState(true);

  const monthLabel = formatMonthLabel(activeMonth);

  const fetchCustomers = useCallback(async () => {
    setLoading(true);
    try {
      const qs = activeRoute.id ? `?routeId=${encodeURIComponent(activeRoute.id)}` : '';
      const res = await fetch(`/api/vendor/customers${qs}`, { cache: 'no-store' });
      const data = await res.json();
      if (data.customers) setCustomers(data.customers);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  }, [activeRoute.id]);

  useEffect(() => {
    setSelectedCalendarCustomerId(null);
    fetchCustomers();
  }, [activeRoute.id, fetchCustomers]);

  const handleUpdateDelivery = async (customerId: string, date: string, quantity: number, action: string) => {
    await fetch('/api/vendor/customers', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ customerId, deliveryDate: date, quantity, action, mode: 'set' }),
    });
    await fetchCustomers();
  };

  const handleClearDelivery = async (customerId: string, date: string) => {
    await fetch('/api/vendor/customers', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ customerId, deliveryDate: date, clearDate: true }),
    });
    await fetchCustomers();
  };

  const getCustomerMonthStats = (c: Customer) => {
    const prefix = `${activeMonth}-`;
    const rows = (c.deliveries || []).filter((d) => d.deliveryDate.startsWith(prefix));
    const loggedQty = rows.reduce((sum, r) => sum + (r.action === 'absent' ? 0 : r.quantity), 0);
    const absentDays = rows.filter((r) => r.action === 'absent').length;
    const deliveredDays = new Set(
      rows.filter((r) => r.action !== 'absent' && r.quantity > 0).map((r) => r.deliveryDate)
    ).size;
    return { loggedQty, absentDays, deliveredDays };
  };

  const downloadSocietyLedgerCSV = () => {
    const today = new Date();
    const headers = [
      'Flat Number',
      'Resident Name',
      'Phone Number',
      `Daily Quantity (${trade.unit})`,
      `Logged ${monthLabel} Supply (${trade.unit})`,
      'Days Delivered',
      'Leaves (Chhutti)',
      `Rate (INR/${trade.label})`,
      'Total Billed (INR)',
      'Total Paid (INR)',
      'Pending Receivables (INR)',
      'Payment Status',
    ];

    const rows = customers.map((c) => {
      const stats = getCustomerMonthStats(c);
      return [
        `"${c.flatNumber}"`,
        `"${c.customerName}"`,
        `"${c.phone || ''}"`,
        c.dailyQuantity,
        stats.loggedQty.toFixed(1),
        stats.deliveredDays,
        stats.absentDays,
        business.unitRate,
        (c.totalBilled ?? 0).toFixed(0),
        (c.totalPaid ?? 0).toFixed(0),
        c.pendingBalance.toFixed(0),
        c.pendingBalance <= 0 ? 'Cleared / Paid' : 'Pending Payment',
      ];
    });

    const csvContent = [
      `# ${business.businessName} — Apartment Route Ledger (${activeRoute.name})`,
      `# Month: ${monthLabel} | Exported: ${today.toLocaleDateString('en-IN')}`,
      headers.join(','),
      ...rows.map((r) => r.join(',')),
    ].join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `RozHisaab_${activeRoute.name.replace(/[^a-zA-Z0-9]/g, '_')}_${activeMonth}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const totalBilledAll = customers.reduce((sum, c) => sum + (c.totalBilled || 0), 0);
  const totalPaidAll = customers.reduce((sum, c) => sum + (c.totalPaid || 0), 0);
  const totalReceivables = customers.reduce((sum, c) => sum + (c.pendingBalance || 0), 0);

  const filteredCustomers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return customers.filter((c) => {
      if (q && !`${c.flatNumber} ${c.customerName} ${c.phone || ''}`.toLowerCase().includes(q)) {
        return false;
      }
      if (statusFilter === 'dues') return c.pendingBalance > 0;
      if (statusFilter === 'paid') return c.pendingBalance <= 0;
      return true;
    });
  }, [customers, searchQuery, statusFilter]);

  const selectedCalendarCustomer = selectedCalendarCustomerId
    ? customers.find((c) => c.id === selectedCalendarCustomerId) || null
    : null;

  return (
    <div className="space-y-6">
      {/* Header + Month Switcher */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900">
            Customer Book
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            {business.businessName} • {activeRoute.name} ({customers.length} flats)
          </p>
        </div>

        <div className="flex items-center gap-1.5 bg-white border border-slate-200 rounded-2xl p-1.5 shadow-2xs self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setActiveMonth((m) => shiftMonth(m, -1))}
            className="p-1.5 rounded-xl hover:bg-slate-100 text-slate-600"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="text-xs font-extrabold text-slate-900 px-3 min-w-[110px] text-center">{monthLabel}</span>
          <button
            type="button"
            onClick={() => setActiveMonth((m) => shiftMonth(m, 1))}
            className="p-1.5 rounded-xl hover:bg-slate-100 text-slate-600"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* 3 Summary Totals */}
      <div className="grid grid-cols-3 gap-3.5">
        <div className="bg-white border border-slate-200/90 rounded-2xl p-4 shadow-2xs">
          <span className="text-xs font-semibold text-slate-500 block">Total Billed</span>
          <span className="text-xl font-extrabold text-slate-900 tabular-nums flex items-center mt-0.5">
            <IndianRupee className="w-4 h-4" />
            {totalBilledAll.toFixed(0)}
          </span>
        </div>
        <div className="bg-white border border-slate-200/90 rounded-2xl p-4 shadow-2xs">
          <span className="text-xs font-semibold text-slate-500 block">Collected</span>
          <span className="text-xl font-extrabold text-blue-700 tabular-nums flex items-center mt-0.5">
            <IndianRupee className="w-4 h-4" />
            {totalPaidAll.toFixed(0)}
          </span>
        </div>
        <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 shadow-2xs">
          <span className="text-xs font-semibold text-emerald-700 block">Pending Due</span>
          <span className="text-xl font-extrabold text-emerald-700 tabular-nums flex items-center mt-0.5">
            <IndianRupee className="w-4 h-4" />
            {totalReceivables.toFixed(0)}
          </span>
        </div>
      </div>

      {/* Search, Filter & Export Toolbar */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-3.5 shadow-2xs flex flex-col md:flex-row md:items-center justify-between gap-3 print:hidden">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 sm:w-56">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search flat or customer..."
              className="w-full pl-9 pr-3 py-2 text-xs font-medium bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
            />
          </div>

          <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'dues', label: 'Dues Pending' },
                { id: 'paid', label: 'Settled' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setStatusFilter(f.id)}
                className={`px-3 py-1 rounded-lg text-xs font-bold transition-all ${
                  statusFilter === f.id ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={downloadSocietyLedgerCSV}
            className="flex items-center gap-1.5 text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white px-3.5 py-2 rounded-xl shadow-2xs transition-all active:scale-95"
          >
            <Download className="w-4 h-4" />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="flex items-center gap-1.5 text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-800 px-3.5 py-2 rounded-xl transition-all active:scale-95"
          >
            <Printer className="w-4 h-4" />
            <span>Print</span>
          </button>
        </div>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5" aria-label="Loading customers">
          {[1, 2, 3].map((n) => (
            <div key={n} className="surface-card rounded-3xl p-5 animate-pulse space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <div className="h-6 w-28 bg-slate-200 rounded-lg" />
                <div className="h-5 w-14 bg-slate-100 rounded-lg" />
              </div>
              <div className="space-y-2">
                <div className="h-4 bg-slate-100 rounded w-full" />
                <div className="h-4 bg-slate-100 rounded w-3/4" />
              </div>
              <div className="h-9 bg-slate-100 rounded-xl" />
            </div>
          ))}
        </div>
      ) : null}

      {/* Customer Cards Grid */}
      <div className={`grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 ${loading ? 'hidden' : ''}`}>
        {filteredCustomers.map((c) => {
          const stats = getCustomerMonthStats(c);
          const cleanPhone = c.phone ? c.phone.replace(/[^0-9]/g, '') : '';
          const formattedPhone = cleanPhone.length === 10 ? `91${cleanPhone}` : cleanPhone;
          const quickWaText = `🙏 Namaste ${c.customerName},\n*${business.businessName}* (${activeRoute.name} • ${c.flatNumber})\nPending Balance: ₹${c.pendingBalance.toFixed(0)}`;
          const waHref = `https://wa.me/${formattedPhone}?text=${encodeURIComponent(quickWaText)}`;
          return (
            <div key={c.id} className="surface-card rounded-3xl p-5 flex flex-col justify-between gap-4">
              <div>
                <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-100">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="text-xs font-black bg-slate-900 text-white px-2.5 py-1 rounded-xl font-mono flex-shrink-0">
                      {c.flatNumber}
                    </span>
                    <div className="min-w-0">
                      <h3 className="text-sm font-extrabold text-slate-900 truncate">{c.customerName}</h3>
                      <p className="text-xs text-slate-500">
                        Daily: {c.dailyQuantity > 0 ? `${formatQty(c.dailyQuantity)} ${trade.short}` : 'On demand'}
                      </p>
                    </div>
                  </div>

                  <div className="text-right flex-shrink-0">
                    <span className="text-[11px] text-slate-400 block">Due</span>
                    <span
                      className={`text-base font-extrabold tabular-nums ${
                        c.pendingBalance > 0 ? 'text-emerald-700' : 'text-slate-400'
                      }`}
                    >
                      ₹{c.pendingBalance.toFixed(0)}
                    </span>
                  </div>
                </div>

                <div className="mt-3 space-y-2 text-xs">
                  <div className="flex items-center justify-between text-slate-600">
                    <span>{monthLabel.split(' ')[0]} Logged</span>
                    <span className="font-bold text-slate-900 tabular-nums">
                      {formatQty(stats.loggedQty)} {trade.short} ({stats.deliveredDays}d)
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-slate-600">
                    <span>Billed / Paid</span>
                    <span className="font-bold text-slate-900 tabular-nums">
                      ₹{(c.totalBilled ?? 0).toFixed(0)} / <span className="text-emerald-700">₹{(c.totalPaid ?? 0).toFixed(0)}</span>
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-slate-600">
                    <span>Phone</span>
                    <span className="font-mono text-slate-800">{c.phone || 'Not set'}</span>
                  </div>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedCalendarCustomerId(c.id)}
                  className="flex-1 text-xs font-bold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 px-3 py-2 rounded-xl flex items-center justify-center gap-1.5 transition-colors"
                >
                  <Calendar className="w-3.5 h-3.5" />
                  <span>Calendar</span>
                </button>
                <Link
                  href={`/vendor/invoices?customerId=${c.id}`}
                  className="flex-1 text-xs font-bold text-slate-800 bg-slate-100 hover:bg-slate-200 px-3 py-2 rounded-xl flex items-center justify-center gap-1 transition-colors"
                >
                  <span>Collect</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
                <a
                  href={waHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="p-2 text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl transition-colors"
                  title={c.phone ? `Send WhatsApp reminder to ${c.phone}` : 'Open WhatsApp reminder'}
                >
                  <Send className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>
          );
        })}
      </div>

      {selectedCalendarCustomer && (
        <CustomerCalendarModal
          customer={selectedCalendarCustomer}
          businessName={business.businessName}
          vendorCategory={business.category}
          routeName={activeRoute.name}
          merchantUpiPhone={business.upiPhone}
          merchantRate={business.unitRate}
          isOpen={Boolean(selectedCalendarCustomer)}
          onClose={() => setSelectedCalendarCustomerId(null)}
          onUpdateDelivery={handleUpdateDelivery}
          onClearDelivery={handleClearDelivery}
        />
      )}
    </div>
  );
}

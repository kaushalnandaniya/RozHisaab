'use client';

import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Download, Printer, QrCode, IndianRupee, CheckCircle2, Copy, Check } from 'lucide-react';
import { playSuccessChime } from '@/lib/chime';

interface UpiQrCardProps {
  upiLink: string;
  payeeName: string;
  amount: number;
  title: string;
  subtitle: string;
  summaryLines?: string[];
  accent?: 'blue' | 'emerald';
}

export default function UpiQrCard({
  upiLink,
  payeeName,
  amount,
  title,
  subtitle,
  summaryLines = [],
  accent = 'blue',
}: UpiQrCardProps) {
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [copiedUpi, setCopiedUpi] = useState(false);

  const upiHandle = (() => {
    const match = upiLink.match(/[?&]pa=([^&]+)/);
    return match ? decodeURIComponent(match[1]) : '';
  })();

  const handleCopyUpiId = () => {
    if (!upiHandle) return;
    navigator.clipboard.writeText(upiHandle);
    playSuccessChime();
    setCopiedUpi(true);
    setTimeout(() => setCopiedUpi(false), 2000);
  };

  useEffect(() => {
    if (!upiLink || amount <= 0) {
      setQrDataUrl(null);
      return;
    }
    let cancelled = false;
    QRCode.toDataURL(upiLink, {
      width: 240,
      margin: 2,
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl(null);
      });
    return () => {
      cancelled = true;
    };
  }, [upiLink, amount]);

  if (!upiLink || amount <= 0) {
    return (
      <div className="bg-emerald-50/70 border border-emerald-200 rounded-2xl p-4 flex items-center gap-3 text-xs">
        <CheckCircle2 className="w-5 h-5 text-emerald-600 flex-shrink-0" />
        <div>
          <p className="font-black text-emerald-900">Balance Settled (₹0 Pending)</p>
          <p className="text-emerald-700 font-medium">No UPI QR payment required for this period.</p>
        </div>
      </div>
    );
  }

  const handleDownloadQr = () => {
    if (!qrDataUrl) return;
    const link = document.createElement('a');
    link.href = qrDataUrl;
    const safeName = payeeName.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 32);
    link.download = `RozHisaab-UPI-${safeName}-${Math.round(amount)}.png`;
    link.click();
    playSuccessChime();
  };

  const handlePrintReceipt = () => {
    if (typeof window === 'undefined') return;
    const printWin = window.open('', '_blank', 'width=440,height=680');
    if (!printWin) {
      window.print();
      return;
    }
    const safeHtml = (s: string) =>
      s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

    const linesHtml = summaryLines
      .map((l) => `<li style="margin:4px 0;font-size:13px;color:#334155;">${safeHtml(l)}</li>`)
      .join('');

    printWin.document.write(`<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${safeHtml(title)} — RozHisaab Receipt</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; padding: 24px; color: #0f172a; max-width: 380px; margin: 0 auto; }
    .card { border: 2px solid #e2e8f0; border-radius: 20px; padding: 20px; }
    .brand { font-size: 11px; text-transform: uppercase; letter-spacing: 0.08em; color: #64748b; font-weight: 800; }
    h1 { font-size: 18px; margin: 6px 0 2px; }
    .sub { font-size: 12px; color: #64748b; margin-bottom: 14px; }
    .amt { font-size: 28px; font-weight: 900; color: ${accent === 'emerald' ? '#059669' : '#2563eb'}; margin: 12px 0; }
    .qr { text-align: center; margin: 16px 0; padding: 12px; background: #f8fafc; border-radius: 14px; }
    .qr img { width: 200px; height: 200px; }
    ul { padding-left: 18px; margin: 10px 0; }
    .foot { margin-top: 16px; font-size: 10px; color: #94a3b8; text-align: center; border-top: 1px dashed #cbd5e1; padding-top: 10px; }
  </style>
</head>
<body>
  <div class="card">
    <div class="brand">🎙️ RozHisaab Verified Bill Receipt</div>
    <h1>${safeHtml(title)}</h1>
    <div class="sub">${safeHtml(subtitle)}</div>
    <div class="amt">₹${amount.toFixed(0)}</div>
    ${linesHtml ? `<ul>${linesHtml}</ul>` : ''}
    ${
      qrDataUrl
        ? `<div class="qr"><img src="${qrDataUrl}" alt="UPI QR Code" /><div style="font-size:11px;font-weight:700;margin-top:6px;color:#334155;">Scan with GPay / PhonePe / Paytm</div><div style="font-size:11px;color:#64748b;">Payee: ${safeHtml(payeeName)}</div></div>`
        : ''
    }
    <div class="foot">Generated on ${new Date().toLocaleDateString('en-IN')} via RozHisaab</div>
  </div>
  <script>window.onload = () => { window.print(); };</script>
</body>
</html>`);
    printWin.document.close();
  };

  const badgeClass =
    accent === 'emerald'
      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
      : 'bg-blue-50 text-blue-700 border-blue-200';

  return (
    <div className="surface-card rounded-3xl p-5 flex flex-col sm:flex-row items-center gap-5">
      <div className="flex-shrink-0 bg-slate-50 border border-slate-200/90 rounded-2xl p-3 flex flex-col items-center">
        {qrDataUrl ? (
          <img
            src={qrDataUrl}
            alt={`UPI QR code to pay ₹${amount.toFixed(0)} to ${payeeName}`}
            className="w-36 h-36 rounded-xl bg-white p-1 border border-slate-100"
          />
        ) : (
          <div className="w-36 h-36 flex items-center justify-center text-slate-300">
            <QrCode className="w-12 h-12" />
          </div>
        )}
        <span className="text-[10px] font-bold text-slate-500 mt-1.5">GPay • PhonePe • Paytm</span>
      </div>

      <div className="flex-1 space-y-2.5 text-center sm:text-left min-w-0">
        <div className="flex items-center justify-center sm:justify-start gap-2 flex-wrap">
          <span className={`text-[10px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-full border ${badgeClass}`}>
            Scan & Pay UPI QR
          </span>
          <span className="text-[11px] font-semibold text-slate-400 truncate">{subtitle}</span>
        </div>

        <div>
          <p className="text-sm font-black text-slate-900 truncate">{payeeName}</p>
          <div className="flex items-center justify-center sm:justify-start gap-2.5 flex-wrap mt-0.5">
            <p className="text-2xl font-black text-slate-900 tabular-nums inline-flex items-center">
              <IndianRupee className="w-4 h-4 stroke-[2.5]" />
              <span>{amount.toFixed(0)}</span>
            </p>
            {upiHandle && (
              <button
                type="button"
                onClick={handleCopyUpiId}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-[11px] font-mono font-bold text-slate-700 transition-colors"
                title="Copy UPI ID"
              >
                <span>{upiHandle}</span>
                {copiedUpi ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3 text-slate-500" />}
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 pt-1">
          <button
            type="button"
            onClick={handleDownloadQr}
            disabled={!qrDataUrl}
            className="text-xs font-bold px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 active:scale-95 text-white flex items-center gap-1.5 transition-all disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Save QR PNG</span>
          </button>

          <button
            type="button"
            onClick={handlePrintReceipt}
            className="text-xs font-bold px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 active:scale-95 text-slate-800 flex items-center gap-1.5 transition-all"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print Receipt</span>
          </button>
        </div>
      </div>
    </div>
  );
}

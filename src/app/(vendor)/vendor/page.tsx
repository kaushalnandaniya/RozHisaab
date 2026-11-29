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
import confetti from 'canvas-confetti';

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

  const [vendorBatchNotice, setVendorBatchNotice] = useState<any[] | null>(null);
  const [addedCustomerNotice, setAddedCustomerNotice] = useState<any | null>(null);
  const [queryAnswer, setQueryAnswer] = useState<{ title: string; summary: string } | null>(null);
  const [voiceAlert, setVoiceAlert] = useState<VoiceAlert | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [addFlatSignal, setAddFlatSignal] = useState(0);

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
    setVendorBatchNotice(null);
    setAddedCustomerNotice(null);
    setQueryAnswer(null);
    setVoiceAlert(null);
    fetchCustomers();
  }, [activeRoute.id, fetchCustomers]);

  // Dedicated /api/vendor/voice endpoint (zero household code paths!)
  const handleTranscript = async (transcript: string) => {
    if (!transcript.trim()) return;
    setIsProcessing(true);
    setVendorBatchNotice(null);
    setAddedCustomerNotice(null);
    setQueryAnswer(null);
    setVoiceAlert(null);

    try {
      const res = await fetch('/api/vendor/voice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          transcript,
          date: selectedDate,
          routeId: activeRoute.id || undefined,
        }),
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
    } finally {
      setIsProcessing(false);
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
        vendorBatchNotice={vendorBatchNotice}
        addedCustomerNotice={addedCustomerNotice}
        queryAnswer={queryAnswer}
        addFlatSignal={addFlatSignal}
        onTranscript={handleTranscript}
        onRefreshCustomers={fetchCustomers}
        onOpenOnboarding={() => router.push('/vendor/settings')}
      />

      {toastMessage && (
        <UndoToast
          message={toastMessage}
          onDismiss={() => setToastMessage(null)}
          durationSeconds={5}
        />
      )}
    </>
  );
}

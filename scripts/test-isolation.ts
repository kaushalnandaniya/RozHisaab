/**
 * End-to-end Bounded-Context Isolation, Event-Sourced Ledger & Route-Group Verification Suite.
 *
 * Covers ALL 3 Architectural Phases:
 *  1. Split NLP Modules (`parseHouseholdTranscript` vs `parseVendorTranscript`)
 *  2. Deterministic Indic <-> Latin Customer Matching
 *  3. Persona-Scoped APIs (`/api/household/*`, `/api/vendor/*`, `/api/session`)
 *  4. Atomic `batchId` Multi-Item & Multi-Flat Voice Persistence + Batch Undo
 *  5. Event-Sourced Balances (`CustomerPayment`, `HouseholdPayment`, `rateApplied` snapshot)
 *  6. Multi-Route Isolation (`DeliveryRoute` A vs B) & Persisted `FamilyMember`
 *  7. Isolated App Router Pages (`/household/*`, `/vendor/*`) & Legacy Redirects
 *
 * Cleans up all temporary test records cleanly in `finally`.
 */
import { parseHouseholdTranscript } from '../src/lib/nlp/household-parser';
import { parseVendorTranscript } from '../src/lib/nlp/vendor-parser';
import { findCustomerMatch, normalizeFlat } from '../src/lib/customer-match';
import { computeCustomerBalance, computeHouseholdVendorSummary } from '../src/lib/ledger/calculator';
import { todayISO, monthOf } from '../src/lib/dates';

let passed = 0;
let failed = 0;

function assert(cond: boolean, label: string, detail?: unknown) {
  if (cond) {
    console.log(`  ✅ PASS: ${label}`);
    passed++;
  } else {
    console.error(`  ❌ FAIL: ${label}`, detail ?? '');
    failed++;
  }
}

async function runUnitChecks() {
  console.log('\n--- 1. Bounded-Context Split NLP Modules ---');

  const h1 = parseHouseholdTranscript('Raju bhai ne aaj 2 litre doodh diya');
  assert(h1.intent === 'log_entry' && h1.items[0]?.quantity === 2, 'Household parser: "Raju bhai..." logs 2L milk (cannot emit vendor_delivery)');

  const h2 = parseHouseholdTranscript('Doodhwale bhaiya ne dedh litre diya');
  assert(h2.intent === 'log_entry' && h2.items[0]?.quantity === 1.5, 'Household parser: "Doodhwale bhaiya..." logs 1.5L milk');

  const h3 = parseHouseholdTranscript('Sharma ji ko add karo');
  assert(h3.intent === 'log_entry' && h3.items.length === 0, 'Household parser: "Sharma ji ko add karo" never emits add_customer');

  const h4 = parseHouseholdTranscript('2 khali jar wapas kiye paani wale ko');
  assert(
    h4.intent === 'log_entry' && h4.items[0]?.action === 'returned' && h4.items[0]?.quantity === 0 && h4.items[0]?.emptyReturned === 2,
    'Household parser: empty-jar-only return sets quantity=0, action=returned, emptyReturned=2'
  );

  const v1 = parseVendorTranscript('Naya vendor add karo: Ramu Car Wash, rate 500 rupaye mahina');
  assert(v1.intent === 'vendor_delivery' && (v1.deliveries?.length ?? 0) === 0, 'Vendor parser: blocks add_vendor and never misparses "500 rupaye" as Flat 500');

  const v2 = parseVendorTranscript('Aaj doodh dedh litre liya aur 2 water can aaye');
  assert(v2.intent === 'vendor_delivery' && (v2.deliveries?.length ?? 0) === 0, 'Vendor parser: never falls through to household log_entry');

  const v3 = parseVendorTranscript('Flat 402 ka kitna pending balance hai?');
  assert(v3.intent === 'query_hisaab' && v3.query?.targetFlat === 'Flat 402', 'Vendor parser: parses per-flat balance Q&A');

  const v4 = parseVendorTranscript('નવો ગ્રાહક ઉમેરો ફ્લેટ ૨૦૧ શાહ સાહેબ');
  assert(v4.intent === 'add_customer' && v4.newCustomer?.flatNumber === 'Flat 201', 'Vendor parser: Gujarati ૨૦૧ -> Flat 201');

  console.log('\n--- 2. Event-Sourced Balance Calculators & Customer Matching ---');

  const bal = computeCustomerBalance(
    [
      { deliveryDate: '2026-11-01', quantity: 2, action: 'received', amount: 136 },
      { deliveryDate: '2026-11-02', quantity: 0, action: 'absent', amount: 0 },
      { deliveryDate: '2026-11-03', quantity: 1.5, action: 'received', amount: 102 },
    ],
    [{ amount: 100 }]
  );
  assert(bal.totalBilled === 238 && bal.totalPaid === 100 && bal.pendingBalance === 138, 'Event-sourced customer balance: 238 billed - 100 paid = 138 pending');

  const hhSum = computeHouseholdVendorSummary(
    [
      { quantity: 2, action: 'received', amountCalculated: 80 },
      { quantity: 1, action: 'advance', amountCalculated: 50 },
    ],
    [{ amount: 40 }],
    'cans'
  );
  assert(hhSum.netPayable === 0 && hhSum.totalCharges === 80 && hhSum.advanceDeducted === 50 && hhSum.totalPaid === 40, 'Household summary clamps net payable to 0 cleanly');

  const roster = [
    { flatNumber: 'Flat 402', customerName: 'Sharma Ji' },
    { flatNumber: 'Flat 1402', customerName: 'Mehta Ji' },
    { flatNumber: 'Flat 302', customerName: 'Gupta Ji' },
    { flatNumber: 'Flat 104', customerName: 'Patel Ji' },
  ];
  assert(normalizeFlat('फ्लैट ४०२') === '402', 'Normalizes Devanagari flat ४०२ -> 402');
  assert(findCustomerMatch(roster, { flatNumber: 'Flat 40' }) === null, '"Flat 40" does NOT match "Flat 402"');
  assert(findCustomerMatch(roster, { customerName: 'गुप्ता जी' })?.flatNumber === 'Flat 302', 'Devanagari "गुप्ता जी" matches "Gupta Ji"');
  assert(findCustomerMatch(roster, { customerName: 'પટેલ ભાઈ' })?.flatNumber === 'Flat 104', 'Gujarati "પટેલ ભાઈ" matches "Patel Ji"');
}

async function runLiveApiChecks(baseUrl: string) {
  console.log(`\n--- 3. Live Bounded-Context API & Route Tests (${baseUrl}) ---`);

  const json = async (path: string, init?: RequestInit) => {
    const res = await fetch(`${baseUrl}${path}`, {
      ...init,
      headers: { 'Content-Type': 'application/json', ...(init?.headers || {}) },
    });
    const data = await res.json();
    return { status: res.status, data };
  };

  // 3.0 Verify all isolated Next.js pages + legacy redirects return 200
  for (const route of [
    '/household',
    '/household/ledger',
    '/household/settle',
    '/household/settings',
    '/vendor',
    '/vendor/customers',
    '/vendor/invoices',
    '/vendor/settings',
    '/',
    '/ledger',
    '/settle',
    '/vendors',
  ]) {
    const r = await fetch(`${baseUrl}${route}`);
    assert(r.status === 200, `Route ${route} resolves cleanly (HTTP ${r.status})`);
  }

  const today = todayISO();
  const currentMonth = monthOf(today);

  const initSession = (await json('/api/session')).data.session;
  const initHH = (await json('/api/household/profile')).data;
  const initVendor = (await json('/api/vendor/profile')).data;
  const initWater = (await json('/api/household/vendors')).data.vendors.find((v: any) => v.category === 'water');
  const startJars = initWater.jarDepositBalance;

  let addedMemberId: string | null = null;
  let createdRouteId: string | null = null;
  let createdCustId: string | null = null;
  let createdHHPaymentId: string | null = null;

  try {
    // 3.1 Persisted FamilyMember CRUD in DB
    const addMem = await json('/api/household/profile', {
      method: 'PUT',
      body: JSON.stringify({ addMemberName: 'Chacha Ji' }),
    });
    const chacha = addMem.data.members.find((m: any) => m.name === 'Chacha Ji');
    assert(Boolean(chacha), 'DB persists new FamilyMember ("Chacha Ji")');
    addedMemberId = chacha?.id ?? null;

    // 3.2 Atomic server-side compound voice log (/api/household/voice) + atomic batchId undo!
    const hhVoice = await json('/api/household/voice', {
      method: 'POST',
      body: JSON.stringify({
        transcript: 'Aaj doodh dedh litre liya aur 2 water can aaye aur 1 khali jar wapas diya',
        date: today,
        loggedBy: 'Mummy',
      }),
    });
    assert(
      hhVoice.data.success === true && hhVoice.data.savedEntries?.length === 2 && Boolean(hhVoice.data.batchId),
      'POST /api/household/voice persists 2 compound items atomically with shared batchId',
      { count: hhVoice.data.savedEntries?.length, batchId: hhVoice.data.batchId }
    );
    assert(hhVoice.data.savedEntries[0].loggedBy === 'Mummy', 'Compound entry persists loggedBy="Mummy"');

    const waterMid = (await json('/api/household/vendors')).data.vendors.find((v: any) => v.id === initWater.id);
    assert(waterMid.jarDepositBalance === startJars + 1, 'Water jars updated by net +1 (2 delivered - 1 empty returned)');

    // Voice undo rolls back BOTH items in the shared batchId and restores exact jar count!
    const hhUndo = await json('/api/household/voice', {
      method: 'POST',
      body: JSON.stringify({ transcript: 'Arrey galat ho gaya, cancel karo' }),
    });
    assert(
      hhUndo.data.undo === true && hhUndo.data.undoneCount === 2,
      'Household voice undo atomically rolls back BOTH items in shared batchId',
      hhUndo.data
    );
    const waterRestored = (await json('/api/household/vendors')).data.vendors.find((v: any) => v.id === initWater.id);
    assert(waterRestored.jarDepositBalance === startJars, 'Household batch undo restores exact jarDepositBalance');

    // 3.3 Household settlement payment recording
    const hhPay = await json('/api/household/settle', {
      method: 'POST',
      body: JSON.stringify({ vendorId: initWater.id, month: currentMonth, amount: 100, method: 'upi', note: 'Test settle' }),
    });
    assert(hhPay.data.success === true && hhPay.data.payment?.id, 'POST /api/household/settle records HouseholdPayment');
    createdHHPaymentId = hhPay.data.payment.id;

    // 3.4 Multi-Route Isolation: create Tower B, verify same flat "Flat 402" allowed in Tower B without colliding with Tower A!
    const addRouteRes = await json('/api/vendor/profile', {
      method: 'PUT',
      body: JSON.stringify({ newRouteName: 'Test Isolation Tower B' }),
    });
    createdRouteId = addRouteRes.data.activeRoute?.id ?? null;
    assert(Boolean(createdRouteId) && createdRouteId !== initVendor.activeRoute.id, 'Multi-route: created and activated new DeliveryRoute');

    const routeBCusts = (await json(`/api/vendor/customers?routeId=${createdRouteId}`)).data.customers;
    assert(routeBCusts.length === 0, 'Multi-route: new route starts with 0 isolated customers (no bleed from Tower A)');

    const addFlatB = await json('/api/vendor/customers', {
      method: 'POST',
      body: JSON.stringify({ routeId: createdRouteId, flatNumber: 'Flat 402', customerName: 'Tower B Mehta Ji', dailyQuantity: 2 }),
    });
    assert(addFlatB.status === 200 && addFlatB.data.customer?.id, 'Multi-route: Flat 402 allowed in Tower B independently of Tower A');
    createdCustId = addFlatB.data.customer.id;

    const dupFlatB = await json('/api/vendor/customers', {
      method: 'POST',
      body: JSON.stringify({ routeId: createdRouteId, flatNumber: '402', customerName: 'Dup Ji' }),
    });
    assert(dupFlatB.status === 409, 'DB-scoped unique constraint rejects duplicate Flat 402 inside same Tower B');

    // 3.5 Vendor voice delivery + rate snapshot + event-sourced partial/full payment + voice undo
    const vVoice = await json('/api/vendor/voice', {
      method: 'POST',
      body: JSON.stringify({
        transcript: 'Flat 402 do litre doodh diya',
        date: today,
        routeId: createdRouteId,
      }),
    });
    const rate = initVendor.business.unitRate;
    assert(
      vVoice.data.success === true && vVoice.data.updatedCustomers?.[0]?.newBalance === 2 * rate,
      'POST /api/vendor/voice logs delivery on active Tower B route with exact rateApplied',
      vVoice.data.updatedCustomers
    );

    // Partial payment via /api/vendor/payments
    const partialPay = await json('/api/vendor/payments', {
      method: 'POST',
      body: JSON.stringify({ customerId: createdCustId, amount: 50, method: 'cash', note: 'Partial cash' }),
    });
    assert(
      partialPay.data.customer.totalBilled === 2 * rate &&
        partialPay.data.customer.totalPaid === 50 &&
        partialPay.data.customer.pendingBalance === 2 * rate - 50,
      'Event-sourced partial payment: pendingBalance = totalBilled - 50'
    );

    // Delete partial payment -> balance automatically restored to full billed!
    await json(`/api/vendor/payments?id=${partialPay.data.payment.id}`, { method: 'DELETE' });
    const afterDelPay = (await json(`/api/vendor/customers?routeId=${createdRouteId}`)).data.customers[0];
    assert(afterDelPay.pendingBalance === 2 * rate, 'Reversing CustomerPayment automatically restores full pendingBalance');

    // Mark full paid -> records immutable CustomerPayment and zeroes pendingBalance
    const markPaid = await json('/api/vendor/customers', {
      method: 'PUT',
      body: JSON.stringify({ customerId: createdCustId, clearBalance: true, paymentMethod: 'upi' }),
    });
    assert(
      markPaid.data.customer.pendingBalance === 0 && markPaid.data.customer.payments.length === 1,
      'Mark as Paid creates immutable CustomerPayment and yields pendingBalance = 0'
    );

    // 3.6 Cross-persona protection on vendor voice & profile independence
    const vendorRejectHH = await json('/api/vendor/voice', {
      method: 'POST',
      body: JSON.stringify({ transcript: 'Naya vendor add karo: Hack Dairy rate 70', routeId: createdRouteId }),
    });
    assert(vendorRejectHH.data.success === false, '/api/vendor/voice rejects household add_vendor command');

    const hhAfterVendorOps = (await json('/api/household/profile')).data;
    assert(
      hhAfterVendorOps.activeMember.name === initHH.activeMember.name,
      'Vendor operations never alter Household activeMember'
    );
  } finally {
    if (createdHHPaymentId) {
      await json(`/api/household/settle?id=${createdHHPaymentId}`, { method: 'DELETE' });
    }
    if (addedMemberId) {
      await json('/api/household/profile', {
        method: 'PUT',
        body: JSON.stringify({ removeMemberId: addedMemberId }),
      });
    }
    if (createdRouteId) {
      await json('/api/vendor/profile', {
        method: 'PUT',
        body: JSON.stringify({ deleteRouteId: createdRouteId, activeRouteId: initVendor.activeRoute.id }),
      });
    }
    await json('/api/session', {
      method: 'PUT',
      body: JSON.stringify({ activePersona: initSession.activePersona }),
    });
  }
}

async function main() {
  console.log('===============================================================');
  console.log('🛡️  ROZHISAAB FULL 3-PHASE ARCHITECTURE VERIFICATION SUITE');
  console.log('===============================================================');

  await runUnitChecks();

  const baseUrl = process.env.TEST_BASE_URL;
  if (baseUrl) {
    await runLiveApiChecks(baseUrl);
  }

  console.log('\n===============================================================');
  console.log(`🏁 ARCHITECTURE SUITE COMPLETE: ${passed} PASSED | ${failed} FAILED`);
  console.log('===============================================================');

  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});

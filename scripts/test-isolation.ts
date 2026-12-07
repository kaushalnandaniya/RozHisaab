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
import { prisma } from '../src/lib/prisma';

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

  const hHint = parseHouseholdTranscript('paani ka hisaab', 'ask');
  assert(hHint.intent === 'query_hisaab', 'Household parser: intentHint="ask" disambiguates query cleanly');

  const vHintFlat = parseVendorTranscript('Flat 405 Nandaniya ji', 'litres', 'add_flat');
  assert(vHintFlat.intent === 'add_customer' && vHintFlat.newCustomer?.flatNumber === 'Flat 405', 'Vendor parser: intentHint="add_flat" adds customer without keyword');

  const vHintAsk = parseVendorTranscript('Flat 402', 'litres', 'ask');
  assert(vHintAsk.intent === 'query_hisaab' && vHintAsk.query?.targetFlat === 'Flat 402', 'Vendor parser: intentHint="ask" queries flat balance');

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
    const rawSetCookie = res.headers.get('set-cookie') || '';
    const cookiePair = rawSetCookie.split(';')[0] || '';
    return { status: res.status, data, cookie: cookiePair, setCookie: rawSetCookie };
  };

  // 3.0 Verify strict login gate (unauthenticated & tampered cookies redirect to /login)
  const loginRes = await fetch(`${baseUrl}/login`, { redirect: 'manual' });
  assert(loginRes.status === 200, 'Public /login page resolves cleanly (HTTP 200)');

  for (const gated of ['/', '/household', '/household/ledger', '/vendor', '/vendor/invoices']) {
    const r = await fetch(`${baseUrl}${gated}`, { redirect: 'manual' });
    const loc = r.headers.get('location') || '';
    assert(
      r.status >= 300 && r.status < 400 && loc.includes('/login'),
      `Strict login gate redirects unauthenticated ${gated} -> /login (HTTP ${r.status})`
    );
  }

  const forgedRes = await fetch(`${baseUrl}/household`, {
    redirect: 'manual',
    headers: { Cookie: 'rozhisaab_session=forged.12345.invalidsignature' },
  });
  const forgedLoc = forgedRes.headers.get('location') || '';
  assert(
    forgedRes.status >= 300 && forgedRes.status < 400 && forgedLoc.includes('/login'),
    'Tampered rozhisaab_session cookie is rejected and redirected to /login'
  );

  // 3.0b Explicit Opt-In Demo Mode unlocks strictly its selected workspace (no cross-workspace tangling)
  const demoStart = await json('/api/auth/demo', {
    method: 'POST',
    body: JSON.stringify({ persona: 'household' }),
  });
  const demoCookie = demoStart.setCookie.includes('rozhisaab_demo=1') ? 'rozhisaab_demo=1' : '';
  assert(
    demoStart.status === 200 && Boolean(demoCookie) && demoStart.data.redirectTo === '/household',
    'POST /api/auth/demo sets rozhisaab_demo=1 and returns /household'
  );

  for (const route of ['/login', '/household', '/household/ledger', '/household/settle', '/household/settings', '/']) {
    const r = await fetch(`${baseUrl}${route}`, { headers: { Cookie: demoCookie } });
    assert(r.status === 200, `Demo Household route ${route} resolves cleanly (HTTP ${r.status})`);
  }

  // Attempting to switch activePersona via PUT /api/session is strictly blocked (HTTP 403)
  const toggleAttempt = await json('/api/session', {
    method: 'PUT',
    headers: { Cookie: demoCookie },
    body: JSON.stringify({ activePersona: 'vendor' }),
  });
  assert(toggleAttempt.status === 403, 'PUT /api/session rejects cross-workspace persona toggle with HTTP 403');

  // Household session visiting /vendor redirects back to /household and /api/vendor/* returns HTTP 403
  const hhToVendorPage = await fetch(`${baseUrl}/vendor`, { redirect: 'manual', headers: { Cookie: demoCookie } });
  const hhToVendorLoc = hhToVendorPage.headers.get('location') || '';
  assert(
    hhToVendorPage.status >= 300 && hhToVendorPage.status < 400 && hhToVendorLoc.includes('/household'),
    'Household session visiting /vendor is redirected back to /household'
  );
  const hhToVendorApi = await json('/api/vendor/customers', { headers: { Cookie: demoCookie } });
  assert(hhToVendorApi.status === 403, 'Household session calling /api/vendor/customers is blocked (HTTP 403)');

  const today = todayISO();
  const currentMonth = monthOf(today);

  const initSession = (await json('/api/session')).data.session;
  const initHH = (await json('/api/household/profile')).data;
  await json('/api/auth/demo', { method: 'POST', body: JSON.stringify({ persona: 'vendor' }) });
  for (const route of ['/vendor', '/vendor/customers', '/vendor/invoices', '/vendor/settings']) {
    const r = await fetch(`${baseUrl}${route}`, { headers: { Cookie: demoCookie } });
    assert(r.status === 200, `Demo Vendor route ${route} resolves cleanly (HTTP ${r.status})`);
  }
  const vToHhPage = await fetch(`${baseUrl}/household`, { redirect: 'manual', headers: { Cookie: demoCookie } });
  const vToHhLoc = vToHhPage.headers.get('location') || '';
  assert(
    vToHhPage.status >= 300 && vToHhPage.status < 400 && vToHhLoc.includes('/vendor'),
    'Vendor session visiting /household is redirected back to /vendor'
  );
  const vToHhApi = await json('/api/household/entries', { headers: { Cookie: demoCookie } });
  assert(vToHhApi.status === 403, 'Vendor session calling /api/household/entries is blocked (HTTP 403)');

  const initVendor = (await json('/api/vendor/profile')).data;
  await json('/api/auth/demo', { method: 'POST', body: JSON.stringify({ persona: 'household' }) });
  const initWater = (await json('/api/household/vendors')).data.vendors.find((v: any) => v.category === 'water');
  const startJars = initWater.jarDepositBalance;

  let addedMemberId: string | null = null;
  let createdRouteId: string | null = null;
  let createdCustId: string | null = null;
  let createdHHPaymentId: string | null = null;
  let confirmedEntryId: string | null = null;
  const createdAccountIds: string[] = [];
  const createdHouseholdIds: string[] = [];
  const createdBizIds: string[] = [];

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

    // 3.2b Transactional Entry Edit (`PUT /api/household/entries`) + Jar Delta Reconciliation + Repeat Day
    const createdWaterRes = await json('/api/household/entries', {
      method: 'POST',
      body: JSON.stringify({
        vendorId: initWater.id,
        quantity: 2,
        action: 'received',
        entryDate: '2026-10-10',
      }),
    });
    const editEntryId = createdWaterRes.data.entry?.id;
    assert(Boolean(editEntryId), 'POST /api/household/entries creates water entry for edit test');

    if (editEntryId) {
      const editedRes = await json('/api/household/entries', {
        method: 'PUT',
        body: JSON.stringify({
          id: editEntryId,
          quantity: 3,
          emptyReturned: 1,
          action: 'received',
          notes: 'Edited for guests',
        }),
      });
      const editedMeta = editedRes.data.entry?.metadata ? JSON.parse(editedRes.data.entry.metadata) : {};
      const jarsAfterEdit = (await json('/api/household/vendors')).data.vendors.find((v: any) => v.id === initWater.id)?.jarDepositBalance;
      assert(
        editedRes.status === 200 &&
          editedRes.data.entry?.quantity === 3 &&
          editedRes.data.entry?.amountCalculated === 3 * initWater.unitRate &&
          editedMeta.emptyReturned === 1 &&
          editedMeta.notes === 'Edited for guests' &&
          jarsAfterEdit === startJars + 2,
        'PUT /api/household/entries updates qty, amount, metadata & reconciles exact jarDepositBalance delta'
      );

      // Repeat previous day (`2026-10-10` -> `2026-10-11`) atomically with shared batchId + batch undo
      const repRes = await json('/api/household/entries', {
        method: 'POST',
        body: JSON.stringify({
          mode: 'repeat_date',
          sourceDate: '2026-10-10',
          entryDate: '2026-10-11',
        }),
      });
      assert(
        repRes.status === 200 && repRes.data.count === 1 && Boolean(repRes.data.batchId),
        'POST /api/household/entries (repeat_date) copies previous day deliveries with shared batchId'
      );
      if (repRes.data.batchId) {
        await json(`/api/household/entries?batchId=${encodeURIComponent(repRes.data.batchId)}`, { method: 'DELETE' });
      }
      const delIdsRes = await json(`/api/household/entries?ids=${encodeURIComponent(editEntryId)}`, { method: 'DELETE' });
      const jarsBack = (await json('/api/household/vendors')).data.vendors.find((v: any) => v.id === initWater.id)?.jarDepositBalance;
      assert(
        delIdsRes.status === 200 && delIdsRes.data.deletedIds?.includes(editEntryId) && jarsBack === startJars,
        'DELETE /api/household/entries?ids=... restores exact startJars for calendar day replacement'
      );
    }

    // 3.3 Household settlement payment recording
    const hhPay = await json('/api/household/settle', {
      method: 'POST',
      body: JSON.stringify({ vendorId: initWater.id, month: currentMonth, amount: 100, method: 'upi', note: 'Test settle' }),
    });
    assert(hhPay.data.success === true && hhPay.data.payment?.id, 'POST /api/household/settle records HouseholdPayment');
    createdHHPaymentId = hhPay.data.payment.id;

    // Switch demo portal to Vendor workspace (strictly separate from Household)
    await json('/api/auth/demo', { method: 'POST', body: JSON.stringify({ persona: 'vendor' }) });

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

    const vendorBlockedHH = await json('/api/household/profile');
    assert(
      vendorBlockedHH.status === 403,
      'Vendor workspace cannot read or alter Household workspace (/api/household/profile -> 403)'
    );

    // 3.7 Bulk "Mark Route Delivered" + Atomic Batch Undo
    const addFlatB2 = await json('/api/vendor/customers', {
      method: 'POST',
      body: JSON.stringify({
        routeId: createdRouteId,
        flatNumber: 'Flat 403',
        customerName: 'Tower B Verma Ji',
        dailyQuantity: 1.5,
      }),
    });
    assert(addFlatB2.status === 200 && Boolean(addFlatB2.data.customer?.id), 'Added second flat on Tower B for bulk deliver test');

    const bulkDate = '2026-10-15';
    const bulk1 = await json('/api/vendor/customers/bulk-deliver', {
      method: 'POST',
      body: JSON.stringify({ routeId: createdRouteId, date: bulkDate }),
    });
    assert(
      bulk1.status === 200 && bulk1.data.count === 2 && Boolean(bulk1.data.batchId) && bulk1.data.totalQuantity === 3.5,
      'POST /api/vendor/customers/bulk-deliver logs all 2 regular flats atomically with shared batchId',
      bulk1.data
    );

    const bulk2 = await json('/api/vendor/customers/bulk-deliver', {
      method: 'POST',
      body: JSON.stringify({ routeId: createdRouteId, date: bulkDate }),
    });
    assert(
      bulk2.status === 200 && bulk2.data.count === 0 && bulk2.data.skippedCount === 2,
      'Re-running bulk-deliver on same date skips already-logged flats (idempotent)'
    );

    const bulkUndo = await json('/api/vendor/voice', {
      method: 'POST',
      body: JSON.stringify({ transcript: 'cancel karo', routeId: createdRouteId }),
    });
    assert(
      bulkUndo.data.undo === true && bulkUndo.data.undoneCount === 2,
      'Vendor voice undo atomically rolls back entire bulk-deliver batch',
      bulkUndo.data
    );

    // 3.7b Vendor quick delivery undo (`deleteDeliveryId`) & Clear Day (`clearDate: true`)
    const qDel = await json('/api/vendor/customers', {
      method: 'PUT',
      body: JSON.stringify({
        customerId: createdCustId,
        deliveryDate: '2026-10-18',
        quantity: 1.5,
        action: 'received',
        mode: 'set',
      }),
    });
    assert(qDel.status === 200 && Boolean(qDel.data.deliveryId), 'Quick delivery returns deliveryId for instant 1-tap Undo');
    const qUndo = await json('/api/vendor/customers', {
      method: 'PUT',
      body: JSON.stringify({ customerId: createdCustId, deleteDeliveryId: qDel.data.deliveryId }),
    });
    assert(
      qUndo.status === 200 && !qUndo.data.customer.deliveries.some((d: any) => d.deliveryDate === '2026-10-18'),
      'PUT /api/vendor/customers (deleteDeliveryId) removes quick delivery cleanly'
    );
    await json('/api/vendor/customers', {
      method: 'PUT',
      body: JSON.stringify({ customerId: createdCustId, deliveryDate: '2026-10-18', quantity: 2, action: 'received', mode: 'set' }),
    });
    const qClear = await json('/api/vendor/customers', {
      method: 'PUT',
      body: JSON.stringify({ customerId: createdCustId, deliveryDate: '2026-10-18', clearDate: true }),
    });
    assert(
      qClear.status === 200 &&
        qClear.data.cleared === true &&
        !qClear.data.customer.deliveries.some((d: any) => d.deliveryDate === '2026-10-18'),
      'PUT /api/vendor/customers (clearDate) unmarks flat back to Remaining cleanly'
    );

    // 3.8 2-Sided Linked Delivery Confirmation & Dispute Flow
    const linkRes = await json('/api/vendor/customers', {
      method: 'PUT',
      body: JSON.stringify({ customerId: createdCustId, linkedHouseholdCode: initHH.household.syncCode }),
    });
    assert(
      linkRes.status === 200 && linkRes.data.customer?.linkedHouseholdCode === initHH.household.syncCode,
      'Vendor links Flat 402 to Household syncCode for 2-sided verification'
    );

    const linkedDeliv = await json('/api/vendor/voice', {
      method: 'POST',
      body: JSON.stringify({
        transcript: 'Flat 402 dedh litre doodh diya',
        date: '2026-10-16',
        routeId: createdRouteId,
      }),
    });
    assert(linkedDeliv.data.success === true, 'Vendor logs delivery for linked flat');

    await json('/api/auth/demo', { method: 'POST', body: JSON.stringify({ persona: 'household' }) });
    const pendingConfs = await json('/api/household/confirmations?status=pending');
    const matchedConf = (pendingConfs.data.confirmations || []).find(
      (c: any) => c.deliveryDate === '2026-10-16' && c.quantity === 1.5
    );
    assert(Boolean(matchedConf), 'Linked vendor delivery appears as pending in Household /api/household/confirmations');

    if (matchedConf) {
      const confirm1 = await json('/api/household/confirmations', {
        method: 'POST',
        body: JSON.stringify({ deliveryId: matchedConf.id, decision: 'confirm' }),
      });
      assert(
        confirm1.status === 200 &&
          confirm1.data.delivery?.confirmationStatus === 'confirmed' &&
          confirm1.data.entryCreated === true &&
          Boolean(confirm1.data.entry?.id),
        'Household confirmation marks delivery confirmed and auto-logs DoorstepEntry'
      );
      confirmedEntryId = confirm1.data.entry?.id ?? null;

      const confirm2 = await json('/api/household/confirmations', {
        method: 'POST',
        body: JSON.stringify({ deliveryId: matchedConf.id, decision: 'confirm' }),
      });
      assert(
        confirm2.status === 200 && confirm2.data.entryCreated === false,
        'Re-confirming same delivery is idempotent (no duplicate DoorstepEntry)'
      );
    }

    // Dispute flow
    await json('/api/auth/demo', { method: 'POST', body: JSON.stringify({ persona: 'vendor' }) });
    await json('/api/vendor/voice', {
      method: 'POST',
      body: JSON.stringify({
        transcript: 'Flat 402 do litre doodh diya',
        date: '2026-10-17',
        routeId: createdRouteId,
      }),
    });
    await json('/api/auth/demo', { method: 'POST', body: JSON.stringify({ persona: 'household' }) });
    const pending2 = await json('/api/household/confirmations?status=pending');
    const disputeTarget = (pending2.data.confirmations || []).find((c: any) => c.deliveryDate === '2026-10-17');
    assert(Boolean(disputeTarget), 'Second linked delivery queued for dispute check');
    if (disputeTarget) {
      const dispRes = await json('/api/household/confirmations', {
        method: 'POST',
        body: JSON.stringify({
          deliveryId: disputeTarget.id,
          decision: 'dispute',
          disputeNote: 'Received 1L instead of 2L',
        }),
      });
      assert(
        dispRes.status === 200 && dispRes.data.delivery?.confirmationStatus === 'disputed',
        'Household can flag delivery as disputed with reason note'
      );
      await json('/api/auth/demo', { method: 'POST', body: JSON.stringify({ persona: 'vendor' }) });
      const custAfterDispute = (await json(`/api/vendor/customers?routeId=${createdRouteId}`)).data.customers.find(
        (c: any) => c.id === createdCustId
      );
      const disputedRow = custAfterDispute?.deliveries?.find((d: any) => d.id === disputeTarget.id);
      assert(
        disputedRow?.confirmationStatus === 'disputed' && disputedRow?.disputeNote === 'Received 1L instead of 2L',
        'Vendor route customer ledger surfaces Household dispute status & note'
      );
    }

    // 3.9 Multi-User Auth & Strict Per-Account + Cross-Workspace Isolation
    console.log('\n--- 4. Multi-User Auth & Strict Workspace Separation ---');
    const ts = Date.now();
    const regHA = await json('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        identifier: `iso_ha_${ts}@test.local`,
        displayName: 'Household Alpha',
        password: 'password123',
        startingPersona: 'household',
      }),
    });
    assert(regHA.status === 201 && Boolean(regHA.cookie), 'Register Household Account A succeeds');
    if (regHA.data.account?.id) createdAccountIds.push(regHA.data.account.id);

    const regHA2 = await json('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        identifier: `iso_ha2_${ts}@test.local`,
        displayName: 'Household Beta',
        password: 'password123',
        startingPersona: 'household',
      }),
    });
    if (regHA2.data.account?.id) createdAccountIds.push(regHA2.data.account.id);

    const dupReg = await json('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        identifier: `iso_ha_${ts}@test.local`,
        displayName: 'Duplicate Alpha',
        password: 'password123',
      }),
    });
    assert(dupReg.status === 409, 'Duplicate account registration is rejected with HTTP 409');

    const badLogin = await json('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ identifier: `iso_ha_${ts}@test.local`, password: 'wrongpassword' }),
    });
    assert(badLogin.status === 401, 'Invalid password login is rejected with HTTP 401');

    const regVA = await json('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        identifier: `iso_va_${ts}@test.local`,
        displayName: 'Vendor Alpha',
        password: 'password123',
        startingPersona: 'vendor',
      }),
    });
    assert(
      regVA.status === 201 && Boolean(regVA.cookie) && regVA.data.activePersona === 'vendor',
      'Register Vendor Account A succeeds with startingPersona="vendor"'
    );
    if (regVA.data.account?.id) createdAccountIds.push(regVA.data.account.id);

    const regVA2 = await json('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        identifier: `iso_va2_${ts}@test.local`,
        displayName: 'Vendor Beta',
        password: 'password123',
        startingPersona: 'vendor',
      }),
    });
    if (regVA2.data.account?.id) createdAccountIds.push(regVA2.data.account.id);

    const meA = await json('/api/auth/me', { headers: { Cookie: regHA.cookie } });
    const meB = await json('/api/auth/me', { headers: { Cookie: regVA.cookie } });
    const meGuest = await json('/api/auth/me');
    assert(
      meA.data.authenticated === true &&
        meA.data.account?.displayName === 'Household Alpha' &&
        meB.data.authenticated === true &&
        meB.data.account?.displayName === 'Vendor Alpha' &&
        meGuest.data.authenticated === false,
      '/api/auth/me strictly distinguishes Household Alpha, Vendor Alpha, and Guest Demo'
    );

    const profA = await json('/api/household/profile', { headers: { Cookie: regHA.cookie } });
    const profA2 = await json('/api/household/profile', { headers: { Cookie: regHA2.cookie } });
    const bizA = await json('/api/vendor/profile', { headers: { Cookie: regVA.cookie } });
    const bizA2 = await json('/api/vendor/profile', { headers: { Cookie: regVA2.cookie } });
    if (profA.data.household?.id) createdHouseholdIds.push(profA.data.household.id);
    if (profA2.data.household?.id) createdHouseholdIds.push(profA2.data.household.id);
    if (bizA.data.business?.id) createdBizIds.push(bizA.data.business.id);
    if (bizA2.data.business?.id) createdBizIds.push(bizA2.data.business.id);

    // Cross-workspace strict separation checks on private accounts
    const hhCrossVendor = await json('/api/vendor/profile', { headers: { Cookie: regHA.cookie } });
    const vendorCrossHH = await json('/api/household/profile', { headers: { Cookie: regVA.cookie } });
    const accountToggleAttempt = await json('/api/session', {
      method: 'PUT',
      headers: { Cookie: regHA.cookie },
      body: JSON.stringify({ activePersona: 'vendor' }),
    });
    assert(
      hhCrossVendor.status === 403 && vendorCrossHH.status === 403 && accountToggleAttempt.status === 403,
      'Private Household & Vendor accounts are strictly separated (cross-API = 403, toggle = 403)'
    );

    assert(
      profA.data.household.id !== profA2.data.household.id &&
        profA.data.household.id !== initHH.household.id &&
        bizA.data.business.id !== bizA2.data.business.id,
      'Each registered Household and Vendor account receives its own isolated workspace'
    );

    // Log entry in Household Alpha & add flat in Vendor Alpha; verify zero leakage to Household Beta & Vendor Beta
    await json('/api/household/voice', {
      method: 'POST',
      headers: { Cookie: regHA.cookie },
      body: JSON.stringify({ transcript: 'Aaj doodh 2 litre liya', date: today }),
    });
    await json('/api/vendor/customers', {
      method: 'POST',
      headers: { Cookie: regVA.cookie },
      body: JSON.stringify({ flatNumber: 'Flat 999', customerName: 'Alpha Private Client', dailyQuantity: 3 }),
    });

    const entriesA = (await json(`/api/household/entries?date=${today}`, { headers: { Cookie: regHA.cookie } })).data.entries;
    const entriesA2 = (await json(`/api/household/entries?date=${today}`, { headers: { Cookie: regHA2.cookie } })).data.entries;
    const custsA = (await json('/api/vendor/customers', { headers: { Cookie: regVA.cookie } })).data.customers;
    const custsA2 = (await json('/api/vendor/customers', { headers: { Cookie: regVA2.cookie } })).data.customers;
    assert(
      entriesA.length === 1 && entriesA2.length === 0 && custsA.length === 1 && custsA2.length === 0,
      'Complete data isolation: Alpha household entries & vendor flats never leak to Beta accounts'
    );

    const logoutRes = await json('/api/auth/logout', { method: 'POST', headers: { Cookie: regHA.cookie } });
    assert(logoutRes.status === 200 && logoutRes.setCookie.includes('Max-Age=0'), 'POST /api/auth/logout clears session cookie');
  } finally {
    await json('/api/auth/demo', { method: 'POST', body: JSON.stringify({ persona: 'household' }) });
    if (confirmedEntryId) {
      await json(`/api/household/entries?id=${confirmedEntryId}`, { method: 'DELETE' });
    }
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
      await json('/api/auth/demo', { method: 'POST', body: JSON.stringify({ persona: 'vendor' }) });
      await json('/api/vendor/profile', {
        method: 'PUT',
        body: JSON.stringify({ deleteRouteId: createdRouteId, activeRouteId: initVendor.activeRoute.id }),
      });
    }
    await json('/api/auth/demo', {
      method: 'POST',
      body: JSON.stringify({ persona: initSession.activePersona }),
    });
    // Clean up temporary test accounts and their isolated workspaces directly via Prisma
    if (createdAccountIds.length > 0) {
      await prisma.account.deleteMany({ where: { id: { in: createdAccountIds } } });
    }
    if (createdHouseholdIds.length > 0) {
      await prisma.household.deleteMany({ where: { id: { in: createdHouseholdIds } } });
    }
    if (createdBizIds.length > 0) {
      await prisma.vendorBusiness.deleteMany({ where: { id: { in: createdBizIds } } });
    }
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

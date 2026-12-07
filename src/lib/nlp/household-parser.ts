/**
 * Dedicated Household (Ghar Ka Hisaab) NLP Parser.
 *
 * Bounded-context guarantee: This module ONLY knows household intents
 * (`log_entry`, `add_vendor`, `query_hisaab`, `undo_last`).
 * It is structurally impossible for it to emit `vendor_delivery` or `add_customer`.
 */
import { VENDOR_KEYWORDS, CLOTHING_ITEMS, ACTION_KEYWORDS } from '@/lib/slang-map';
import {
  CATEGORY_META,
  extractNumber,
  isQueryCommand,
  isUndoCommand,
  normalizeIndicDigits,
} from './shared';
import type {
  EntryAction,
  NewVendorPayload,
  ParsedItem,
  ParseResult,
  QueryPayload,
  VendorCategory,
} from '@/types';

export type HouseholdIntent = 'log_entry' | 'add_vendor' | 'query_hisaab' | 'undo_last';

export function isAddVendorCommand(lower: string): boolean {
  return (
    lower.includes('naya vendor') ||
    lower.includes('add vendor') ||
    lower.includes('vendor add') ||
    lower.includes('new vendor') ||
    lower.includes('vendor jodo') ||
    lower.includes('vendor jodein') ||
    lower.includes('વેન્ડર') ||
    lower.includes('વિક્રેતા') ||
    lower.includes('विक्रेता')
  );
}

export function detectHouseholdIntent(text: string, intentHint?: string): HouseholdIntent {
  const lower = normalizeIndicDigits(text).toLowerCase().trim();
  if (isUndoCommand(lower)) return 'undo_last';
  if (isAddVendorCommand(lower)) return 'add_vendor';
  if (isQueryCommand(lower)) return 'query_hisaab';

  if (
    intentHint === 'ask' &&
    (lower.includes('?') ||
      /\b(?:hisaab|hisab|kitna|kitne|bill|total|baaki|pending|ketla|ketlu|kiti|how much|batao|dikhao|jar|jars|kapde)\b/i.test(
        lower
      ))
  ) {
    return 'query_hisaab';
  }

  if (
    intentHint === 'add_vendor' &&
    (/\b(?:rate|kimat|price|monthly|mahina|phone|mobile|rupaye|rupaiya|rs)\b/i.test(lower) ||
      /\b[6-9]\d{9}\b/.test(lower))
  ) {
    return 'add_vendor';
  }

  return 'log_entry';
}

export function parseAddVendor(rawTranscript: string): ParseResult {
  const normalizedDigits = normalizeIndicDigits(rawTranscript);
  const clean = normalizedDigits
    .replace(
      /(?:naya vendor add karo|add new vendor|add vendor|new vendor|naya vendor|vendor jodo|vendor jodein|નવા વેન્ડર ઉમેરો|નવો વેન્ડર ઉમેરો|नवीन विक्रेता जोडा)[:\s]*/i,
      ''
    )
    .trim();
  const lower = clean.toLowerCase();

  const phoneMatch = clean.match(/\b([6-9]\d{9})\b/);
  const phone = phoneMatch ? phoneMatch[1] : undefined;
  const withoutPhone = clean.replace(/\b[6-9]\d{9}\b/g, ' ');

  let rate = 50;
  const rateMatch = withoutPhone.match(
    /(?:rate|kimat|price|monthly|ભાવ|दर)?\s*(?:rs\.?|₹|rupaye|रुपये|રૂપિયા)?\s*(\d+(?:\.\d+)?)\s*(?:rs\.?|₹|rupaye|रुपये|રૂપિયા)?/i
  );
  if (rateMatch) {
    rate = parseFloat(rateMatch[1]);
  }

  let category: VendorCategory = 'custom';
  let unit = 'units';

  if (lower.includes('car') || lower.includes('wash') || lower.includes('gaadi')) {
    category = 'car_wash';
    unit = 'month';
  } else if (lower.includes('cook') || lower.includes('khana banane')) {
    category = 'cook';
    unit = 'month';
  } else if (lower.includes('driver')) {
    category = 'driver';
    unit = 'month';
  } else if (lower.includes('mali') || lower.includes('gardener') || lower.includes('paudhe')) {
    category = 'gardener';
    unit = 'month';
  } else if (lower.includes('milk') || lower.includes('doodh') || lower.includes('dairy') || lower.includes('ડેરી') || lower.includes('डेअरी')) {
    category = 'milk';
    unit = 'litres';
  } else if (lower.includes('water') || lower.includes('paani') || lower.includes('can')) {
    category = 'water';
    unit = 'cans';
  } else if (lower.includes('dhobi') || lower.includes('press') || lower.includes('iron')) {
    category = 'laundry';
    unit = 'pieces';
  } else if (lower.includes('tiffin') || lower.includes('dabba')) {
    category = 'tiffin';
    unit = 'meals';
  } else if (lower.includes('maid') || lower.includes('didi') || lower.includes('bai')) {
    category = 'maid';
    unit = 'day';
  } else if (lower.includes('newspaper') || lower.includes('akhbar') || lower.includes('paper')) {
    category = 'newspaper';
    unit = 'month';
  }

  if (lower.includes('mahina') || lower.includes('month')) unit = 'month';
  if (lower.includes('litre') || lower.includes('liter')) unit = 'litres';
  if (lower.includes('piece') || lower.includes('kapda')) unit = 'pieces';
  if (lower.includes('can') || lower.includes('jar')) unit = 'cans';
  if (lower.includes('meal') || lower.includes('thali')) unit = 'meals';
  if (lower.includes('day') || lower.includes('din')) unit = 'day';

  let name = withoutPhone
    .replace(/(?:phone|mobile|number|contact)[:\s]*/gi, '')
    .replace(/(?:rate|kimat|price|monthly|ભાવ|दर)?\s*(?:rs\.?|₹|rupaye|रुपये|રૂપિયા)?\s*\d+(?:\.\d+)?\s*(?:rs\.?|₹|rupaye|रुपये|રૂપિયા)?/gi, '')
    .replace(/(?:per|har)?\s*(?:mahina|month|litre|liter|piece|can|day|din|meal|thali)/gi, '')
    .replace(/[,;:]/g, '')
    .trim();

  if (!name || name.length < 2) {
    name = category !== 'custom' ? `${category.replace('_', ' ').toUpperCase()} Vendor` : 'New Vendor';
  }

  const displayName = name.split(/\s+/).map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
  const meta = CATEGORY_META[category] || CATEGORY_META.custom;

  const newVendor: NewVendorPayload = {
    displayName,
    category,
    unit,
    unitRate: rate,
    vendorPhone: phone,
    icon: meta.icon,
    color: meta.color,
  };

  return {
    success: true,
    intent: 'add_vendor',
    transcript: rawTranscript,
    items: [],
    newVendor,
    method: 'rule_based',
    spokenResponseHindi: `Naya vendor ${displayName} safalta se jud gaya! Rate ₹${rate} per ${unit}.`,
    spokenResponseEnglish: `Added new vendor ${displayName} at ₹${rate}/${unit}.`,
  };
}

export function parseHouseholdQuery(rawTranscript: string): ParseResult {
  const lower = normalizeIndicDigits(rawTranscript).toLowerCase();

  let targetCategory: string | undefined;
  if (lower.includes('paani') || lower.includes('water') || lower.includes('can') || lower.includes('પાણી') || lower.includes('पाणी')) {
    targetCategory = 'water';
  } else if (lower.includes('doodh') || lower.includes('milk') || lower.includes('દૂધ') || lower.includes('दूध') || lower.includes('दुधा')) {
    targetCategory = 'milk';
  } else if (lower.includes('press') || lower.includes('kapde') || lower.includes('dhobi') || lower.includes('इस्त्री') || lower.includes('ઇસ્ત્રી')) {
    targetCategory = 'laundry';
  } else if (lower.includes('didi') || lower.includes('maid') || lower.includes('kaamwali')) {
    targetCategory = 'maid';
  } else if (lower.includes('tiffin') || lower.includes('dabba')) {
    targetCategory = 'tiffin';
  }

  const queryType: QueryPayload['queryType'] =
    lower.includes('bache') || lower.includes('pending') || lower.includes('kapde') || lower.includes('baaki')
      ? 'pending_items'
      : 'total_spend';

  const timeframe: QueryPayload['timeframe'] =
    lower.includes('aaj') || lower.includes('today') || lower.includes('आज') || lower.includes('આજે')
      ? 'today'
      : 'current_month';

  return {
    success: true,
    intent: 'query_hisaab',
    transcript: rawTranscript,
    items: [],
    query: { targetCategory, queryType, timeframe },
    method: 'rule_based',
    spokenResponseHindi: 'Hisaab check kar rahe hain...',
    spokenResponseEnglish: 'Checking your household ledger...',
  };
}

const containsAny = (text: string, list: string[]): boolean =>
  list.some((kw) => {
    if (text.includes(kw)) return true;
    const escaped = kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`(?:^|\\s|[,\\.!?])${escaped}(?:\\s|$|[,\\.!?])`, 'i').test(text);
  });

const isAdvanceSegment = (seg: string): boolean =>
  containsAny(seg, ACTION_KEYWORDS.advance) ||
  Boolean(
    seg.match(
      /(?:rupaye|rupee|rupees|rs|inr|₹|रुपये|રૂપિયા|रूपये|rupya|rupiya|roopya|roopiya)\s*(?:diye|diya|aapya|aapyu|aapiya|aapiyo|apiya|advance|upad|આપ્યા|આપ્યું|આપી|આપિયા|દીધા)/i
    )
  ) ||
  Boolean(
    seg.match(
      /(?:diye|diya|aapya|aapyu|aapiya|aapiyo|apiya|advance|upad|આપ્યા|આપ્યું|આપી|આપિયા|દીધા)\s*(?:rupaye|rupee|rupees|rs|inr|₹|रुपये|રૂપિયા|rupya|rupiya|roopya|roopiya)/i
    )
  ) ||
  (containsAny(seg, ['rupaye', 'rupee', 'rupees', 'rs', 'inr', '₹', 'रुपये', 'રૂપિયા', 'rupya', 'rupiya', 'roopya', 'roopiya', 'upad', 'ઉપાડ', 'advance', 'એડવાન્સ']) &&
    containsAny(seg, ACTION_KEYWORDS.given));

export function parseDoorstepEntries(rawTranscript: string): ParseResult {
  const transcript = normalizeIndicDigits(rawTranscript).trim();
  const lower = transcript.toLowerCase();
  const items: ParsedItem[] = [];

  const segments = lower
    .split(/(?<!\d)\.|\.(?!\d)|[,;\n]|(?:\s+(?:aur|ane|ani|and|phir|then|also|અને|આણિ|પછી)\s+)|\b(?:and|phir|then|also|bhi)\b/i)
    .map((s) => s.trim())
    .filter(Boolean);

  // 1. MILK
  if (containsAny(lower, VENDOR_KEYWORDS.milk)) {
    const milkSeg = segments.find((s) => containsAny(s, VENDOR_KEYWORDS.milk)) || lower;
    const isSkipped =
      containsAny(milkSeg, ACTION_KEYWORDS.skipped) ||
      lower.includes('nahi liya') ||
      lower.includes('nahi aaya') ||
      lower.includes('band hai') ||
      lower.includes('aaj band') ||
      lower.includes('નથી લીધું') ||
      lower.includes('નથી આવ્યું') ||
      lower.includes('બંધ છે') ||
      lower.includes('nathi lidhu') ||
      lower.includes('nathi aavyu');

    if (isSkipped) {
      items.push({
        vendorCategory: 'milk',
        vendorName: 'Doodh Wala',
        quantity: 0,
        unit: 'litres',
        action: 'skipped',
        notes: 'Doodh nahi liya / Skipped',
        confidence: 0.96,
      });
    } else if (isAdvanceSegment(milkSeg)) {
      const advanceAmt = extractNumber(milkSeg) ?? 200;
      items.push({
        vendorCategory: 'milk',
        vendorName: 'Doodh Wala',
        quantity: 1,
        unit: 'rupees',
        action: 'advance',
        advanceAmount: advanceAmt,
        notes: `₹${advanceAmt} advance diya`,
        confidence: 0.94,
      });
    } else {
      const qty = extractNumber(milkSeg) ?? 1;
      items.push({
        vendorCategory: 'milk',
        vendorName: 'Doodh Wala',
        quantity: qty,
        unit: 'litres',
        action: 'received',
        confidence: 0.95,
      });
    }
  }

  // 2. WATER
  if (containsAny(lower, VENDOR_KEYWORDS.water)) {
    const waterSegs = segments.filter(
      (s) =>
        containsAny(s, VENDOR_KEYWORDS.water) ||
        containsAny(s, ['can', 'cans', 'jar', 'jars', 'khali', 'કેન', 'બોટલ', 'ખાલી', 'જાર', 'खाली', 'जार'])
    );
    const waterContext = waterSegs.length > 0 ? waterSegs.join(' ') : lower;

    const isSkipped =
      containsAny(waterContext, ACTION_KEYWORDS.skipped) ||
      lower.includes('nahi aaya') ||
      lower.includes('nahi liya') ||
      lower.includes('band hai') ||
      lower.includes('નથી આવ્યું') ||
      lower.includes('નથી લીધું') ||
      lower.includes('બંધ છે');

    if (isSkipped) {
      items.push({
        vendorCategory: 'water',
        vendorName: 'Paani Wala',
        quantity: 0,
        unit: 'cans',
        action: 'skipped',
        notes: 'Paani nahi aaya / Skipped',
        confidence: 0.96,
      });
    } else if (isAdvanceSegment(waterContext)) {
      const advanceAmt = extractNumber(waterContext) ?? 200;
      items.push({
        vendorCategory: 'water',
        vendorName: 'Paani Wala',
        quantity: 1,
        unit: 'rupees',
        action: 'advance',
        advanceAmount: advanceAmt,
        notes: `₹${advanceAmt} advance diya`,
        confidence: 0.94,
      });
    } else {
      let emptyReturned = 0;
      const emptyMatch = waterContext.match(
        /(\d+|[a-z\u0900-\u097F\u0A80-\u0AFF]+)\s*(?:khali|empty|jar wapas|ખાલી|પાછી આપી|પાછું આપ્યું)|(?:khali|empty|jar wapas|ખાલી|પાછી આપી|પાછું આપ્યું)\s*(\d+|[a-z\u0900-\u097F\u0A80-\u0AFF]+)?/i
      );
      if (emptyMatch) {
        emptyReturned = extractNumber(emptyMatch[1] || emptyMatch[2] || '1') ?? 1;
      }

      const hasDeliveryMention = Boolean(
        waterContext.match(
          /(?:^|\s|[,\.!?])(?:can|cans|કેન|કૈન|कैन|कॅन|aaye|aaya|liya|received|delivered|deliver|mila|આવ્યું|આવ્યા|લીધું|आले)(?:\s|$|[,\.!?])/i
        )
      );

      if (emptyReturned > 0 && !hasDeliveryMention) {
        items.push({
          vendorCategory: 'water',
          vendorName: 'Paani Wala',
          quantity: 0,
          unit: 'cans',
          action: 'returned',
          emptyReturned,
          notes: `${emptyReturned} khali jar wapas diya`,
          confidence: 0.94,
        });
      } else {
        let deliveredQty = 1;
        const deliveredMatch =
          waterContext.match(
            /(\d+|[a-z\u0900-\u097F\u0A80-\u0AFF]+)\s*(?:water|paani|pani|can|cans|jar|jars|કેન|કૈન|બોટલ|कैन|जार)(?!\s*(?:khali|empty|wapas|પાછી|પાછું))/i
          ) ||
          waterContext.match(/(?:water|paani|pani|can|cans|jar|jars|કેન|કૈન|બોટલ)\s*(\d+|[a-z\u0900-\u097F\u0A80-\u0AFF]+)/i) ||
          waterContext.match(/(\d+|[a-z\u0900-\u097F\u0A80-\u0AFF]+)\s*(?:aaye|aaya|liya|mila|deliver|aavyu|aavya|લીધું|આવ્યું)/i);

        if (deliveredMatch) {
          deliveredQty = extractNumber(deliveredMatch[1]) ?? 1;
        } else {
          const generalNum = extractNumber(waterContext);
          if (generalNum) deliveredQty = generalNum;
        }

        if (deliveredQty === 20 && (lower.includes('20l') || lower.includes('20 litre') || lower.includes('20 લિટર') || lower.includes('20 લીટર'))) {
          deliveredQty = 1;
        }

        items.push({
          vendorCategory: 'water',
          vendorName: 'Paani Wala',
          quantity: deliveredQty,
          unit: 'cans',
          action: 'received',
          emptyReturned,
          notes: emptyReturned > 0 ? `${emptyReturned} khali jar wapas diya` : undefined,
          confidence: 0.92,
        });
      }
    }
  }

  // 3. LAUNDRY
  if (containsAny(lower, VENDOR_KEYWORDS.laundry)) {
    const laundrySegs = segments.filter(
      (s) => containsAny(s, VENDOR_KEYWORDS.laundry) || containsAny(s, Object.keys(CLOTHING_ITEMS))
    );
    const laundryContext = laundrySegs.length > 0 ? laundrySegs.join(' ') : lower;

    const isSkipped =
      containsAny(laundryContext, ACTION_KEYWORDS.skipped) ||
      lower.includes('nahi diye') ||
      lower.includes('nahi diya') ||
      lower.includes('નથી આપ્યા') ||
      lower.includes('નથી આપ્યું');

    if (isSkipped) {
      items.push({
        vendorCategory: 'laundry',
        vendorName: 'Presswala',
        quantity: 0,
        unit: 'pieces',
        action: 'skipped',
        notes: 'Kapde nahi diye / Skipped',
        confidence: 0.95,
      });
    } else if (isAdvanceSegment(laundryContext)) {
      const advanceAmt = extractNumber(laundryContext) ?? 200;
      items.push({
        vendorCategory: 'laundry',
        vendorName: 'Presswala',
        quantity: 1,
        unit: 'rupees',
        action: 'advance',
        advanceAmount: advanceAmt,
        notes: `₹${advanceAmt} advance diya`,
        confidence: 0.94,
      });
    } else {
      const clothingCounts: Record<string, number> = {};
      let totalPieces = 0;
      const processedCategories = new Set<string>();
      const sortedClothingEntries = Object.entries(CLOTHING_ITEMS).sort((a, b) => b[0].length - a[0].length);

      for (const [clothingWord, normalized] of sortedClothingEntries) {
        if (processedCategories.has(normalized)) continue;
        const regex = new RegExp(`(?:(\\d+|[a-z\\u0900-\\u097F\\u0A80-\\u0AFF]+)\\s*)?(?:^|\\s)${clothingWord}(?:\\s|$|[,\\.!?])`, 'i');
        const match = laundryContext.match(regex);
        if (match) {
          const count = match[1] ? (extractNumber(match[1]) ?? 1) : 1;
          clothingCounts[normalized] = count;
          totalPieces += count;
          processedCategories.add(normalized);
        }
      }

      if (totalPieces === 0) {
        totalPieces = extractNumber(laundryContext) ?? 5;
      }

      const isReceived =
        containsAny(laundryContext, ACTION_KEYWORDS.received) ||
        lower.includes('lidha') ||
        lower.includes('lidhu') ||
        lower.includes('લીધા') ||
        lower.includes('લીધું') ||
        lower.includes('wapas aaye') ||
        lower.includes('વાપસ આયે');
      const action: EntryAction = isReceived ? 'received' : 'given';

      items.push({
        vendorCategory: 'laundry',
        vendorName: 'Presswala',
        quantity: totalPieces,
        unit: 'pieces',
        action,
        itemsDetail: Object.keys(clothingCounts).length > 0 ? clothingCounts : undefined,
        confidence: 0.9,
      });
    }
  }

  // 4. MAID
  if (containsAny(lower, VENDOR_KEYWORDS.maid)) {
    const maidSeg = segments.find((s) => containsAny(s, VENDOR_KEYWORDS.maid)) || lower;
    const isAbsent =
      containsAny(maidSeg, ACTION_KEYWORDS.absent) ||
      lower.includes('nahi aayi') ||
      lower.includes('nahi aaya') ||
      lower.includes('chhutti') ||
      lower.includes('nathi aavya') ||
      lower.includes('nathi aavi') ||
      lower.includes('નથી આવ્યા') ||
      lower.includes('નથી આવી') ||
      lower.includes('રજા છે') ||
      lower.includes('રજા પર');

    if (isAdvanceSegment(maidSeg)) {
      const advanceAmt = extractNumber(maidSeg) ?? 500;
      items.push({
        vendorCategory: 'maid',
        vendorName: 'Kaam Wali Didi',
        quantity: 1,
        unit: 'rupees',
        action: 'advance',
        advanceAmount: advanceAmt,
        notes: `₹${advanceAmt} advance diya`,
        confidence: 0.94,
      });
    } else if (isAbsent) {
      items.push({
        vendorCategory: 'maid',
        vendorName: 'Kaam Wali Didi',
        quantity: 1,
        unit: 'day',
        action: 'absent',
        notes: 'Chhutti (leave)',
        confidence: 0.95,
      });
    } else {
      items.push({
        vendorCategory: 'maid',
        vendorName: 'Kaam Wali Didi',
        quantity: 1,
        unit: 'day',
        action: 'received',
        notes: 'Aayi thi (Present)',
        confidence: 0.95,
      });
    }
  }

  // 5. TIFFIN
  if (containsAny(lower, VENDOR_KEYWORDS.tiffin)) {
    const tiffinSeg = segments.find((s) => containsAny(s, VENDOR_KEYWORDS.tiffin)) || lower;
    const isSkipped = containsAny(tiffinSeg, ACTION_KEYWORDS.skipped) || containsAny(tiffinSeg, ACTION_KEYWORDS.absent);
    items.push({
      vendorCategory: 'tiffin',
      vendorName: 'Tiffin Service',
      quantity: 1,
      unit: 'meals',
      action: isSkipped ? 'skipped' : 'received',
      notes: isSkipped ? 'Aaj tiffin skip / band' : 'Tiffin liya',
      confidence: 0.9,
    });
  }

  // 6. NEWSPAPER
  if (containsAny(lower, VENDOR_KEYWORDS.newspaper)) {
    const newsSeg = segments.find((s) => containsAny(s, VENDOR_KEYWORDS.newspaper)) || lower;
    const isSkipped = containsAny(newsSeg, ACTION_KEYWORDS.skipped) || containsAny(newsSeg, ACTION_KEYWORDS.absent);
    items.push({
      vendorCategory: 'newspaper',
      vendorName: 'Akhbar Wala',
      quantity: 1,
      unit: 'copies',
      action: isSkipped ? 'skipped' : 'received',
      confidence: 0.92,
    });
  }

  const hindiParts: string[] = [];
  const englishParts: string[] = [];

  for (const item of items) {
    if (item.vendorCategory === 'milk') {
      if (item.action === 'skipped') {
        hindiParts.push('doodh nahi liya');
        englishParts.push('milk skipped');
      } else if (item.action === 'advance') {
        hindiParts.push(`doodh wale ko ₹${item.advanceAmount} advance`);
        englishParts.push(`₹${item.advanceAmount} advance to milkman`);
      } else {
        hindiParts.push(`${item.quantity}L doodh`);
        englishParts.push(`${item.quantity}L milk`);
      }
    } else if (item.vendorCategory === 'water') {
      if (item.action === 'returned') {
        hindiParts.push(`${item.emptyReturned || 0} khali jar wapas`);
        englishParts.push(`${item.emptyReturned || 0} empty jars returned`);
      } else if (item.action === 'skipped') {
        hindiParts.push('paani nahi aaya');
        englishParts.push('water skipped');
      } else if (item.action === 'advance') {
        hindiParts.push(`paani wale ko ₹${item.advanceAmount} advance`);
        englishParts.push(`₹${item.advanceAmount} advance to water supplier`);
      } else {
        const jarInfo = item.emptyReturned ? ` (${item.emptyReturned} khali jar)` : '';
        hindiParts.push(`${item.quantity} water can${jarInfo}`);
        englishParts.push(`${item.quantity} water cans`);
      }
    } else if (item.vendorCategory === 'laundry') {
      if (item.action === 'skipped') {
        hindiParts.push('press ke kapde nahi diye');
        englishParts.push('laundry skipped');
      } else if (item.action === 'advance') {
        hindiParts.push(`presswale ko ₹${item.advanceAmount} advance`);
        englishParts.push(`₹${item.advanceAmount} advance to laundry`);
      } else {
        hindiParts.push(`${item.quantity} press ke kapde`);
        englishParts.push(`${item.quantity} laundry clothes`);
      }
    } else if (item.vendorCategory === 'maid') {
      if (item.action === 'absent') {
        hindiParts.push('didi ki chhutti');
        englishParts.push('maid leave');
      } else if (item.action === 'advance') {
        hindiParts.push(`didi ko ₹${item.advanceAmount} advance`);
        englishParts.push(`₹${item.advanceAmount} advance to maid`);
      } else {
        hindiParts.push('didi aayi thi');
        englishParts.push('maid present');
      }
    } else if (item.vendorCategory === 'tiffin') {
      hindiParts.push(item.action === 'skipped' ? 'tiffin band' : 'tiffin liya');
      englishParts.push(item.action === 'skipped' ? 'tiffin skipped' : 'tiffin received');
    } else if (item.vendorCategory === 'newspaper') {
      hindiParts.push('akhbar');
      englishParts.push('newspaper');
    }
  }

  return {
    success: items.length > 0,
    intent: 'log_entry',
    transcript: rawTranscript,
    items,
    method: 'rule_based',
    spokenResponseHindi: hindiParts.length > 0 ? `Theek hai! ${hindiParts.join(', ')} note ho gaya.` : 'Aapka hisaab note ho gaya!',
    spokenResponseEnglish: englishParts.length > 0 ? `Noted: ${englishParts.join(', ')}.` : 'Entry saved!',
  };
}

export function parseHouseholdTranscript(rawTranscript: string, intentHint?: string): ParseResult {
  const intent = detectHouseholdIntent(rawTranscript, intentHint);
  if (intent === 'undo_last') {
    return {
      success: true,
      intent: 'undo_last',
      transcript: rawTranscript,
      items: [],
      method: 'rule_based',
      spokenResponseHindi: 'पिछली घरेलू एंट्री रद्द की जा रही है...',
      spokenResponseEnglish: 'Reversing previous household entry...',
    };
  }
  if (intent === 'add_vendor') return parseAddVendor(rawTranscript);
  if (intent === 'query_hisaab') return parseHouseholdQuery(rawTranscript);
  return parseDoorstepEntries(rawTranscript);
}

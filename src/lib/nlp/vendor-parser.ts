/**
 * Dedicated Vendor / Vyapari (Route Delivery) NLP Parser.
 *
 * Bounded-context guarantee: This module ONLY knows vendor route intents
 * (`vendor_delivery`, `add_customer`, `query_hisaab`, `undo_last`).
 * It is structurally impossible for it to emit `log_entry` or `add_vendor`.
 */
import { extractNumber, isQueryCommand, isUndoCommand, normalizeIndicDigits } from './shared';
import type { NewCustomerPayload, ParseResult, QueryPayload, VendorDeliveryItem } from '@/types';

export type VendorIntent = 'vendor_delivery' | 'add_customer' | 'query_hisaab' | 'undo_last';

const ADD_KEYWORD_RE =
  /(?:^|\s)(?:add|naya|new|jodo|jodein|jodna|shamil|dakhil|जोड़ो|जोड़ो|जोड़ें|जोड़ें|शामिल|ऐड|નવો|નવું|ઉમેરો|જોડો|नवीन|जोडा)(?:\s|$|[,\.!?])/i;

const DELIVERY_VERB_RE =
  /(?:^|\s)(?:diya|de diya|de do|de dena|chhutti|naaga|absent|holiday|leave|extra diya|दिया|दे दिया|दे दो|छुट्टी|नागा|एक्स्ट्रा दिया|આપ્યું|આપ્યા|લીધું|રજા|दिले|सुट्टी)(?:\s|$|[,\.!?])/i;

const ABSENT_RE =
  /(?:^|\s|[,\.!?])(?:chhutti|छुट्टी|band|बंद|naaga|नागा|absent|holiday|leave|રજા|સુટ્ટી|સુટી|ગેરહાજર|सुट्टी|गैरहजर)(?:\s|$|[,\.!?])/i;

const EXTRA_RE = /(?:^|\s|[,\.!?])(?:extra|एक्स्ट्रा|વધારાનું)(?:\s|$|[,\.!?])/i;

const FLAT_RE = /(?:(?:flat|फ्लैट|ફ્લેટ|फ्लॅट)\s*(?:number|no|नं|नंबर|નંબર)?\s*)?([a-z]-\d{2,4}|\d{3,4})(?!\d)/i;

const NAME_RE =
  /(?:^|\s)([a-zA-Z\u0900-\u097F\u0A80-\u0AFF]{2,30})\s*(?:ji|जी|bhai|भाई|bhaiya|भैया|ભાઈ|saheb|साहब|साहेब|સાહેબ)(?:\s|$|[,\.!?])/i;

export function hasVendorFlatOrCustomerSignal(lower: string, strictVendor: boolean): {
  hasAddKeyword: boolean;
  hasDeliveryVerb: boolean;
  hasFlatReference: boolean;
  hasCustomerReference: boolean;
} {
  const isCurrencyAmount = Boolean(
    lower.match(
      /(?:^|\s|\d)\s*(?:rupaye|rupee|rupees|rs|inr|₹|रुपये|रूपये|રૂપિયા|રૂ|rupya|rupiya|roopya|roopiya|paise|पैसे|પૈસા|upad|ઉપાડ|advance|એડવાન્સ|एडवांस)(?:\s|$|[,\.!?])/i
    ) ||
      lower.match(/(?:rupaye|rupee|rupees|rs|inr|₹|रुपये|રૂપિયા|રૂ)\s*\d+/i) ||
      lower.match(
        /(?:^|\s)(?:sau|so|doso|baso|transo|charso|paanso|pancho|hazar|hajaar|સો|બસો|ત્રણસો|ચારસો|પાંચસો|हजार|હજાર)\s*(?:rupaye|rupees|rs|rupya|rupiya|रुपये|રૂપિયા)?(?:\s|$|[,\.!?])/i
      ) ||
      lower.match(/(?:^|\s)(?:diye|diya|aapya|aapyu|aapiya|aapiyo|aapi|didha|દીધા|આપ્યા|આપ્યું|આપિયા|દિએ|દિયા)\s*(?:\d+|rupaye|rupees|rs|रुपये|રૂપિયા)/i)
  );

  const hasExplicitFlat =
    lower.includes('flat') || lower.includes('फ्लैट') || lower.includes('ફ્લેટ') || lower.includes('फ्लॅट');
  const hasDeliveryVerb = Boolean(lower.match(DELIVERY_VERB_RE));
  const hasAddKeyword = Boolean(lower.match(ADD_KEYWORD_RE));

  const hasFlatReference =
    hasExplicitFlat ||
    (!isCurrencyAmount &&
      Boolean(
        (strictVendor && lower.match(/(?:^|\s)\d{3,4}\s*(?:number|no|नं|नंबर|નંબર|નં)?(?:\s|$|[,\.!?])/i)) ||
          lower.match(/(?:^|\s)\d{3,4}\s*(?:number|no|नं|नंबर|નંબર|નં|mein|me|में|ma|માં|madhe|मध्ये)(?:\s|$|[,\.!?])/i) ||
          (hasDeliveryVerb && Boolean(lower.match(/(?:^|\s)\d{3,4}(?:\s|$|[,\.!?])/)))
      ));

  const hasCustomerReference =
    lower.includes('customer') ||
    lower.includes('grahak') ||
    lower.includes('ग्राहक') ||
    lower.includes('ગ્રાહક') ||
    lower.includes('resident') ||
    Boolean(lower.match(NAME_RE));

  return { hasAddKeyword, hasDeliveryVerb, hasFlatReference, hasCustomerReference };
}

export function detectVendorIntent(text: string, intentHint?: string): VendorIntent {
  const lower = normalizeIndicDigits(text).toLowerCase().trim();
  if (isUndoCommand(lower)) return 'undo_last';
  if (isQueryCommand(lower)) return 'query_hisaab';

  const { hasAddKeyword, hasDeliveryVerb, hasFlatReference, hasCustomerReference } =
    hasVendorFlatOrCustomerSignal(lower, true);

  const hasQuantityWord = Boolean(
    lower.match(
      /(?:^|\s|[,\.!?])(?:litre|liter|लीटर|can|cans|कैन|जार|l|dedh|dhaai|sawa|paune|aadha|દોઢ|અઢી|પોણા|સવા|દૂધ|પાણી|पाणी|दीड|अडीच|पावणे|सव्वा)(?:\s|$|[,\.!?])/i
    ) ||
      lower.match(
        /(?:^|\s|[,\.!?])\d+(?:\.\d+)?\s*(?:litre|liter|लीटर|can|cans|l|લિટર|લીટર)(?:\s|$|[,\.!?])/i
      )
  );

  if (
    intentHint === 'ask' &&
    (lower.includes('?') ||
      /\b(?:hisaab|hisab|kitna|kitne|kitni|bill|total|balance|vasooli|baaki|pending|due|ketla|ketlu|kiti|how much|batao|dikhao)\b/i.test(
        lower
      ) ||
      ((hasFlatReference || hasCustomerReference) && !hasDeliveryVerb && !hasQuantityWord))
  ) {
    return 'query_hisaab';
  }

  if (
    intentHint === 'add_flat' &&
    (hasFlatReference || hasCustomerReference) &&
    !hasDeliveryVerb &&
    !hasQuantityWord
  ) {
    return 'add_customer';
  }

  if (hasAddKeyword && (hasFlatReference || hasCustomerReference) && !hasDeliveryVerb) {
    return 'add_customer';
  }

  return 'vendor_delivery';
}

export function parseAddCustomer(rawTranscript: string): ParseResult {
  const text = normalizeIndicDigits(rawTranscript).trim();

  let flatNumber = '';
  const flatFullMatch = text.match(
    /(?:flat|फ्लैट|फ्लॅट|ફ્લેટ)?\s*(?:number|no|नं|नंबर|नम्बर|નંબર|નં)?\s*([a-zA-Z]-\d{2,4}|\d{3,4})\s*(?:flat|फ्लैट|फ्लॅट|ફ્લેટ|number|no|नं|नंबर|नम्बर|નંબર)?/i
  );
  if (flatFullMatch) {
    flatNumber = `Flat ${flatFullMatch[1].toUpperCase()}`;
  }

  let customerName = 'Resident';
  const honorificMatch = text.match(
    /(?:^|\s)([a-zA-Z\u0900-\u097F\u0A80-\u0AFF]{2,30})\s*(ji|जी|bhai|भाई|bhaiya|भैया|ભાઈ|uncle|अंकल|aunty|आंटी|saheb|साहब|साहेब|સાહેબ|sir|सर|ben|बहन|બહેન)(?:\s|$|[,\.!?])/i
  );
  if (honorificMatch) {
    const rawName = honorificMatch[1].trim();
    const honorific = honorificMatch[2].trim();
    const isIndic = Boolean(rawName.match(/[\u0900-\u097F\u0A80-\u0AFF]/));
    customerName = isIndic
      ? `${rawName} ${honorific}`
      : `${rawName.charAt(0).toUpperCase() + rawName.slice(1)} ${honorific.charAt(0).toUpperCase() + honorific.slice(1)}`;
  } else {
    const stopWords = new Set([
      'add', 'naya', 'new', 'jodo', 'jodein', 'jodna', 'karo', 'karna', 'ko', 'mein', 'me', 'ka', 'ki', 'ke',
      'par', 'customer', 'grahak', 'flat', 'number', 'no', 'phone', 'mobile', 'milk', 'water', 'doodh', 'paani',
      'फ्लैट', 'फ्लॅट', 'ग्राहक', 'जोड़ो', 'जोड़ो', 'जोड़ें', 'जोडा', 'ऐड', 'नया', 'नवीन', 'करो', 'को', 'में', 'का', 'की', 'के', 'पर',
      'ફ્લેટ', 'ગ્રાહક', 'નવો', 'ઉમેરો', 'જોડો', 'ને', 'નો', 'ની', 'માં',
      'daily', 'regular', 'roz', 'roj', 'quantity', 'litres', 'litre', 'लीटर', 'can', 'cans',
    ]);
    const remaining = text
      .replace(/[,;:\.!\?]/g, '')
      .split(/\s+/)
      .filter((tok) => {
        const lower = tok.toLowerCase();
        if (stopWords.has(lower)) return false;
        if (lower.match(/^\d+(?:\.\d+)?$/)) return false;
        if (lower.match(/^[a-z]-\d+$/i)) return false;
        return tok.length >= 2;
      });
    if (remaining.length > 0) {
      customerName = remaining.map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
    }
  }

  let dailyQuantity: number | undefined;
  const dailyMatch = text.match(
    /(?:daily|regular|roz|roj|har roz|roz ka|प्रतिदिन|रोज़|रोज|डेली)\s*(?:quantity|supply)?\s*([a-zA-Z0-9\.\u0900-\u097F\u0A80-\u0AFF]+(?:\s+[a-zA-Z0-9\.\u0900-\u097F\u0A80-\u0AFF]+)?)/i
  );
  if (dailyMatch) {
    const extracted = extractNumber(dailyMatch[1]);
    if (extracted !== null && extracted > 0) {
      dailyQuantity = extracted;
    }
  }

  const phoneMatch = text.match(/\b([6-9]\d{9})\b/);
  const phone = phoneMatch ? phoneMatch[1] : undefined;

  const hasValidIdentity = Boolean(flatNumber) || customerName !== 'Resident';
  const displayFlat = flatNumber || 'New Flat';
  const isHindiScript = Boolean(customerName.match(/[\u0900-\u097F]/));

  const spokenResponseHindi = isHindiScript
    ? dailyQuantity
      ? `${displayFlat} ${customerName} (रोज़ ${dailyQuantity}L) आपके डिलीवरी रूट में जुड़ गए हैं!`
      : `${displayFlat} ${customerName} को आपके डिलीवरी रूट में जोड़ दिया गया है!`
    : dailyQuantity
    ? `${displayFlat} ${customerName} (Daily ${dailyQuantity}L) aapke route mein jud gaye hain!`
    : `${displayFlat} ${customerName} aapke delivery route mein jud gaye hain!`;

  const spokenResponseEnglish = dailyQuantity
    ? `Added ${displayFlat} ${customerName} (Daily ${dailyQuantity}L) to your delivery route!`
    : `Added ${displayFlat} ${customerName} to your delivery route!`;

  const newCustomer: NewCustomerPayload = { flatNumber, customerName, dailyQuantity, phone };

  return {
    success: hasValidIdentity,
    intent: 'add_customer',
    transcript: rawTranscript,
    items: [],
    newCustomer,
    method: 'rule_based',
    spokenResponseHindi,
    spokenResponseEnglish,
  };
}

export function parseVendorDelivery(rawTranscript: string, defaultUnit: string = 'litres'): ParseResult {
  const normalized = normalizeIndicDigits(rawTranscript);
  const lowerAll = normalized.toLowerCase();

  // Never misinterpret household "add vendor" commands as route flats
  if (
    lowerAll.includes('naya vendor') ||
    lowerAll.includes('add vendor') ||
    lowerAll.includes('vendor add') ||
    lowerAll.includes('new vendor') ||
    lowerAll.includes('vendor jodo') ||
    lowerAll.includes('વેન્ડર') ||
    lowerAll.includes('विक्रेता')
  ) {
    return {
      success: false,
      intent: 'vendor_delivery',
      transcript: rawTranscript,
      items: [],
      deliveries: [],
      method: 'rule_based',
      spokenResponseHindi: 'Aap abhi Vyapari Mode mein hain. Naya household vendor add karne ke liye Ghar Mode chunein.',
      spokenResponseEnglish: 'You are in Vendor Mode. Switch to Household Mode to add a household vendor.',
    };
  }

  // Strip currency amounts ("rate 500 rupaye") before matching 3-4 digit flat numbers
  const sanitized = normalized
    .replace(/(?:rate|kimat|price|rs\.?|₹|inr)\s*\d+(?:\.\d+)?/gi, ' ')
    .replace(/\d+(?:\.\d+)?\s*(?:rupaye|rupee|rupees|rs\.?|inr|₹|रुपये|रूपये|રૂપિયા|paise|पैसे|પૈસા)/gi, ' ');

  const inferUnit = (segLower: string): string => {
    if (segLower.match(/(?:^|\s|[,\.!?])(?:water|can|cans|paani|जार|कैन|पानी|પાણી|કેન)(?:\s|$|[,\.!?])/i)) return 'cans';
    if (segLower.match(/(?:^|\s|[,\.!?])(?:tiffin|dabba|meal|meals|thali|टिफिन|डबा)(?:\s|$|[,\.!?])/i)) return 'meals';
    if (segLower.match(/(?:^|\s|[,\.!?])(?:kapde|piece|pieces|shirt|pant|press|iron|कपड़े|शर्ट)(?:\s|$|[,\.!?])/i)) return 'pieces';
    if (segLower.match(/(?:^|\s|[,\.!?])(?:doodh|milk|litre|liter|litres|liters|दूध|દૂધ|लीटर|लिटर|લિટર)(?:\s|$|[,\.!?])/i)) return 'litres';
    return defaultUnit;
  };

  const deliveries: VendorDeliveryItem[] = [];
  const segments = sanitized
    .split(
      /[,;\n]|(?:\s+(?:aur|और|અને|आणि)\s+)|\s+(?=(?:flat|फ्लैट|ફ્લેટ|फ्लॅट)\s*(?:\d|[a-z])|\d{3,4}\s*(?:mein|me|માં|मध्ये|dedh|dhaai|do|ek|be|tran|chhutti|રજા))/i
    )
    .map((s) => s.trim())
    .filter(Boolean);

  const extractFromChunk = (chunk: string) => {
    const segLower = chunk.toLowerCase();
    const flatMatch = chunk.match(FLAT_RE);
    const nameMatch = chunk.match(NAME_RE);
    if (!flatMatch && !nameMatch) return;

    const isAbsent = Boolean(segLower.match(ABSENT_RE));
    const isExtra = Boolean(segLower.match(EXTRA_RE));
    const unit = inferUnit(segLower);

    let segForNumber = chunk;
    if (flatMatch) segForNumber = segForNumber.replace(flatMatch[0], '');
    if (nameMatch) segForNumber = segForNumber.replace(nameMatch[0], '');

    const qty = isAbsent ? 0 : extractNumber(segForNumber) ?? 1;
    const flatNum = flatMatch ? `Flat ${flatMatch[1].toUpperCase()}` : '';
    const custName = nameMatch
      ? nameMatch[1].match(/[\u0900-\u097F\u0A80-\u0AFF]/)
        ? `${nameMatch[1]} जी`
        : `${nameMatch[1].charAt(0).toUpperCase() + nameMatch[1].slice(1)} Ji`
      : undefined;

    deliveries.push({
      flatNumber: flatNum || custName || '',
      customerName: custName,
      quantity: qty,
      unit,
      action: isAbsent ? 'absent' : isExtra ? 'extra' : 'received',
      isExtra,
    });
  };

  for (const seg of segments) {
    extractFromChunk(seg);
  }
  if (deliveries.length === 0) {
    extractFromChunk(sanitized);
  }

  const spokenParts = deliveries.map((d) => {
    const label = d.customerName || d.flatNumber;
    if (d.action === 'absent') return `${label} chhutti`;
    const unitTag = d.unit === 'cans' ? ' can' : d.unit === 'meals' ? ' tiffin' : d.unit === 'pieces' ? ' pcs' : 'L';
    return d.isExtra ? `${label} ko ${d.quantity}${unitTag} extra` : `${label} ${d.quantity}${unitTag}`;
  });

  return {
    success: deliveries.length > 0,
    intent: 'vendor_delivery',
    transcript: rawTranscript,
    items: [],
    deliveries,
    method: 'rule_based',
    spokenResponseHindi:
      deliveries.length > 0
        ? `Vyapari hisaab note ho gaya: ${spokenParts.join(', ')}!`
        : 'Flat number ya customer ka naam samajh nahi aaya.',
    spokenResponseEnglish:
      deliveries.length > 0
        ? `Route delivery logged: ${spokenParts.join(', ')}!`
        : 'Could not identify a flat number or customer name.',
  };
}

export function parseVendorQuery(rawTranscript: string): ParseResult {
  const normalized = normalizeIndicDigits(rawTranscript);
  const lower = normalized.toLowerCase();

  const flatMatch = normalized.match(FLAT_RE);
  const nameMatch = normalized.match(NAME_RE);

  const query: QueryPayload = {
    targetFlat: flatMatch ? `Flat ${flatMatch[1].toUpperCase()}` : undefined,
    targetCustomer: nameMatch ? nameMatch[1].trim() : undefined,
    queryType:
      lower.includes('pending') || lower.includes('baaki') || lower.includes('due') || lower.includes('vasooli')
        ? 'pending_items'
        : 'total_spend',
    timeframe:
      lower.includes('aaj') || lower.includes('today') || lower.includes('आज') || lower.includes('આજે')
        ? 'today'
        : 'current_month',
  };

  return {
    success: true,
    intent: 'query_hisaab',
    transcript: rawTranscript,
    items: [],
    query,
    method: 'rule_based',
    spokenResponseHindi: 'Route hisaab check kar rahe hain...',
    spokenResponseEnglish: 'Checking route receivables...',
  };
}

export function parseVendorTranscript(
  rawTranscript: string,
  defaultUnit: string = 'litres',
  intentHint?: string
): ParseResult {
  const intent = detectVendorIntent(rawTranscript, intentHint);
  if (intent === 'undo_last') {
    return {
      success: true,
      intent: 'undo_last',
      transcript: rawTranscript,
      items: [],
      method: 'rule_based',
      spokenResponseHindi: 'पिछली रूट डिलीवरी रद्द की जा रही है...',
      spokenResponseEnglish: 'Reversing previous route delivery...',
    };
  }
  if (intent === 'add_customer') return parseAddCustomer(rawTranscript);
  if (intent === 'query_hisaab') return parseVendorQuery(rawTranscript);
  return parseVendorDelivery(rawTranscript, defaultUnit);
}

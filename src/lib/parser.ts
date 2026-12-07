/**
 * Backwards-compatible parser facade.
 *
 * Delegates directly to the strictly isolated bounded-context parsers:
 *  - `src/lib/nlp/household-parser.ts` (Ghar Ka Hisaab)
 *  - `src/lib/nlp/vendor-parser.ts`    (Vyapari Route Delivery)
 *
 * New endpoints should import `parseHouseholdTranscript` or `parseVendorTranscript`
 * directly so cross-persona intents are impossible at compile time.
 */
import { extractNumber, isQueryCommand, isUndoCommand, normalizeIndicDigits } from './nlp/shared';
import {
  detectHouseholdIntent,
  isAddVendorCommand,
  parseAddVendor,
  parseDoorstepEntries,
  parseHouseholdQuery,
  parseHouseholdTranscript,
} from './nlp/household-parser';
import {
  detectVendorIntent,
  hasVendorFlatOrCustomerSignal,
  parseAddCustomer,
  parseVendorDelivery,
  parseVendorQuery,
  parseVendorTranscript,
} from './nlp/vendor-parser';
import type { ParseResult, UserIntent } from '@/types';

export {
  extractNumber,
  parseAddVendor,
  parseAddCustomer,
  parseVendorDelivery,
  parseHouseholdTranscript,
  parseVendorTranscript,
};

export function parseQueryHisaab(rawTranscript: string, role?: 'household' | 'vendor'): ParseResult {
  return role === 'vendor' ? parseVendorQuery(rawTranscript) : parseHouseholdQuery(rawTranscript);
}

export function detectIntent(text: string, role?: 'household' | 'vendor', intentHint?: string): UserIntent {
  if (role === 'household') return detectHouseholdIntent(text, intentHint);
  if (role === 'vendor') return detectVendorIntent(text, intentHint);

  // Legacy auto-detect mode (only when caller omits role explicitly)
  const lower = normalizeIndicDigits(text).toLowerCase().trim();
  if (isUndoCommand(lower)) return 'undo_last';
  if (isAddVendorCommand(lower)) return 'add_vendor';
  if (isQueryCommand(lower)) return 'query_hisaab';

  const { hasAddKeyword, hasDeliveryVerb, hasFlatReference, hasCustomerReference } =
    hasVendorFlatOrCustomerSignal(lower, false);

  if (hasAddKeyword && (hasFlatReference || hasCustomerReference) && !hasDeliveryVerb) {
    return 'add_customer';
  }

  const hasQuantityWord = Boolean(
    lower.match(
      /(?:^|\s|[,\.!?])(?:litre|liter|लीटर|can|cans|कैन|जार|l|dedh|dhaai|sawa|paune|aadha|દોઢ|અઢી|પોણા|સવા|દૂધ|પાણી|पाणी|दीड|अडीच|पावणे|सव्वा)(?:\s|$|[,\.!?])/i
    ) || lower.match(/(?:^|\s|[,\.!?])\d+(?:\.\d+)?\s*(?:litre|liter|लीटर|can|cans|l|લિટર|લીટર)(?:\s|$|[,\.!?])/i)
  );

  if (
    (hasFlatReference || hasCustomerReference) &&
    (hasDeliveryVerb ||
      hasQuantityWord ||
      lower.includes('doodh') ||
      lower.includes('दूध') ||
      lower.includes('દૂધ') ||
      lower.includes('extra') ||
      lower.includes('एक्स्ट्रा'))
  ) {
    return 'vendor_delivery';
  }

  return 'log_entry';
}

export function parseRuleBased(
  rawTranscript: string,
  role?: 'household' | 'vendor',
  defaultVendorUnit: string = 'litres',
  intentHint?: string
): ParseResult {
  if (role === 'household') return parseHouseholdTranscript(rawTranscript, intentHint);
  if (role === 'vendor') return parseVendorTranscript(rawTranscript, defaultVendorUnit, intentHint);

  // Legacy auto-detect mode when role is omitted
  const intent = detectIntent(rawTranscript);
  if (intent === 'undo_last') {
    return {
      success: true,
      intent: 'undo_last',
      transcript: rawTranscript,
      items: [],
      method: 'rule_based',
      spokenResponseHindi: 'पिछली एंट्री रद्द की जा रही है...',
      spokenResponseEnglish: 'Reversing previous entry...',
    };
  }
  if (intent === 'add_vendor') return parseAddVendor(rawTranscript);
  if (intent === 'add_customer') return parseAddCustomer(rawTranscript);
  if (intent === 'query_hisaab') return parseHouseholdQuery(rawTranscript);
  if (intent === 'vendor_delivery') return parseVendorDelivery(rawTranscript, defaultVendorUnit);
  return parseDoorstepEntries(rawTranscript);
}

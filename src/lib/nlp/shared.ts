/**
 * Shared low-level vernacular utilities used by both the Household and Vendor parsers.
 * Contains ZERO persona-specific intent routing logic.
 */
import { NUMBER_WORDS } from '@/lib/slang-map';

const DEVANAGARI_DIGITS = '०१२३४५६७८९';
const GUJARATI_DIGITS = '૦૧૨૩૪૫૬૭૮૯';

export function normalizeIndicDigits(text: string): string {
  return text
    .replace(/[०-९]/g, (d) => DEVANAGARI_DIGITS.indexOf(d).toString())
    .replace(/[૦-૯]/g, (d) => GUJARATI_DIGITS.indexOf(d).toString());
}

/**
 * Extracts numeric quantity from Hindi/Gujarati/Marathi/English words or digits.
 * Handles "dedh" (1.5), "dhaai" (2.5), "paune do" (1.75), "sawa" (1.25), "aadha" (0.5), "500", etc.
 */
export function extractNumber(text: string): number | null {
  const clean = normalizeIndicDigits(text).toLowerCase().trim();

  // 1. "paune <number>" -> number - 0.25
  const pauneMatch = clean.match(/(?:paune|पौने|પોણા|પોણો|पावणे)\s+([a-z\u0900-\u097F\u0A80-\u0AFF0-9]+)/i);
  if (pauneMatch) {
    const nextWord = pauneMatch[1];
    const baseNum = NUMBER_WORDS[nextWord] || parseFloat(nextWord);
    if (!isNaN(baseNum)) {
      return Math.max(0.25, baseNum - 0.25);
    }
  }

  // 2. "sawa <number>" -> number + 0.25
  const sawaMatch = clean.match(/(?:sawa|सवा|સવા|सव्वा)\s+([a-z\u0900-\u097F\u0A80-\u0AFF0-9]+)/i);
  if (sawaMatch) {
    const nextWord = sawaMatch[1];
    const baseNum = NUMBER_WORDS[nextWord] || parseFloat(nextWord);
    if (!isNaN(baseNum)) {
      return baseNum + 0.25;
    }
  }

  // 3. Multi-word hundreds & thousands
  const hundredMatch = clean.match(
    /(?:^|\s)(ek|do|teen|char|chaar|paanch|panch|chhe|saat|aath|nau|das|એક|બે|ત્રણ|ચાર|પાંચ|छह|સાત|આઠ|નવ|દસ|एक|दो|तीन|चार|पांच)\s*(?:sau|so|सौ|સો)(?:\s|$|[,\.!?])/i
  );
  if (hundredMatch) {
    const mult = NUMBER_WORDS[hundredMatch[1].toLowerCase()] || 1;
    return mult * 100;
  }

  const thousandMatch = clean.match(
    /(?:^|\s)(ek|do|teen|char|chaar|paanch|panch|એક|બે|ત્રણ|ચાર|પાંચ|एक|दो|तीन|चार|पांच)\s*(?:hazaar|hazar|हजार|હજાર)(?:\s|$|[,\.!?])/i
  );
  if (thousandMatch) {
    const mult = NUMBER_WORDS[thousandMatch[1].toLowerCase()] || 1;
    return mult * 1000;
  }

  // 4. Standalone direct word match (prioritize >= 100 or fractional words)
  for (const [w, val] of Object.entries(NUMBER_WORDS)) {
    const regex = new RegExp(`(?:^|\\s|[,\\.!?])${w}(?:\\s|$|[,\\.!?])`, 'i');
    if (regex.test(clean)) {
      if (val >= 100 || val % 1 !== 0) {
        return val;
      }
    }
  }

  // 5. Digits (e.g. 500, 1.5, 2, 40)
  const digitMatch = clean.match(/(\d+(?:\.\d+)?)/);
  if (digitMatch) {
    return parseFloat(digitMatch[1]);
  }

  // 6. Direct word match
  for (const word of clean.split(/\s+/)) {
    if (NUMBER_WORDS[word] !== undefined) {
      return NUMBER_WORDS[word];
    }
  }

  return null;
}

export function isUndoCommand(lower: string): boolean {
  return Boolean(
    lower.match(/(?:^|\s|[,\.!?])(?:undo|cancel|radd|रद्द|વાપસ|રદ)(?:\s|$|[,\.!?])/i) ||
      lower.includes('undo') ||
      lower.includes('cancel') ||
      lower.includes('radd') ||
      lower.includes('रद्द') ||
      lower.includes('રદ') ||
      lower.includes('मागे घ्या') ||
      lower.includes('वापस लो') ||
      lower.includes('hata do') ||
      lower.includes('hatao') ||
      lower.includes('delete karo') ||
      lower.includes('galat ho gaya') ||
      lower.includes('galti se') ||
      lower.includes('arrey galat') ||
      lower.includes('bhool jao') ||
      lower.includes('ભૂલ થઈ') ||
      lower.includes('चूक झाली') ||
      lower.includes('pichhla') ||
      lower.includes('pichli')
  );
}

export function isQueryCommand(lower: string): boolean {
  return (
    lower.includes('kitna hua') ||
    lower.includes('kitna bill') ||
    lower.includes('kitna baaki') ||
    lower.includes('kitne baaki') ||
    lower.includes('kitne paise') ||
    lower.includes('kitna kharch') ||
    lower.includes('kitna balance') ||
    lower.includes('kitna pending') ||
    lower.includes('kitna due') ||
    lower.includes('kitna lena') ||
    lower.includes('kitni vasooli') ||
    lower.includes('pending balance') ||
    lower.includes('balance batao') ||
    lower.includes('total due') ||
    lower.includes('total vasooli') ||
    lower.includes('hisaab batao') ||
    lower.includes('hisaab kitna') ||
    lower.includes('total kitna') ||
    lower.includes('kitne bache') ||
    lower.includes('kitne kapde') ||
    lower.includes('total bill') ||
    lower.includes('how much') ||
    lower.includes('what is my total') ||
    lower.includes('balance is remaining') ||
    lower.includes('how much is') ||
    lower.includes('કેટલો થયો') ||
    lower.includes('કેટલું બિલ') ||
    lower.includes('કેટલા બાકી') ||
    lower.includes('કેટલો હિસાબ') ||
    lower.includes('કેટલા રૂપિયા') ||
    lower.includes('किती बिल') ||
    lower.includes('किती झाले') ||
    lower.includes('किती पैसे') ||
    lower.includes('हिशोब सांगा')
  );
}

export const CATEGORY_META: Record<string, { icon: string; color: string; defaultUnit: string }> = {
  milk: { icon: '🥛', color: '#3B82F6', defaultUnit: 'litres' },
  water: { icon: '💧', color: '#06B6D4', defaultUnit: 'cans' },
  laundry: { icon: '👔', color: '#8B5CF6', defaultUnit: 'pieces' },
  maid: { icon: '🧹', color: '#F59E0B', defaultUnit: 'day' },
  tiffin: { icon: '🍱', color: '#10B981', defaultUnit: 'meals' },
  newspaper: { icon: '📰', color: '#64748B', defaultUnit: 'copies' },
  car_wash: { icon: '🚗', color: '#059669', defaultUnit: 'month' },
  cook: { icon: '👨‍🍳', color: '#EA580C', defaultUnit: 'month' },
  driver: { icon: '🚙', color: '#4F46E5', defaultUnit: 'month' },
  gardener: { icon: '🪴', color: '#16A34A', defaultUnit: 'month' },
  custom: { icon: '🏷️', color: '#6B7280', defaultUnit: 'units' },
};

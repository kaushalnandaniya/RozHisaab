/**
 * Deterministic customer (flat) matching for the vendor route book.
 *
 * The old implementation used SQL `contains` with OR-ed conditions, so
 * "Flat 40" matched "Flat 402", "402" matched "Flat 1402", empty cleanName
 * matched the first row in the table, and Devanagari/Gujarati names failed to
 * match Latin customer names in SQLite.
 *
 * Rules (in order):
 *  1. If the spoken target contains a flat number, match ONLY on an exact,
 *     normalised flat number (e.g. "402", "B104").
 *  2. Otherwise match on the resident name with honorifics removed:
 *     a) exact normalized match
 *     b) unique cross-script phonetic match (Devanagari/Gujarati <-> Latin)
 *     c) unique prefix/word match (len >= 3)
 *  If ambiguous (>1 match) or unmatched, return null — never guess with money.
 */

const DEVANAGARI_DIGITS = '०१२३४५६७८९';
const GUJARATI_DIGITS = '૦૧૨૩૪૫૬૭૮૯';

const HONORIFIC_TOKENS = new Set([
  'ji', 'jee', 'bhai', 'bhaiya', 'bhaiyya', 'didi', 'ben', 'bahen', 'aunty', 'auntie', 'uncle',
  'sir', 'madam', 'saheb', 'sahab', 'mr', 'mrs', 'ms', 'flat', 'number', 'no', 'num',
  'ko', 'ne', 'ka', 'ki', 'ke', 'mein', 'me',
  'जी', 'भाई', 'भैया', 'दीदी', 'साहब', 'अंकल', 'आंटी', 'सर', 'फ्लैट', 'फ्लॅट', 'नंबर', 'को', 'ने', 'का', 'की', 'में',
  'ભાઈ', 'જી', 'બહેન', 'સાહેબ', 'ફ્લેટ', 'નંબર', 'ને', 'નો', 'ની', 'માં',
]);

export function normalizeDigits(s: string): string {
  return s
    .replace(/[०-९]/g, (d) => String(DEVANAGARI_DIGITS.indexOf(d)))
    .replace(/[૦-૯]/g, (d) => String(GUJARATI_DIGITS.indexOf(d)));
}

/** "Flat 402" -> "402", "B-104" -> "B104", "फ्लैट ४०२" -> "402", "Sharma Ji" -> null */
export function normalizeFlat(value: string | null | undefined): string | null {
  if (!value) return null;
  const text = normalizeDigits(value).toUpperCase();
  const match = text.match(/(?:^|[^A-Z0-9])([A-Z])?\s*-?\s*(\d{1,4})(?![0-9])/);
  if (!match) return null;
  return `${match[1] || ''}${match[2]}`;
}

/** "Gupta Ji" -> "gupta", "गुप्ता जी" -> "गुप्ता" */
export function normalizeName(value: string | null | undefined): string {
  if (!value) return '';
  return normalizeDigits(value)
    .toLowerCase()
    .replace(/[.,!?()"':;]/g, ' ')
    .split(/\s+/)
    .filter((tok) => tok && !HONORIFIC_TOKENS.has(tok))
    .join(' ')
    .trim();
}

const INDIC_MAP: Record<string, string> = {
  // Devanagari vowels & matras
  'अ': 'a', 'आ': 'a', 'इ': 'i', 'ई': 'i', 'उ': 'u', 'ऊ': 'u', 'ए': 'e', 'ऐ': 'e', 'ओ': 'o', 'औ': 'o',
  'ा': 'a', 'ि': 'i', 'ी': 'i', 'ु': 'u', 'ू': 'u', 'े': 'e', 'ै': 'e', 'ो': 'o', 'ौ': 'o', 'ृ': 'r',
  'ं': 'n', 'ँ': 'n', '्': '', '़': '',
  // Devanagari consonants
  'क': 'k', 'ख': 'k', 'ग': 'g', 'घ': 'g', 'च': 'c', 'छ': 'c', 'ज': 'j', 'झ': 'j',
  'ट': 't', 'ठ': 't', 'ड': 'd', 'ढ': 'd', 'ण': 'n', 'त': 't', 'थ': 't', 'द': 'd', 'ध': 'd', 'न': 'n',
  'प': 'p', 'फ': 'f', 'ब': 'b', 'भ': 'b', 'म': 'm', 'य': 'y', 'र': 'r', 'ल': 'l', 'ळ': 'l',
  'व': 'v', 'श': 's', 'ष': 's', 'स': 's', 'ह': 'h',
  // Gujarati vowels & matras
  'અ': 'a', 'આ': 'a', 'ઇ': 'i', 'ઈ': 'i', 'ઉ': 'u', 'ઊ': 'u', 'એ': 'e', 'ઐ': 'e', 'ઓ': 'o', 'ઔ': 'o',
  'ા': 'a', 'િ': 'i', 'ી': 'i', 'ુ': 'u', 'ૂ': 'u', 'ે': 'e', 'ૈ': 'e', 'ો': 'o', 'ૌ': 'o', 'ૃ': 'r',
  'ં': 'n', 'ઁ': 'n', '્': '', '઼': '',
  // Gujarati consonants
  'ક': 'k', 'ખ': 'k', 'ગ': 'g', 'ઘ': 'g', 'ચ': 'c', 'છ': 'c', 'જ': 'j', 'ઝ': 'j',
  'ટ': 't', 'ઠ': 't', 'ડ': 'd', 'ઢ': 'd', 'ણ': 'n', 'ત': 't', 'થ': 't', 'દ': 'd', 'ધ': 'd', 'ન': 'n',
  'પ': 'p', 'ફ': 'f', 'બ': 'b', 'ભ': 'b', 'મ': 'm', 'ય': 'y', 'ર': 'r', 'લ': 'l', 'ળ': 'l',
  'વ': 'v', 'શ': 's', 'ષ': 's', 'સ': 's', 'હ': 'h',
};

/**
 * Collapses Latin, Devanagari, and Gujarati names to a consonant-dominant phonetic key
 * so "गुप्ता" == "gupta" ("gpt"), "शर्मा" == "sharma" ("srm"), "પટેલ" == "patel" ("ptl").
 */
export function phoneticKey(name: string): string {
  let latin = '';
  for (const ch of name.toLowerCase()) {
    latin += INDIC_MAP[ch] ?? ch;
  }
  return latin
    .replace(/[^a-z]/g, '')
    .replace(/ph/g, 'f')
    .replace(/sh/g, 's')
    .replace(/ch/g, 'c')
    .replace(/[aeiou]/g, '')
    .replace(/w/g, 'v')
    .replace(/z/g, 'j')
    .replace(/q/g, 'k')
    .replace(/(.)\1+/g, '$1');
}

export interface MatchableCustomer {
  flatNumber: string;
  customerName: string;
}

export function findCustomerMatch<T extends MatchableCustomer>(
  customers: T[],
  target: { flatNumber?: string | null; customerName?: string | null }
): T | null {
  const spokenFlat = normalizeFlat(target.flatNumber) || normalizeFlat(target.customerName);

  // 1. Flat number given -> exact flat match only (never fall back to fuzzy names)
  if (spokenFlat) {
    return customers.find((c) => normalizeFlat(c.flatNumber) === spokenFlat) || null;
  }

  // 2. Name-based match
  const spokenName = normalizeName(target.customerName || target.flatNumber);
  if (spokenName.length < 2) return null;

  // 2a. Exact normalized match
  const exact = customers.filter((c) => normalizeName(c.customerName) === spokenName);
  if (exact.length === 1) return exact[0];
  if (exact.length > 1) return null; // ambiguous — don't guess with money

  // 2b. Cross-script / phonetic skeleton match (handles "गुप्ता जी" <-> "Gupta Ji", "પટેલ" <-> "Patel")
  const spokenKey = phoneticKey(spokenName);
  if (spokenKey.length >= 2) {
    const phonetic = customers.filter((c) => {
      const custKey = phoneticKey(normalizeName(c.customerName));
      return custKey.length >= 2 && custKey === spokenKey;
    });
    if (phonetic.length === 1) return phonetic[0];
    if (phonetic.length > 1) return null;
  }

  // 2c. Unambiguous prefix / token match
  if (spokenName.length < 3) return null;
  const partial = customers.filter((c) => {
    const name = normalizeName(c.customerName);
    return name.length > 0 && (
      name.startsWith(spokenName) ||
      spokenName.startsWith(name) ||
      name.split(' ').includes(spokenName)
    );
  });
  return partial.length === 1 ? partial[0] : null;
}

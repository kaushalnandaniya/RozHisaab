/**
 * Persona-Isolated AI Parser Wrappers.
 *
 * Exposes two physically separate entry points:
 *  - `parseHouseholdWithAI(transcript)` -> ONLY household intents & fallback
 *  - `parseVendorWithAI(transcript, defaultUnit)` -> ONLY vendor intents & fallback
 *
 * Plus `parseTranscript(transcript, role, defaultUnit)` for backwards compatibility.
 */
import { parseHouseholdTranscript } from './nlp/household-parser';
import { parseVendorTranscript } from './nlp/vendor-parser';
import { isIntentAllowed, normalizePersona, Persona } from './persona';
import type { ParseResult, UserIntent } from '@/types';

async function callGeminiJSON(prompt: string, apiKey: string): Promise<Record<string, any>> {
  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${apiKey}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: 'application/json' },
      }),
    }
  );
  if (!response.ok) throw new Error(`Gemini API error: ${response.statusText}`);
  const data = await response.json();
  const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!rawText) throw new Error('Empty response from Gemini');
  return JSON.parse(rawText);
}

export async function parseHouseholdWithAI(transcript: string, intentHint?: string): Promise<ParseResult> {
  const geminiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_AI_API_KEY;
  if (!geminiKey) {
    const result = parseHouseholdTranscript(transcript, intentHint);
    result.keyMissingNotice = 'Using offline household rule-based parser. Add GEMINI_API_KEY for LLM parsing.';
    return result;
  }

  const prompt = `You are RozHisaab Ghar Ka Hisaab, a voice assistant strictly for Indian households logging doorstep services (milk, 20L water cans + empty jars, presswala/laundry, maid, tiffin, newspaper).
${intentHint ? `Active user tab intent hint: "${intentHint}". Use this as contextual tie-breaker if ambiguous.` : ''}

ALLOWED INTENTS (STRICTLY ONLY THESE 4):
1. "log_entry": Daily household doorstep items received, skipped, empty jars returned, maid leaves, or cash advances.
   Output "items": [{ "vendorCategory": "milk" | "water" | "laundry" | "maid" | "tiffin" | "newspaper" | "custom", "vendorName": string, "quantity": number, "unit": string, "action": "received" | "given" | "absent" | "advance" | "returned" | "skipped", "emptyReturned"?: number, "advanceAmount"?: number, "notes"?: string }]
2. "add_vendor": Adding a new service provider to the household directory.
   Output "newVendor": { "displayName": string, "category": string, "unit": string, "unitRate": number, "vendorPhone"?: string, "icon": string, "color": string }
3. "query_hisaab": Asking about monthly spend, bill total, or pending jars/clothes.
   Output "query": { "targetCategory"?: string, "queryType": "total_spend" | "pending_items" | "vendor_summary", "timeframe": "current_month" | "today" | "all_time" }
4. "undo_last": Cancelling the last household doorstep log batch.

Input transcript: "${transcript}"

Respond strictly with JSON:
{
  "intent": "log_entry" | "add_vendor" | "query_hisaab" | "undo_last",
  "items"?: [...],
  "newVendor"?: {...},
  "query"?: {...},
  "spokenResponseHindi": string,
  "spokenResponseEnglish": string
}`;

  try {
    const parsed = await callGeminiJSON(prompt, geminiKey);
    const intent = parsed.intent as UserIntent;
    if (!intent || !isIntentAllowed(intent, 'household')) {
      return parseHouseholdTranscript(transcript, intentHint);
    }

    const hasPayload =
      intent === 'undo_last' ||
      intent === 'query_hisaab' ||
      (intent === 'log_entry' && Array.isArray(parsed.items) && parsed.items.length > 0) ||
      (intent === 'add_vendor' && Boolean(parsed.newVendor));

    return {
      success: hasPayload,
      intent,
      transcript,
      items: parsed.items || [],
      newVendor: parsed.newVendor,
      query: parsed.query,
      method: 'gemini',
      spokenResponseHindi: parsed.spokenResponseHindi || 'Aapka hisaab note ho gaya!',
      spokenResponseEnglish: parsed.spokenResponseEnglish || 'Saved to your household ledger!',
    };
  } catch (error) {
    console.warn('Gemini household parser failed, falling back to offline engine:', error);
    const fallback = parseHouseholdTranscript(transcript, intentHint);
    fallback.keyMissingNotice = 'Gemini query failed. Fell back to offline household parser.';
    return fallback;
  }
}

export async function parseVendorWithAI(
  transcript: string,
  defaultUnit: string = 'litres',
  intentHint?: string
): Promise<ParseResult> {
  const geminiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_AI_API_KEY;
  if (!geminiKey) {
    const result = parseVendorTranscript(transcript, defaultUnit, intentHint);
    result.keyMissingNotice = 'Using offline vendor rule-based parser. Add GEMINI_API_KEY for LLM parsing.';
    return result;
  }

  const prompt = `You are RozHisaab Vyapari Console, a voice assistant strictly for local Indian delivery vendors (milkman, water supplier, presswala, tiffin service) managing an apartment delivery route.
${intentHint ? `Active user tab intent hint: "${intentHint}". Use this as contextual tie-breaker if ambiguous.` : ''}

ALLOWED INTENTS (STRICTLY ONLY THESE 4):
1. "add_customer": Registering a flat/resident on the active delivery route.
   Output "newCustomer": { "flatNumber": string, "customerName": string, "dailyQuantity"?: number (ONLY if explicitly stated), "phone"?: string }
2. "vendor_delivery": Logging deliveries, extra items, or leaves (chhutti) for flats/customers on the route.
   Output "deliveries": [{ "flatNumber": string, "customerName"?: string, "quantity": number, "unit": "${defaultUnit}" | "litres" | "cans" | "pieces" | "meals", "action": "received" | "absent" | "extra", "isExtra": boolean }]
3. "query_hisaab": Asking about a flat's pending balance or total route receivables (vasooli).
   Output "query": { "targetFlat"?: string, "targetCustomer"?: string, "queryType": "total_spend" | "pending_items" | "vendor_summary", "timeframe": "current_month" | "today" | "all_time" }
4. "undo_last": Cancelling the last logged route delivery batch.

Input transcript: "${transcript}"

Respond strictly with JSON:
{
  "intent": "add_customer" | "vendor_delivery" | "query_hisaab" | "undo_last",
  "newCustomer"?: {...},
  "deliveries"?: [...],
  "query"?: {...},
  "spokenResponseHindi": string,
  "spokenResponseEnglish": string
}`;

  try {
    const parsed = await callGeminiJSON(prompt, geminiKey);
    const intent = parsed.intent as UserIntent;
    if (!intent || !isIntentAllowed(intent, 'vendor')) {
      return parseVendorTranscript(transcript, defaultUnit, intentHint);
    }

    const hasPayload =
      intent === 'undo_last' ||
      intent === 'query_hisaab' ||
      (intent === 'add_customer' && Boolean(parsed.newCustomer)) ||
      (intent === 'vendor_delivery' && Array.isArray(parsed.deliveries) && parsed.deliveries.length > 0);

    return {
      success: hasPayload,
      intent,
      transcript,
      items: [],
      deliveries: parsed.deliveries,
      newCustomer: parsed.newCustomer,
      query: parsed.query,
      method: 'gemini',
      spokenResponseHindi: parsed.spokenResponseHindi || 'Route delivery note ho gayi!',
      spokenResponseEnglish: parsed.spokenResponseEnglish || 'Saved to your route ledger!',
    };
  } catch (error) {
    console.warn('Gemini vendor parser failed, falling back to offline engine:', error);
    const fallback = parseVendorTranscript(transcript, defaultUnit, intentHint);
    fallback.keyMissingNotice = 'Gemini query failed. Fell back to offline vendor parser.';
    return fallback;
  }
}

export async function parseTranscript(
  transcript: string,
  role: Persona = 'household',
  defaultVendorUnit: string = 'litres',
  intentHint?: string
): Promise<ParseResult> {
  return normalizePersona(role) === 'vendor'
    ? parseVendorWithAI(transcript, defaultVendorUnit, intentHint)
    : parseHouseholdWithAI(transcript, intentHint);
}

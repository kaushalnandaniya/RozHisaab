/**
 * Persona (role) rules shared by the client and the server.
 *
 * RozHisaab has two completely separate workspaces:
 *  - household: a family logging what doorstep vendors delivered TO them
 *    (tables: Vendor, Entry)
 *  - vendor:    a doodhwala / paaniwala logging what they delivered to flats on a route
 *    (tables: Customer, CustomerDelivery)
 *
 * A voice command must never be able to write into the other persona's tables.
 * `PERSONA_INTENTS` is the single source of truth for what each persona may do;
 * it is enforced in the rule-based parser AND again in /api/parse (defence in depth,
 * because the optional Gemini parser can return any intent).
 */
import type { UserIntent } from '@/types';

export type Persona = 'household' | 'vendor';

export const PERSONA_INTENTS: Record<Persona, readonly UserIntent[]> = {
  household: ['log_entry', 'add_vendor', 'query_hisaab', 'undo_last'],
  vendor: ['vendor_delivery', 'add_customer', 'query_hisaab', 'undo_last'],
};

export function normalizePersona(value: unknown): Persona {
  return value === 'vendor' ? 'vendor' : 'household';
}

export function isIntentAllowed(intent: UserIntent, persona: Persona): boolean {
  return PERSONA_INTENTS[persona].includes(intent);
}

/** Per-trade units for the vendor (Vyapari) persona. */
export interface TradeMeta {
  unit: string;       // DB unit, e.g. "litres"
  short: string;      // compact label, e.g. "L"
  label: string;      // singular, e.g. "Litre"
  icon: string;
  item: string;       // invoice description
  spokenUnit: string; // used in Hindi confirmations
  slipTitle: string;
  cardLabel: string;
  quickSteps: number[];
}

const TRADES: Record<string, TradeMeta> = {
  milk: {
    unit: 'litres', short: 'L', label: 'Litre', icon: '🥛', item: 'Fresh Milk',
    spokenUnit: 'litre doodh', slipTitle: 'दूध का पर्चा (Daily Milk Delivery Calendar)',
    cardLabel: 'दूध कार्ड', quickSteps: [1, 1.5, 2],
  },
  water: {
    unit: 'cans', short: 'Cans', label: 'Can', icon: '💧', item: '20L Water Can',
    spokenUnit: 'can paani', slipTitle: 'पानी व जार का पर्चा (Daily Water Slip)',
    cardLabel: 'पानी पर्चा', quickSteps: [1, 2, 3],
  },
  laundry: {
    unit: 'pieces', short: 'Pcs', label: 'Piece', icon: '👔', item: 'Ironing',
    spokenUnit: 'kapde', slipTitle: 'कपड़े व प्रेस पर्चा (Ironing Slip)',
    cardLabel: 'प्रेस पर्चा', quickSteps: [2, 4, 6],
  },
  tiffin: {
    unit: 'meals', short: 'Meals', label: 'Meal', icon: '🍱', item: 'Tiffin Meal',
    spokenUnit: 'tiffin', slipTitle: 'टिफिन पर्चा (Daily Meal Slip)',
    cardLabel: 'टिफिन पर्चा', quickSteps: [1, 2, 3],
  },
};

export function tradeMeta(category?: string | null): TradeMeta {
  return TRADES[category || 'milk'] || TRADES.milk;
}

export function formatQty(qty: number): string {
  return Number.isInteger(qty) ? String(qty) : qty.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
}

const CATEGORY_LABELS: Record<string, string> = {
  milk: 'Milk & Dairy',
  water: '20L Water Cans',
  laundry: 'Presswala & Laundry',
  maid: 'House Help / Maid',
  tiffin: 'Tiffin Service',
  newspaper: 'Newspaper',
  car_wash: 'Car Wash',
  cook: 'Home Cook',
  driver: 'Driver',
  gardener: 'Gardener / Mali',
  custom: 'Custom Service',
};

export function formatCategoryLabel(category?: string | null): string {
  const key = (category || 'custom').toLowerCase();
  return CATEGORY_LABELS[key] || key.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

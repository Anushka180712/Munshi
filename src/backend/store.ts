// Tiny persistent store shared by every panel (and every open tab, via localStorage).
// This is the "mock backend": shops, ledger, orders, visits, WhatsApp, audit trail.
import { useSyncExternalStore } from 'react';
import { SHOPS, PRODUCTS, type Shop, type Product, type LocationKey, type NetworkKey } from './seed';
import type { LangKey } from '../i18n';

export type LineItem = { sku: string; name: string; qty: number; unit: 'peti'; rate: number; amount: number; packs: number };

export type Confirmation = {
  method: 'tap' | 'voice';
  at: number;
  gps: { lat: number; lng: number };
  distanceM: number;
  speakerScore?: number;
  speakerThreshold?: number;
  transcript?: string;
  intent?: 'yes' | 'no' | 'unclear';
  noisy?: boolean;
  verified: boolean;
  reason: string;
};

export type DraftStatus =
  | 'draft' // being read back to the rep
  | 'owner_approval' // waiting for the owner (credit limit etc.)
  | 'awaiting_shopkeeper' // sent on WhatsApp
  | 'confirmed' // shopkeeper verified yes
  | 'disputed' // shopkeeper said no / voice did not match
  | 'committed' // saved to books
  | 'cancelled';

export type Draft = {
  id: string;
  shopId: string;
  items: LineItem[];
  orderTotal: number;
  payment: { amount: number; mode: 'cash' | 'upi' | 'cheque' | 'none' };
  nextVisit: { date: string; label: string } | null;
  prevBalance: number;
  newBalance: number;
  notes: string[];
  version: number;
  changes: string[]; // what changed in the latest revision (for the "correction" highlight)
  status: DraftStatus;
  createdAt: number;
  updatedAt: number;
  ownerApproval?: { reason: string; status: 'pending' | 'approved' | 'rejected'; at?: number };
  wa?: { sentAt: number; deliveredAt?: number; readAt?: number; failed?: boolean; network: NetworkKey };
  confirmation?: Confirmation;
  committedAt?: number;
  receiptId?: string;
};

export type EventKind =
  | 'session' | 'rep' | 'munshi' | 'tool' | 'backend' | 'whatsapp' | 'confirm' | 'guard' | 'approval' | 'interrupt' | 'error' | 'summary';

export type TimelineEvent = {
  id: string;
  at: number;
  kind: EventKind;
  title: string;
  detail?: string;
  ms?: number;
  ok?: boolean;
  data?: unknown;
};

export type Metric = { at: number; kind: 'voice' | 'tool' | 'whatsapp' | 'confirm' | 'setup' | 'summary'; ms: number; label?: string };

export type OfflineNote = { id: string; at: number; location: string; seconds: number; status: 'queued' | 'syncing' | 'synced' | 'sent' | 'failed'; extracted?: string };
export type RoutePlan = { at: number; date: string; stops: { shopId: string; name: string; area: string; reasons: string[]; km: number }[]; totalKm: number; narrative?: string; model?: string };

export type Voiceprint = { shopId: string; vector: number[]; enrolledAt: number; seconds: number };

export type State = {
  shops: Shop[];
  products: Product[];
  drafts: Draft[];
  orders: { id: string; draftId: string; shopId: string; items: LineItem[]; total: number; at: number }[];
  ledger: { id: string; shopId: string; at: number; type: 'sale' | 'payment'; amount: number; mode?: string; balanceAfter: number; ref: string }[];
  visits: { id: string; shopId: string; date: string; label: string; bookedAt: number }[];
  receipts: { id: string; shopId: string; at: number; text: string; upi?: { link: string; amount: number } }[];
  offlineQueue: OfflineNote[];
  route?: RoutePlan;
  timeline: TimelineEvent[];
  metrics: Metric[];
  voiceprints: Voiceprint[];
  settings: { location: LocationKey; network: NetworkKey; speakerThreshold: number; kiranaNoise: boolean; counterNoise: boolean; lang: LangKey; bigText: boolean };
  live: { status: 'idle' | 'connecting' | 'live' | 'error'; model?: string; speaking?: boolean; listening?: boolean };
  transcript: { id: string; who: 'rep' | 'munshi' | 'system'; text: string; at: number; final?: boolean }[];
  activeDraftId?: string;
  ownerSummary?: { text: string; at: number; model?: string; ms?: number };
  waRetries: Record<string, number>;
  seq: number;
};

const KEY = 'munshi-state-v5';

function initial(): State {
  return {
    shops: structuredClone(SHOPS),
    products: structuredClone(PRODUCTS),
    drafts: [],
    orders: [],
    ledger: [],
    visits: [],
    receipts: [],
    timeline: [],
    metrics: [],
    voiceprints: [],
    settings: { location: 'at-sharma', network: '4g', speakerThreshold: 0.63, kiranaNoise: false, counterNoise: false, lang: 'hinglish', bigText: false },
    live: { status: 'idle' },
    transcript: [],
    waRetries: {},
    offlineQueue: [],
    seq: 100,
  };
}

function load(): State {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const init = initial();
      const s = { ...init, ...JSON.parse(raw) } as State;
      s.settings = { ...init.settings, ...s.settings };
      s.live = { status: 'idle' }; // a live session never survives a reload
      return s;
    }
  } catch {}
  return initial();
}

let state: State = typeof window === 'undefined' ? initial() : load();
const listeners = new Set<() => void>();
let saveTimer: number | undefined;

function emit() {
  listeners.forEach((l) => l());
  clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
    } catch {}
  }, 60);
}

if (typeof window !== 'undefined') {
  // Keep other tabs (e.g. the shopkeeper phone opened separately) in sync.
  window.addEventListener('storage', (e) => {
    if (e.key !== KEY || !e.newValue) return;
    const live = state.live;
    state = { ...JSON.parse(e.newValue), live };
    listeners.forEach((l) => l());
  });
}

export const store = {
  get: () => state,
  set(fn: (s: State) => void) {
    const next = structuredClone(state);
    fn(next);
    state = next;
    emit();
  },
  subscribe(l: () => void) {
    listeners.add(l);
    return () => listeners.delete(l);
  },
  reset(keepVoiceprints = true) {
    const vp = state.voiceprints;
    state = initial();
    if (keepVoiceprints) state.voiceprints = vp;
    emit();
  },
  nextId(prefix: string) {
    let id = '';
    store.set((s) => {
      s.seq += 1;
      id = `${prefix}-${s.seq}`;
    });
    return id;
  },
};

export function useStore<T>(sel: (s: State) => T): T {
  return useSyncExternalStore(store.subscribe, () => sel(state), () => sel(state));
}

export function log(kind: EventKind, title: string, extra: Partial<TimelineEvent> = {}) {
  const ev: TimelineEvent = { id: Math.random().toString(36).slice(2), at: Date.now(), kind, title, ...extra };
  store.set((s) => {
    s.timeline.push(ev);
    if (s.timeline.length > 300) s.timeline.splice(0, s.timeline.length - 300);
  });
  return ev;
}

export function metric(kind: Metric['kind'], ms: number, label?: string) {
  store.set((s) => {
    s.metrics.push({ at: Date.now(), kind, ms: Math.round(ms), label });
    if (s.metrics.length > 400) s.metrics.splice(0, s.metrics.length - 400);
  });
}

export const inr = (n: number) => '₹' + Math.round(n).toLocaleString('en-IN');

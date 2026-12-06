// Persistent store. Shared keys sync across phones (Firebase) and tabs (localStorage);
// local keys (session, settings, live audio state) stay on this device.
// This is the "mock backend": shops, ledger, orders, visits, confirmations, audit trail.
import { useSyncExternalStore } from 'react';
import { PRODUCTS, DEMO_SHOPS, DEMO_USERS, DEMO_LINKS, DEMO_ORDERS, type Shop, type Product, type User, type Link, type LocationKey, type NetworkKey } from './seed';
import type { LangKey } from '../i18n';

export type LineItem = { sku: string; name: string; qty: number; unit: 'peti' | 'packet'; rate: number; amount: number; packs: number; /** shopkeeper unticked it: cannot supply */ unavailable?: boolean; /** rep unticked it: not sent */ off?: boolean; /** what the rep asked for, when the shopkeeper changed the quantity */ askedQty?: number };
export type ChatMsg = { id: string; from: 'rep' | 'shop' | 'malik'; text: string; at: number; voiceId?: string };

export type Confirmation = {
  method: 'tap' | 'voice' | 'note';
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
  | 'shop_verified' // shopkeeper said yes but changed something → rep's final OK
  | 'confirmed' // shopkeeper verified yes
  | 'disputed' // shopkeeper said no / voice did not match
  | 'committed' // saved to books
  | 'cancelled';

export type SpecialReq = { id: string; text: string; qty?: string; by?: { date: string; label: string }; status: 'asked' | 'ok' | 'no' };

export type Draft = {
  id: string;
  shopId: string;
  repId?: string;
  items: LineItem[];
  messages?: ChatMsg[];
  /** Things not in the price list ("10 kg chocolate in 6 days?"). The shopkeeper says yes or no. */
  requests?: SpecialReq[];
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

export type Metric = { id?: string; at: number; kind: 'voice' | 'tool' | 'whatsapp' | 'confirm' | 'setup' | 'summary'; ms: number; label?: string };

export type OfflineNote = { id: string; at: number; location: string; seconds: number; status: 'queued' | 'syncing' | 'synced' | 'sent' | 'failed'; extracted?: string };
export type RoutePlan = { at: number; date: string; stops: { shopId: string; name: string; area: string; reasons: string[]; km: number }[]; totalKm: number; narrative?: string; model?: string };

export type Voiceprint = { shopId: string; vector: number[]; enrolledAt: number; seconds: number };

export type Session =
  | { role: 'rep'; userId: string; name: string }
  | { role: 'shop'; userId: string; shopId: string; name: string }
  | { role: 'owner'; userId: string; name: string }
  | { role: 'admin'; userId: string; name: string };

export type State = {
  // ── shared (synced across phones) ──
  users: User[];
  links: Link[];
  shops: Shop[];
  products: Product[];
  drafts: Draft[];
  orders: { id: string; draftId: string; shopId: string; items: LineItem[]; total: number; at: number }[];
  ledger: { id: string; shopId: string; at: number; type: 'sale' | 'payment'; amount: number; mode?: string; balanceAfter: number; ref: string }[];
  visits: { id: string; shopId: string; date: string; label: string; bookedAt: number }[];
  receipts: { id: string; shopId: string; at: number; text: string; upi?: { link: string; amount: number } }[];
  timeline: TimelineEvent[];
  metrics: Metric[];
  voiceprints: Voiceprint[];
  offlineQueue: OfflineNote[];
  route?: RoutePlan;
  ownerSummary?: { text: string; at: number; model?: string; ms?: number };
  waRetries: Record<string, number>;
  /** Messages for Munshi on the rep's phone (shopkeeper confirmed, owner approved…), delivered across devices. */
  repEvents: { id: string; at: number; text: string; repId?: string }[];
  /** Short voice notes (opus, base64) attached to order chats. */
  voiceNotes: { id: string; at: number; mime: string; b64: string }[];
  /** Payments: the rep (or malik) pays for an order, the shopkeeper says Received / Not received. */
  payments: { id: string; shopId: string; amount: number; mode: 'cash' | 'upi' | 'cheque'; status: 'claimed' | 'received' | 'rejected'; at: number; by: 'shop' | 'rep' | 'malik'; repId?: string; receivedAt?: number; updatedAt?: number; /** the order this money is for */ draftId?: string }[];
  // ── this device only ──
  session?: Session;
  settings: { location: LocationKey; network: NetworkKey; speakerThreshold: number; kiranaNoise: boolean; counterNoise: boolean; lang: LangKey; textScale: number; autoLang: boolean; langChosen?: boolean; /** Munshi keeps listening and writing, but does not speak */ muted?: boolean };
  live: { status: 'idle' | 'connecting' | 'live' | 'error'; model?: string; speaking?: boolean; listening?: boolean; idled?: boolean; sent?: boolean };
  transcript: { id: string; who: 'rep' | 'munshi' | 'system'; text: string; at: number; final?: boolean }[];
  activeDraftId?: string;
  focusShopId?: string;
  noise?: { floorDb: number; level: 'quiet' | 'normal' | 'noisy' | 'very-noisy' };
  /** This phone's last known GPS (asked once, not tracked). */
  myGps?: { lat: number; lng: number; at: number; acc?: number; manual?: boolean };
  syncStatus?: 'local' | 'connecting' | 'live' | 'error';
  /** A screen Munshi was asked to open ("khata dikhao"); the app switches tab and clears it. */
  navTab?: string;
};

export const LOCAL_KEYS = ['session', 'settings', 'live', 'transcript', 'activeDraftId', 'focusShopId', 'noise', 'syncStatus', 'myGps', 'navTab'] as const;
export const SHARED_KEYS = ['users', 'links', 'voiceNotes', 'payments', 'shops', 'products', 'drafts', 'orders', 'ledger', 'visits', 'receipts', 'timeline', 'metrics', 'voiceprints', 'offlineQueue', 'route', 'ownerSummary', 'waRetries', 'repEvents'] as const;
export type SharedKey = (typeof SHARED_KEYS)[number];

const BASE_KEY = 'munshi-state-v9';
/** Demo screen: each phone frame (?as=rep|owner|shop) keeps its own login on this device, data stays shared. */
export const SLOT = typeof window === 'undefined' ? null : (['owner', 'shop'].find((r) => r === new URLSearchParams(location.search).get('as')) as 'owner' | 'shop' | undefined) || null;
const KEY = SLOT ? `${BASE_KEY}-${SLOT}` : BASE_KEY;
// Old saved data (with demo shops and people) is thrown away on first load.
if (typeof window !== 'undefined') try { Object.keys(localStorage).filter((k) => /^munshi-state-v[0-8](-|$)/.test(k)).forEach((k) => localStorage.removeItem(k)); } catch {}

/** First open: use the phone's own language. The user can change it on the first page. */
function phoneLang(): LangKey {
  const l = (typeof navigator !== 'undefined' ? navigator.language : 'en').slice(0, 2);
  return (({ hi: 'hindi', mr: 'marathi', ta: 'tamil', bn: 'bengali', gu: 'gujarati', te: 'telugu' } as Record<string, LangKey>)[l]) || 'english';
}

function initial(): State {
  return {
    // Fresh start: no demo people, shops or links. Only the company's price list.
    users: structuredClone(DEMO_USERS),
    links: structuredClone(DEMO_LINKS),
    voiceNotes: [],
    payments: [],
    shops: structuredClone(DEMO_SHOPS),
    products: structuredClone(PRODUCTS),
    drafts: [],
    orders: [],
    ledger: [],
    visits: [],
    receipts: [],
    timeline: [],
    metrics: [],
    voiceprints: [],
    offlineQueue: [],
    waRetries: {},
    repEvents: [],
    settings: { location: 'at-sharma', network: '4g', speakerThreshold: 0.63, kiranaNoise: false, counterNoise: false, lang: 'english', textScale: 1, autoLang: false },
    live: { status: 'idle' },
    transcript: [],
  };
}

/** Add the demo orders once (with their sale in the books), so the demo business has some history. */
function seedDemoOrders(s: State) {
  const now = Date.now();
  for (const [id, shopId, rows, status, daysAgo, paid] of DEMO_ORDERS) {
    if (s.drafts.some((d) => d.id === id)) continue;
    const shop = s.shops.find((x) => x.id === shopId);
    if (!shop) continue;
    const at = now - daysAgo * 86400000 - 3600000;
    const items: LineItem[] = rows.map(([sku, qty]) => {
      const p = s.products.find((x) => x.sku === sku);
      const rate = shop.catalog?.find((c) => c.sku === sku)?.rate ?? p?.ratePerPeti ?? 0;
      return { sku, name: p?.name || sku, qty, unit: 'peti', rate, amount: rate * qty, packs: 0 };
    });
    const total = items.reduce((a, i) => a + i.amount, 0);
    const prev = shop.balance;
    const done = status === 'committed';
    s.drafts.push({ id, shopId, repId: 'U-B2', items, messages: [], orderTotal: total, payment: { amount: 0, mode: 'none' }, nextVisit: null, prevBalance: prev, newBalance: prev + total, notes: [], version: 1, changes: [], status, createdAt: at, updatedAt: at, wa: { sentAt: at, deliveredAt: at + 2000, readAt: done ? at + 60000 : undefined, network: '4g' }, ...(done ? { committedAt: at + 600000, receiptId: 'RCPT-' + id.split('-')[1] } : {}) });
    if (done) {
      shop.balance = prev + total; (shop as any).updatedAt = now;
      s.orders.push({ id: id + '-O', draftId: id, shopId, items, total, at: at + 600000 });
      s.ledger.push({ id: id + '-S', shopId, at: at + 600000, type: 'sale', amount: total, balanceAfter: shop.balance, ref: id });
      if (paid !== 'none') {
        const pid = 'PAY-' + id.split('-')[1];
        s.payments.push({ id: pid, shopId, amount: total, mode: 'cash', status: paid, at: at + 900000, by: 'malik', repId: 'U-B2', draftId: id, updatedAt: at + 900000, ...(paid === 'received' ? { receivedAt: at + 1200000 } : {}) });
        if (paid === 'received') {
          shop.balance -= total;
          s.ledger.push({ id: id + '-P', shopId, at: at + 1200000, type: 'payment', amount: total, mode: 'cash', balanceAfter: shop.balance, ref: pid });
        }
      }
    }
  }
}

/** Older saved data: give the demo shops their company rate (buy price), so no false "below company rate" warning shows. */
function demoBuyRates(shops: State['shops']) {
  DEMO_SHOPS.forEach((sh) => { const mine = shops.find((x) => x.id === sh.id); sh.catalog?.forEach((c) => { const m = mine?.catalog?.find((x) => x.sku === c.sku); if (m && c.listRate && m.listRate == null && m.rate === c.rate) m.listRate = c.listRate; }); });
}

function load(): State {
  try {
    let raw = localStorage.getItem(KEY);
    if (!raw && SLOT) {
      // A new demo frame starts from the newest shared data on this device, without anyone's login.
      const all = Object.keys(localStorage).filter((k) => k.startsWith(BASE_KEY)).map((k) => { try { return JSON.parse(localStorage.getItem(k) || ''); } catch { return null; } }).filter(Boolean);
      const newest = all.sort((a, b) => Math.max(0, ...(b.drafts || []).map((d: any) => d.updatedAt || 0), ...(b.users || []).map((u: any) => u.updatedAt || u.createdAt || 0)) - Math.max(0, ...(a.drafts || []).map((d: any) => d.updatedAt || 0), ...(a.users || []).map((u: any) => u.updatedAt || u.createdAt || 0)))[0];
      if (newest) { const pick: any = {}; SHARED_KEYS.forEach((k) => { if (k in newest) pick[k] = newest[k]; }); pick.settings = newest.settings; raw = JSON.stringify(pick); }
    }
    if (raw) {
      const init = initial();
      const s = { ...init, ...JSON.parse(raw) } as State;
      s.settings = { ...init.settings, ...s.settings };
      s.live = { status: 'idle' }; // a live session never survives a reload
      // New products added in an update show up in old saved data too (category filled in for search).
      const have = new Map(s.products.map((p) => [p.sku, p]));
      init.products.forEach((p) => { const o = have.get(p.sku); if (!o) s.products.push(p); else if (!o.category) o.category = p.category; });
      // The demo business and shops are always there to log in with.
      DEMO_USERS.forEach((u) => { if (!s.users.some((x) => x.id === u.id)) s.users.push(structuredClone(u)); });
      DEMO_SHOPS.forEach((sh) => { if (!s.shops.some((x) => x.id === sh.id)) s.shops.push(structuredClone(sh)); });
      // Older saved data: give the demo shops their company rate (buy price), so no false "below company rate" warning shows.
      demoBuyRates(s.shops);
      DEMO_LINKS.forEach((l) => { if (!s.links.some((x) => x.id === l.id)) s.links.push(structuredClone(l)); });
      seedDemoOrders(s);
      return s;
    }
  } catch {}
  const s = initial();
  seedDemoOrders(s);
  s.settings.lang = phoneLang();
  return s;
}

let state: State = typeof window === 'undefined' ? initial() : load();
// Demo page: each phone opens already logged in (?user=U-B2 / U-SH-D1), once per browser tab, so a later logout or login sticks.
if (typeof window !== 'undefined' && SLOT) {
  const want = new URLSearchParams(location.search).get('user');
  const flag = 'munshi-demo-login-' + SLOT;
  const u = want ? state.users.find((x) => x.id === want) : undefined;
  // Applied once per tab for each chosen user; a reload keeps whatever login the phone has now.
  if (u && sessionStorage.getItem(flag) !== want) {
    sessionStorage.setItem(flag, want!);
    state.session = u.role === 'shop' ? { role: 'shop', userId: u.id, shopId: u.shopId!, name: u.name } : { role: 'owner', userId: u.id, name: u.name };
    // A short earlier chat, so the Munshi tab does not open empty on the demo page.
    if (!state.transcript.length) {
      const t0 = Date.now() - 3600_000;
      const lines: [State['transcript'][number]['who'], string][] = u.role === 'shop'
        ? [['rep', "What's new today?"], ['munshi', 'Mehta ji paid ₹2,380 in cash for the Hide & Seek order. Please confirm it. Monaco 75g is out of stock, time to restock.']]
        : [['rep', 'How much do I owe each shop?'], ['munshi', 'You owe Sharma Kirana ₹2,610 and Jain Traders ₹4,800. Apna Stores still has to confirm your ₹2,380 cash.']];
      state.transcript = lines.map(([who, text], i) => ({ id: 'demo-chat-' + i, who, text, at: t0 + i * 4000, final: true }));
    }
  }
}
const listeners = new Set<() => void>();
const sharedListeners = new Set<(changed: SharedKey[]) => void>();
const resetListeners = new Set<() => void>();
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

/** Stamp updatedAt on any draft/shop that changed, so two phones can merge safely. */
function stamp(prev: State, next: State) {
  const now = Date.now();
  for (const k of ['drafts', 'shops', 'users', 'links', 'payments'] as const) {
    const before = new Map((prev[k] as { id: string }[]).map((x) => [x.id, JSON.stringify(x)]));
    (next[k] as { id: string; updatedAt?: number }[]).forEach((x) => {
      const b = before.get(x.id);
      if (b === undefined || b !== JSON.stringify(x)) x.updatedAt = Math.max(now, (x.updatedAt || 0) + 1);
    });
  }
}

let storageMerge: ((k: SharedKey, local: any, remote: any) => any) | null = null;
export const setStorageMerge = (f: typeof storageMerge) => { storageMerge = f; };

if (typeof window !== 'undefined') {
  // Keep other tabs on this device in sync.
  window.addEventListener('storage', (e) => {
    if (!e.key?.startsWith(BASE_KEY) || !e.newValue) return;
    const other = JSON.parse(e.newValue) as State;
    const next = { ...state };
    // Merge item by item (newest wins), so an older copy in another tab never undoes a newer change here.
    SHARED_KEYS.forEach((k) => ((next as any)[k] = storageMerge ? storageMerge(k, (state as any)[k], (other as any)[k]) : (other as any)[k]));
    state = next;
    listeners.forEach((l) => l());
  });
}

export const store = {
  get: () => state,
  set(fn: (s: State) => void) {
    const prev = state;
    const next = structuredClone(state);
    fn(next);
    stamp(prev, next);
    state = next;
    const changed = SHARED_KEYS.filter((k) => prev[k] !== next[k] && JSON.stringify(prev[k]) !== JSON.stringify(next[k]));
    emit();
    if (changed.length) sharedListeners.forEach((l) => l(changed));
  },
  /** Apply data that arrived from another phone (no echo back). */
  applyRemote(patch: Partial<Pick<State, SharedKey>>) {
    if (patch.shops) { patch = { ...patch, shops: structuredClone(patch.shops) }; demoBuyRates(patch.shops!); }
    state = { ...state, ...patch };
    emit();
  },
  onSharedChange(l: (changed: SharedKey[]) => void) {
    sharedListeners.add(l);
    return () => sharedListeners.delete(l);
  },
  onReset(l: () => void) {
    resetListeners.add(l);
    return () => resetListeners.delete(l);
  },
  subscribe(l: () => void) {
    listeners.add(l);
    return () => listeners.delete(l);
  },
  reset(keepVoiceprints = true) {
    const keep = { vp: state.voiceprints, session: state.session, settings: state.settings };
    const prev = state;
    state = initial();
    state.session = keep.session;
    state.settings = keep.settings;
    if (keepVoiceprints) state.voiceprints = keep.vp;
    emit();
    resetListeners.forEach((l) => l());
    void prev;
  },
  /** Short, readable ids that won't clash between two phones. */
  nextId(prefix: string) {
    return `${prefix}-${(Date.now() % 46656).toString(36).toUpperCase().padStart(3, '0')}${Math.floor(Math.random() * 36).toString(36).toUpperCase()}`;
  },
};

export function useStore<T>(sel: (s: State) => T): T {
  // Subscribe to the whole state (stable snapshot), then select — selectors may build new arrays safely.
  const s = useSyncExternalStore(store.subscribe, store.get, store.get);
  return sel(s);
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
    s.metrics.push({ id: Math.random().toString(36).slice(2, 9), at: Date.now(), kind, ms: Math.round(ms), label });
    if (s.metrics.length > 400) s.metrics.splice(0, s.metrics.length - 400);
  });
}

export const inr = (n: number) => '₹' + Math.round(n).toLocaleString('en-IN');

/** Tell Munshi (on whichever phone the rep is using) that something happened. */
export function notifyRep(text: string, repId?: string) {
  store.set((s) => {
    s.repEvents.push({ id: Math.random().toString(36).slice(2, 10), at: Date.now(), text, repId });
    if (s.repEvents.length > 40) s.repEvents.splice(0, s.repEvents.length - 40);
  });
}

/** Which rep is using this phone (undefined for shopkeeper/admin). */
export const currentRepId = () => { const se = state.session; return se?.role === 'rep' || se?.role === 'owner' ? se.userId : undefined; };
export const linkOf = (repId: string | undefined, shopId: string) => state.links.find((l) => l.repId === repId && l.shopId === shopId);

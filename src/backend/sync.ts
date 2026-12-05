// Live sync between phones with Firebase Firestore (free Spark plan).
// Each shared collection is one document; changes merge by id + updatedAt, so the rep's phone,
// the shopkeeper's phone and the owner's dashboard all see the same books in real time.
// Without VITE_FIREBASE_CONFIG the app still works on one device (tabs sync via localStorage).
import { store, setStorageMerge, SHARED_KEYS, type SharedKey, type State } from './store';

const deviceId = (() => {
  let id = localStorage.getItem('munshi-device');
  if (!id) { id = Math.random().toString(36).slice(2, 10); localStorage.setItem('munshi-device', id); }
  return id;
})();

type Doc = { json: string; by: string; at: number; mode?: 'merge' | 'replace' };

const stampOf = (x: any) => Math.max(x?.updatedAt || 0, x?.at || 0, x?.bookedAt || 0);

/** Union two versions of a collection: arrays by id/sku (newest wins), objects shallow, records by time. */
export function mergeValue(key: SharedKey, local: any, remote: any): any {
  if (remote === undefined || remote === null) return local;
  if (local === undefined || local === null) return remote;
  if (Array.isArray(remote)) {
    const idOf = (x: any) => x?.id ?? x?.sku ?? x?.shopId ?? JSON.stringify(x);
    const map = new Map<string, any>();
    for (const x of local) map.set(idOf(x), x);
    for (const x of remote) {
      const cur = map.get(idOf(x));
      if (!cur || stampOf(x) >= stampOf(cur)) map.set(idOf(x), x);
    }
    const out = [...map.values()];
    if (key === 'timeline' || key === 'metrics') out.sort((a, b) => a.at - b.at);
    return key === 'timeline' ? out.slice(-300) : key === 'metrics' ? out.slice(-400) : out;
  }
  if (typeof remote === 'object') {
    if ('at' in remote || 'at' in local) return stampOf(remote) >= stampOf(local) ? remote : local;
    return { ...local, ...remote };
  }
  return remote;
}
setStorageMerge(mergeValue);

export async function startSync() {
  const raw = import.meta.env.VITE_FIREBASE_CONFIG as string | undefined;
  if (!raw) { if (import.meta.env.DEV) return startLocalServerSync(); store.set((s) => { s.syncStatus = 'local'; }); return; }
  store.set((s) => { s.syncStatus = 'connecting'; });
  try {
    const cfg = JSON.parse(raw);
    const [{ initializeApp }, fs] = await Promise.all([import('firebase/app'), import('firebase/firestore')]);
    const app = initializeApp(cfg);
    const db = fs.getFirestore(app);
    const ws = (import.meta.env.VITE_WORKSPACE as string) || 'demo';
    const ref = (k: string) => fs.doc(db, 'workspaces', ws, 'state', k);

    const lastSeen: Record<string, number> = {};
    const push = (keys: readonly SharedKey[], mode: Doc['mode'] = 'merge') => {
      const s = store.get();
      for (const k of keys) {
        const body: Doc = { json: JSON.stringify((s as any)[k] ?? null), by: deviceId, at: Date.now(), mode };
        lastSeen[k] = body.at;
        fs.setDoc(ref(k), body).catch(() => store.set((x) => { x.syncStatus = 'error'; }));
      }
    };

    // First load: merge whatever is in the cloud; seed the cloud if it's empty.
    const snaps = await Promise.all(SHARED_KEYS.map((k) => fs.getDoc(ref(k))));
    const patch: Partial<State> = {};
    const seed: SharedKey[] = [];
    snaps.forEach((sn, i) => {
      const k = SHARED_KEYS[i];
      if (!sn.exists()) { seed.push(k); return; }
      const d = sn.data() as Doc;
      lastSeen[k] = d.at;
      (patch as any)[k] = mergeValue(k, (store.get() as any)[k], JSON.parse(d.json));
    });
    store.applyRemote(patch);
    if (seed.length) push(seed);

    // Live updates from other phones.
    SHARED_KEYS.forEach((k) =>
      fs.onSnapshot(ref(k), (sn) => {
        if (!sn.exists()) return;
        const d = sn.data() as Doc;
        if (d.by === deviceId || d.at <= (lastSeen[k] || 0)) return;
        lastSeen[k] = d.at;
        const remote = JSON.parse(d.json);
        store.applyRemote({ [k]: d.mode === 'replace' ? remote : mergeValue(k, (store.get() as any)[k], remote) } as any);
      })
    );

    // Push our own changes (debounced, per collection).
    const pending = new Set<SharedKey>();
    let t: number | undefined;
    store.onSharedChange((changed) => {
      changed.forEach((k) => pending.add(k));
      clearTimeout(t);
      t = window.setTimeout(() => { push([...pending]); pending.clear(); }, 120);
    });
    store.onReset(() => push(SHARED_KEYS.filter((k) => k !== 'voiceprints'), 'replace'));
    store.set((s) => { s.syncStatus = 'live'; });
  } catch (e) {
    console.error('sync failed', e);
    store.set((s) => { s.syncStatus = 'error'; });
  }
}

/** Dev server sync (no Firebase): all browsers/phones on this computer's server share one copy of the books. */
async function startLocalServerSync() {
  store.set((s) => { s.syncStatus = 'connecting'; });
  let since = 0;
  const mine = new Map<string, number>(); // what we last pushed, so we don't re-apply our own echo
  const pull = async () => {
    const r = await fetch(`/__sync?since=${since}`, { cache: 'no-store' });
    const j = await r.json() as { docs: Record<string, Doc>; now: number };
    const patch: Partial<State> = {};
    for (const [k, d] of Object.entries(j.docs)) {
      since = Math.max(since, d.at);
      if (d.by === deviceId && mine.get(k) === d.at) continue;
      const remote = JSON.parse(d.json);
      (patch as any)[k] = d.mode === 'replace' ? remote : mergeValue(k as SharedKey, (store.get() as any)[k], remote);
    }
    if (Object.keys(patch).length) store.applyRemote(patch);
    return Object.keys(j.docs);
  };
  const push = async (keys: readonly SharedKey[], mode: Doc['mode'] = 'merge') => {
    const s = store.get();
    await Promise.all(keys.map(async (k) => {
      const doc: Doc = { json: JSON.stringify((s as any)[k] ?? null), by: deviceId, at: Date.now(), mode };
      const r = await fetch('/__sync', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ key: k, doc }) });
      const j = await r.json().catch(() => ({}));
      if (j.at) mine.set(k, j.at);
    }));
  };
  try {
    const have = await pull();
    // First device ever: put this device's books on the server.
    const missing = SHARED_KEYS.filter((k) => !have.includes(k));
    if (missing.length) await push(missing);
    store.set((s) => { s.syncStatus = 'live'; });
  } catch { store.set((s) => { s.syncStatus = 'local'; }); return; }
  const pending = new Set<SharedKey>();
  let t: number | undefined;
  store.onSharedChange((changed) => {
    changed.forEach((k) => pending.add(k));
    clearTimeout(t);
    t = window.setTimeout(() => { const ks = [...pending]; pending.clear(); push(ks).catch(() => {}); }, 120);
  });
  store.onReset(() => push(SHARED_KEYS.filter((k) => k !== 'voiceprints'), 'replace'));
  setInterval(() => { pull().catch(() => store.set((s) => { if (s.syncStatus !== 'error') s.syncStatus = 'error'; })); }, 1500);
}

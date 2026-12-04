// Offline mode: when there's no signal, the rep's words are saved on the phone as voice notes
// (with location + time) and synced to Gemini automatically when the signal returns.
import { store, log, metric } from '../backend/store';
import { offlineKey } from '../backend/api';
import { LOCATIONS } from '../backend/seed';
import { recordClip, wavFromF32, bytesToBase64 } from './audio';
import { voicedSeconds } from './speaker';
import { live } from './live';

export const isOffline = () => store.get().settings.network === 'offline';

export async function recordOfflineNote(onLevel: (v: number) => void, signal: AbortSignal) {
  const clip = await recordClip(12000, (r) => onLevel(Math.min(1, r * 12)), signal);
  const sec = voicedSeconds(clip);
  if (sec < 0.8) return false;
  const id = store.nextId('NOTE');
  try { localStorage.setItem(offlineKey(id), bytesToBase64(wavFromF32(clip))); } catch { return false; }
  const loc = LOCATIONS[store.get().settings.location].label;
  store.set((s) => { s.offlineQueue.push({ id, at: Date.now(), location: loc, seconds: +sec.toFixed(1), status: 'queued' }); });
  log('backend', 'Saved offline on the phone', { detail: `${id} · ${sec.toFixed(1)} s voice note · ${loc} · will sync when signal returns`, ok: true });
  return true;
}

let syncing = false;
/** Sync queued notes (transcribe + extract with Gemini), then hand them to Munshi if a session is live. */
export async function syncOffline() {
  if (syncing || isOffline()) return;
  syncing = true;
  try {
    for (const n of store.get().offlineQueue.filter((x) => x.status === 'queued' || x.status === 'failed')) {
      const audio = localStorage.getItem(offlineKey(n.id));
      if (!audio) continue;
      store.set((s) => { const x = s.offlineQueue.find((y) => y.id === n.id)!; x.status = 'syncing'; });
      const t0 = performance.now();
      try {
        const r = await fetch('/api/gemini', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ task: 'voice-order', audio, mimeType: 'audio/wav' }) });
        const j = await r.json();
        if (!r.ok) throw new Error(j.error);
        const ms = performance.now() - t0;
        metric('tool', ms, 'offline-sync');
        store.set((s) => { const x = s.offlineQueue.find((y) => y.id === n.id)!; x.status = 'synced'; x.extracted = `${j.order_summary}${j.unclear ? ` (unclear: ${j.unclear})` : ''} — said: "${j.transcript}"`; });
        log('tool', `Synced offline note ${n.id}`, { ok: true, ms: Math.round(ms), detail: `${j.model} → ${j.order_summary}` });
      } catch (e: any) {
        store.set((s) => { const x = s.offlineQueue.find((y) => y.id === n.id)!; x.status = 'failed'; });
        log('error', `Offline note ${n.id} sync failed — will retry`, { ok: false, detail: e.message });
      }
    }
  } finally {
    syncing = false;
  }
  deliverSynced();
}

/** Give synced notes to Munshi (needs a live session). */
export function deliverSynced() {
  if (store.get().live.status !== 'live') return;
  for (const n of store.get().offlineQueue.filter((x) => x.status === 'synced')) {
    const ok = live.sendText(`[EVENT] Offline voice note ${n.id} synced (recorded ${new Date(n.at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })} at ${n.location}, no signal then). Content: ${n.extracted}. Process it like a spoken order and read back for the rep's yes.`);
    if (ok) store.set((s) => { const x = s.offlineQueue.find((y) => y.id === n.id)!; x.status = 'sent'; });
  }
}

// Speak instead of tapping: the malik or shopkeeper says what to do ("Apna Stores wala approve karo",
// "haan, paise mil gaye"); Gemini picks the matching on-screen action.
import { useRef, useState } from 'react';
import { recordClip, wavFromF32, bytesToBase64 } from '../lib/audio';
import { log, metric } from '../backend/store';
import { Icon } from './ui';

export type CmdAction = { id: string; desc: string };
export type CmdItem = { id: string; label: string };
export type CmdResult = { action: string; ids: string[]; all?: boolean; transcript: string; reply: string };

export function VoiceCmd({ role, hint, actions, items, run }: {
  role: 'owner' | 'shop';
  hint: string;
  actions: CmdAction[];
  items: CmdItem[];
  /** Do the action; return a short line to show (or nothing to use Gemini's reply). */
  run: (r: CmdResult) => string | void;
}) {
  const [st, setSt] = useState<'idle' | 'rec' | 'think'>('idle');
  const [said, setSaid] = useState<{ you: string; munshi: string } | null>(null);
  const [lvl, setLvl] = useState(0);
  const stopRef = useRef<AbortController | null>(null);

  const go = async () => {
    if (st === 'rec') { stopRef.current?.abort(); return; }
    if (st !== 'idle') return;
    const ac = new AbortController();
    stopRef.current = ac;
    setSt('rec'); setSaid(null);
    let clip: Float32Array;
    try { clip = await recordClip(10000, (r) => setLvl(Math.min(1, r * 12)), ac.signal); }
    catch { setSt('idle'); setSaid({ you: '', munshi: 'Mic permission chahiye.' }); return; }
    setSt('think');
    const t0 = performance.now();
    try {
      const r = await fetch('/api/gemini', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ task: 'command', role, actions, items, mimeType: 'audio/wav', audio: bytesToBase64(wavFromF32(clip)) }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      metric('tool', performance.now() - t0, 'voice-command');
      log('tool', 'Gemini: voice command', { ok: true, ms: Math.round(performance.now() - t0), detail: `"${j.transcript}" → ${j.action} ${(j.ids || []).join(',')}` });
      const res: CmdResult = { action: j.action, ids: j.ids || [], all: j.all, transcript: j.transcript || '', reply: j.reply || '' };
      const out = res.action && res.action !== 'none' ? run(res) : undefined;
      setSaid({ you: res.transcript, munshi: out || res.reply || 'Samajh nahi aaya, phir se boliye.' });
    } catch (e: any) {
      log('error', 'Voice command failed', { ok: false, detail: e.message });
      setSaid({ you: '', munshi: 'Abhi samajh nahi paaya, phir se boliye.' });
    }
    setSt('idle');
  };

  return (
    <div className="vcmd">
      <button className={`vcmd-btn ${st}`} onClick={go} aria-label="Speak a command" style={{ ['--lvl' as any]: lvl }}>
        {st === 'think' ? '…' : <Icon name="mic" size={18} />}
      </button>
      <div className="vcmd-text">
        {st === 'rec' ? <b>Sun raha hoon… tap to stop</b> : st === 'think' ? <span className="muted">Samajh raha hoon…</span>
          : said ? <>{said.you && <span className="muted small">“{said.you}”</span>}<b>{said.munshi}</b></> : <span className="muted small">{hint}</span>}
      </div>
    </div>
  );
}

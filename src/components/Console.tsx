import { createContext, useContext, useMemo, useState, useEffect } from 'react';
import { brand } from '../../brand.config';
import { useStore, store, inr, log, metric, notifyRep, type Metric, type TimelineEvent } from '../backend/store';
import { lowStock, ownerDecide, repFinalApprove, rejectShopChanges, payOrder, planRoute, seedDemoShopsAround, inviteRep, removeFromTeam, answerJoin, setRepTick, cancelInvite, orderPay } from '../backend/api';
import type { State } from '../backend/store';
import { myLocation, gmapsDirections } from './MapView';
import { OrderPay, PayChip } from './ShopApp';
import { VoiceCmd, type CmdResult } from './VoiceCmd';
import { DEPOT } from '../backend/seed';
import { base64ToBytes, decodeTo16k, playF32 } from '../lib/audio';
import { Icon, timeS, time, STATUS_LABEL } from './ui';
import { lazy, Suspense } from 'react';
const VoiceLab = lazy(() => import('./VoiceLab').then((m) => ({ default: m.VoiceLab })));

type Tab = 'agent' | 'latency' | 'books' | 'owner' | 'lab' | 'team' | 'people';

/** Owner sees only their own team's data; admin sees everything. */
const ScopeCtx = createContext<string | undefined>(undefined);
function scope(s: State, ownerId?: string): State {
  if (!ownerId) return s;
  const team = new Set(s.users.filter((u) => u.role === 'rep' && (u.ownerId === ownerId || u.invites?.includes(ownerId))).map((u) => u.id));
  const active0 = new Set(s.users.filter((u) => u.role === 'rep' && u.ownerId === ownerId && u.teamStatus === 'active').map((u) => u.id));
  const active = new Set([...active0, ownerId]);
  const drafts = s.drafts.filter((d) => d.repId && active.has(d.repId));
  const links = s.links.filter((l) => active.has(l.repId));
  const shopIds = new Set([...links.filter((l) => l.status === 'connected').map((l) => l.shopId), ...drafts.map((d) => d.shopId)]);
  const refs = new Set(drafts.map((d) => d.id));
  return { ...s, drafts, links, shops: s.shops.filter((x) => shopIds.has(x.id)), ledger: s.ledger.filter((l) => refs.has(l.ref)), users: s.users.filter((u) => team.has(u.id) || u.id === ownerId) };
}
function useScoped() {
  const ownerId = useContext(ScopeCtx);
  const s = useStore((x) => x);
  return useMemo(() => scope(s, ownerId), [s, ownerId]);
}

export function Console({ mode = 'admin', only }: { mode?: 'owner' | 'admin'; only?: 'team' | 'owner' | 'books' }) {
  const ownerId = useStore((s) => (s.session?.role === 'owner' ? s.session.userId : undefined));
  return <ScopeCtx.Provider value={mode === 'owner' ? ownerId : undefined}><ConsoleInner mode={mode} only={only} /></ScopeCtx.Provider>;
}

/** Badges for the malik's bottom bar: orders to approve, reps asking to join. */
export function useOwnerBadges(ownerId: string) {
  return useStore((s) => {
    const mine = new Set(s.users.filter((u) => u.role === 'rep' && u.ownerId === ownerId && u.teamStatus === 'active').map((u) => u.id));
    mine.add(ownerId);
    return {
      orders: s.drafts.filter((d) => ['owner_approval', 'shop_verified'].includes(d.status) && d.repId && mine.has(d.repId)).length,
      team: s.users.filter((u) => u.role === 'rep' && u.ownerId === ownerId && u.teamStatus === 'requested').length,
    };
  });
}

function ConsoleInner({ mode, only }: { mode: 'owner' | 'admin'; only?: Tab }) {
  const [tab0, setTab] = useState<Tab>(mode === 'owner' ? 'team' : 'agent');
  const tab = only ?? tab0;
  const scoped = useScoped();
  const pending = scoped.drafts.filter((d) => d.ownerApproval?.status === 'pending' && d.status === 'owner_approval').length;
  const all: { id: Tab; label: string; icon: string; badge?: number }[] = [
    { id: 'team', label: 'Team sales', icon: 'user', badge: scoped.users.filter((u) => u.role === 'rep' && u.teamStatus === 'requested').length },
    { id: 'owner', label: 'Orders', icon: 'shield', badge: pending },
    { id: 'books', label: 'Books', icon: 'book' },
    { id: 'agent', label: 'Agent actions', icon: 'bolt' },
    { id: 'latency', label: 'Latency', icon: 'clock' },
    { id: 'people', label: 'People & shops', icon: 'pin' },
    { id: 'lab', label: 'Voice lab', icon: 'flask' },
  ];
  const tabs = mode === 'owner' ? all.filter((x) => ['team', 'owner', 'books'].includes(x.id)) : all;
  return (
    <div className="console">
      {!only && <div className="console-tabs" role="tablist" aria-label="Dashboard sections">
        {tabs.map((t) => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} className={tab === t.id ? 'on' : ''} onClick={() => setTab(t.id)}>
            <Icon name={t.icon} size={15} /> {t.label}
            {!!t.badge && <span className="badge">{t.badge}</span>}
          </button>
        ))}
      </div>}
      <div className="console-body">
        {tab === 'agent' && <Timeline />}
        {tab === 'latency' && <Latency />}
        {tab === 'books' && <Books />}
        {tab === 'owner' && <Owner />}
        {tab === 'team' && <Team />}
        {tab === 'people' && <People />}
        {tab === 'lab' && <Suspense fallback={<Empty text="Loading voice lab…" />}><VoiceLab /></Suspense>}
      </div>
    </div>
  );
}

const KIND: Record<TimelineEvent['kind'], { icon: string; label: string }> = {
  session: { icon: 'spark', label: 'SESSION' },
  rep: { icon: 'mic', label: 'REP' },
  munshi: { icon: 'wave', label: 'MUNSHI' },
  tool: { icon: 'bolt', label: 'TOOL' },
  backend: { icon: 'book', label: 'BACKEND' },
  whatsapp: { icon: 'phone', label: 'NOTIFY' },
  confirm: { icon: 'shield', label: 'VERIFY' },
  guard: { icon: 'shield', label: 'GUARD' },
  approval: { icon: 'user', label: 'APPROVAL' },
  interrupt: { icon: 'x', label: 'BARGE-IN' },
  error: { icon: 'alert', label: 'EXCEPTION' },
  summary: { icon: 'spark', label: 'SUMMARY' },
};

function Timeline() {
  const tl = useStore((s) => s.timeline);
  const [hideTalk, setHideTalk] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const items = useMemo(() => [...tl].reverse().filter((e) => !hideTalk || !['rep', 'munshi'].includes(e.kind)), [tl, hideTalk]);
  const n = (k: string) => tl.filter((e) => e.kind === k).length;
  return (
    <div className="timeline">
      <div className="stat-row">
        <Stat label="Tool calls" v={n('tool')} />
        <Stat label="Backend writes" v={n('backend')} />
        <Stat label="Barge-ins" v={n('interrupt')} />
        <Stat label="Guards / exceptions" v={n('guard') + n('error')} tone="warn" />
        <label className="toggle"><input type="checkbox" checked={hideTalk} onChange={(e) => setHideTalk(e.target.checked)} /> Actions only</label>
      </div>
      {!items.length && <Empty text="Start a session — every step Munshi takes shows up here, live." />}
      <ol className="events">
        {items.map((e) => (
          <li key={e.id} className={`ev k-${e.kind} ${e.ok === false ? 'bad' : ''}`} onClick={() => setOpen(open === e.id ? null : e.id)}>
            <span className="ev-ic"><Icon name={KIND[e.kind].icon} size={13} /></span>
            <div className="ev-main">
              <div className="ev-top">
                <span className="ev-kind">{KIND[e.kind].label}</span>
                <span className="ev-title">{e.title}</span>
                {e.ms != null && <span className="ev-ms">{e.ms} ms</span>}
                <span className="ev-t">{timeS(e.at)}</span>
              </div>
              {e.detail && <div className={`ev-detail ${open === e.id ? 'open' : ''}`}>{e.detail}</div>}
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}

function Stat({ label, v, tone }: { label: string; v: string | number; tone?: string }) {
  return (
    <div className={`stat ${tone || ''}`}>
      <b style={{ fontSize: `${Math.max(12, Math.min(22, 132 / Math.max(6, String(v).length)))}px` }}>{v}</b>
      <span>{label}</span>
    </div>
  );
}
function Empty({ text }: { text: string }) {
  return <div className="empty">{text}</div>;
}

const pct = (a: number[], p: number) => {
  if (!a.length) return 0;
  const s = [...a].sort((x, y) => x - y);
  return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))];
};

function Latency() {
  const m = useStore((s) => s.metrics);
  const groups: { kind: Metric['kind']; label: string; hint: string; filter?: (x: Metric) => boolean }[] = [
    { kind: 'voice', label: 'Voice → voice', hint: 'Rep stops talking → Munshi starts speaking' },
    { kind: 'tool', label: 'Tool / backend', hint: 'Each tool + backend write' },
    { kind: 'whatsapp', label: 'Delivery to shop', hint: 'Sent → delivered on their phone' },
    { kind: 'confirm', label: 'Shop turnaround', hint: 'Sent → verified reply' },
    { kind: 'setup', label: 'Session connect', hint: 'Token + Gemini Live setup' },
    { kind: 'summary', label: '8 PM summary', hint: 'Gemini text + TTS' },
  ];
  const voice = m.filter((x) => x.kind === 'voice').slice(-24);
  const max = Math.max(1500, ...voice.map((v) => v.ms));
  return (
    <div className="latency">
      <div className="lat-grid">
        {groups.map((g) => {
          const xs = m.filter((x) => x.kind === g.kind).map((x) => x.ms);
          return (
            <div className="lat-card" key={g.kind}>
              <div className="lat-label">{g.label}</div>
              <div className="lat-val">{xs.length ? <>{pct(xs, 50).toLocaleString('en-IN')}<small> ms p50</small></> : <span className="muted">—</span>}</div>
              <div className="lat-sub">{xs.length ? `p90 ${pct(xs, 90).toLocaleString('en-IN')} ms · n=${xs.length}` : g.hint}</div>
            </div>
          );
        })}
      </div>
      <div className="lat-chart">
        <div className="lat-chart-h">Last {voice.length || 0} voice turns <span className="muted">(ms, lower is better · 1 s target line)</span></div>
        <svg viewBox="0 0 480 140" preserveAspectRatio="none">
          <line x1="0" x2="480" y1={130 - (1000 / max) * 120} y2={130 - (1000 / max) * 120} className="target" />
          {voice.map((v, i) => {
            const h = (v.ms / max) * 120;
            const w = 480 / 24;
            return <rect key={i} x={i * w + 3} y={130 - h} width={w - 6} height={h} rx="3" className={v.ms > 1500 ? 'slow' : v.ms > 1000 ? 'mid' : 'fast'}><title>{v.ms} ms · {v.label}</title></rect>;
          })}
        </svg>
      </div>
      <TestNetwork />
    </div>
  );
}

function TestNetwork() {
  const net = useStore((s) => s.settings.network);
  return (
    <div className="net-note">
      <Icon name="phone" size={14} /> WhatsApp network is set to <b>{net}</b> in the top bar. Switch to <b>2G</b> or <b>No signal</b> to see delivery delay and
      the fallback (shopkeeper says “haan” on the rep's phone, voice-matched).
    </div>
  );
}

async function playClip(id: string) {
  const b64 = localStorage.getItem(`munshi-clip-${id}`);
  if (!b64) return;
  const f = await decodeTo16k(base64ToBytes(b64));
  log('confirm', `Dispute proof played for ${id}`, { detail: "Shopkeeper's own recorded yes, with GPS + time stamp" });
  await playF32(f);
}

function Books() {
  const s = useScoped();
  const ownerId = useContext(ScopeCtx);
  const shopName = (id: string) => s.shops.find((x) => x.id === id)?.name || id;
  return (
    <div className="books">
      <h4>Shops · udhaar</h4>
      <p className="muted small sec-sub">How much each shop owes, against its limit.</p>
      <table>
        <tbody>
          {s.shops.map((sh) => (
            <tr key={sh.id}>
              <td>{sh.name}</td>
              <td className="muted"><a href={gmapsDirections(sh.gps)} target="_blank" rel="noreferrer" title="Directions to the shop">📍 {sh.area}</a></td>
              <td className="num">{inr(sh.balance)}</td>
              <td className="bar-cell"><span className="cbar"><i style={{ width: `${Math.min(100, (sh.balance / sh.creditLimit) * 100)}%` }} className={sh.balance / sh.creditLimit > 0.85 ? 'hot' : ''} /></span></td>
              <td className="num muted">limit {inr(sh.creditLimit)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <h4>All orders <span className="h-count">{s.drafts.filter((d) => d.status !== 'draft').length}</span></h4>
      <p className="muted small sec-sub">Every order, also the ones still waiting at the shop.</p>
      {!s.drafts.length && <Empty text="No entries yet." />}
      <table>
        <tbody>
          {[...s.drafts].reverse().map((d) => (
            <tr key={d.id}>
              <td className="mono oid">#{d.id.replace(/^ENT-/, '')}</td>
              <td>{shopName(d.shopId)}</td>
              <td className="num">{inr(d.orderTotal)}</td>
              <td className="num">{d.payment.amount ? inr(d.payment.amount) : '—'}</td>
              <td><span className={`chip st-${d.status}`}>{STATUS_LABEL[d.status]}</span> <PayChip d={d} side="business" /></td>
              <td className="proof">
                {d.confirmation?.method === 'voice' && localStorage.getItem(`munshi-clip-${d.id}`) ? (
                  <button className="mini" onClick={() => playClip(d.id)} title="Play the shopkeeper's own recorded yes — proof for any dispute" aria-label={`Play shopkeeper's recorded confirmation for ${d.id}`}>
                    <Icon name="play" size={11} /> Proof
                  </button>
                ) : d.confirmation?.method === 'tap' ? <span className="muted" title="Shop tapped Confirm">tap ✓</span>
                  : d.confirmation?.method === 'note' ? <span className="muted" title={`Shop changed it${d.confirmation.transcript ? `: "${d.confirmation.transcript}"` : ''}; final OK given`}>note ✓</span>
                  : d.confirmation?.method === 'voice' ? <span className="muted" title="Shop said yes by voice">voice ✓</span> : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <h4>Khata</h4>
      <p className="muted small sec-sub">Only final money: a sale once both sides said haan, a payment once the shop said Received.</p>
      {!s.ledger.length && <Empty text="Nothing is written to the ledger until both sides say haan." />}
      <table>
        <tbody>
          {[...s.ledger].reverse().map((l) => (
            <tr key={l.id}>
              <td className="mono">{time(l.at)}</td>
              <td>{shopName(l.shopId)}</td>
              <td>{l.type === 'sale' ? 'Sale' : `Payment (${l.mode})`}</td>
              <td className={`num ${l.type === 'payment' ? 'credit' : ''}`}>{l.type === 'payment' ? '−' : '+'}{inr(l.amount)}</td>
              <td className="num muted">bal {inr(l.balanceAfter)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Owner() {
  const s = useScoped();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [playing, setPlaying] = useState<AbortController | null>(null);
  useEffect(() => () => playing?.abort(), [playing]);
  const approvals = s.drafts.filter((d) => d.status === 'owner_approval' && d.ownerApproval?.status === 'pending');
  const committed = s.drafts.filter((d) => d.status === 'committed' && (d.committedAt ?? d.updatedAt) >= new Date().setHours(0, 0, 0, 0));
  const cash = committed.reduce((a, d) => a + d.payment.amount, 0) + s.payments.filter((p) => p.status === 'received' && (p.receivedAt || p.at) >= new Date().setHours(0, 0, 0, 0) && s.shops.some((x) => x.id === p.shopId)).reduce((a, p) => a + p.amount, 0);
  const sales = committed.reduce((a, d) => a + d.orderTotal, 0);


  const me = s.users.find((u) => u.id === s.session?.userId);
  const dayStart = new Date().setHours(0, 0, 0, 0);
  const todays = s.drafts.filter((d) => d.status !== 'draft' && d.updatedAt >= dayStart);
  const entry = (d: (typeof s.drafts)[number]) => ({ shop: s.shops.find((x) => x.id === d.shopId)?.name, status: d.status, items: d.items.map((i) => `${i.qty} ${i.unit} ${i.name}`), order: d.orderTotal, paid: d.payment.amount, mode: d.payment.mode, balance: d.newBalance, confirmation: d.confirmation?.reason });
  const summary = async () => {
    setBusy(true); setErr('');
    const t0 = performance.now();
    const shopName = (id: string) => s.shops.find((x) => x.id === id)?.name;
    const data = {
      date: new Date().toDateString(),
      entries: todays.map((d) => ({ rep: s.users.find((u) => u.id === d.repId)?.name, ...entry(d) })),
      paidToShops: s.payments.filter((p) => p.status === 'received' && p.at >= dayStart).map((p) => ({ shop: shopName(p.shopId), amount: p.amount, mode: p.mode })),
      stillToPay: s.drafts.filter((d) => d.status === 'committed' && orderPay(d).status !== 'received').map((d) => ({ shop: shopName(d.shopId), amount: d.orderTotal })),
      nearCreditLimit: s.shops.filter((x) => x.balance / x.creditLimit > 0.8).map((x) => `${x.name} ${inr(x.balance)}/${inr(x.creditLimit)}`),
    };
    try {
      const r = await fetch('/api/gemini', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ task: 'summary', textOnly: true, data, company: me?.company || 'your business', owner: me?.name || 'Malik ji' }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      const ms = performance.now() - t0;
      metric('summary', ms);
      store.set((st) => { st.ownerSummary = { text: j.text, at: Date.now(), model: j.model, ms: Math.round(ms) }; });
      setBusy(false);
      if (store.get().settings.muted) return; // muted: text only
      // Text is on screen now; the voice follows. Stop works at any point.
      const stop = new AbortController();
      setPlaying(stop);
      // Speak sooner: the first sentence and the rest are voiced in parallel; the first plays as soon as it is ready.
      const sents = String(j.text).match(/[^.!?]+[.!?]*/g) || [j.text];
      const parts = [sents[0], sents.slice(1).join(' ')].map((x) => x.trim()).filter(Boolean);
      const voice = (text: string) => fetch('/api/gemini', { method: 'POST', signal: stop.signal, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ task: 'tts', text, voice: 'Kore' }) }).then((x) => x.json()).catch(() => ({}));
      const reqs = parts.map(voice);
      let usedBrowser = false;
      for (let k = 0; k < reqs.length; k++) {
        const a = await reqs[k];
        if (stop.signal.aborted) return;
        const f = a.audio ? await decodeTo16k(base64ToBytes(a.audio)).catch(() => null) : null;
        if (stop.signal.aborted) return;
        if (f) { await playF32(f, 16000, stop.signal); continue; }
        if (!('speechSynthesis' in window)) break;
        // Fallback when the free Gemini voice quota is used up: the browser's own Hindi voice for the rest.
        usedBrowser = true;
        const u = new SpeechSynthesisUtterance(parts.slice(k).join(' '));
        u.lang = 'hi-IN';
        u.rate = 1.02;
        stop.signal.addEventListener('abort', () => speechSynthesis.cancel());
        await new Promise((res) => { u.onend = res; u.onerror = res; speechSynthesis.speak(u); });
        break;
      }
      log('summary', 'Owner summary', { ms: Math.round(performance.now() - t0), ok: true, detail: `${j.model} + ${usedBrowser ? 'browser voice' : 'Gemini voice'}` });
      setPlaying(null);
    } catch (e: any) {
      if (e?.name !== 'AbortError') setErr(e.message || 'Failed');
      setPlaying(null);
    }
    setBusy(false);
  };

  return (
    <div className="owner">
      <div className="stat-row">
        <Stat label="Sales today" v={inr(sales)} />
        <Stat label="Paid to shops" v={inr(cash)} />
        {approvals.length ? <Stat label="To approve" v={approvals.length} tone="warn" /> : <Stat label="Orders today" v={todays.length} />}
      </div>
      {(() => {
        // Restock reminder: items running out at this business's shops (a good moment to send an order).
        const low = s.shops.flatMap((sh) => lowStock(sh.id).map((x) => ({ ...x, shop: sh.name })));
        return low.length ? (
          <div className="restock" role="status">
            <span className="rs-ico" aria-hidden>🔔</span>
            <div className="rs-body"><b>Restock soon at your shops</b>
              <div className="rs-items">{low.slice(0, 4).map((x) => <span key={x.shop + x.sku} className={x.stock === 0 ? 'out' : ''}>{x.shop}: {x.name} · {x.stock === 0 ? 'khatam' : `${x.stock} peti`}</span>)}{low.length > 4 && <span>+{low.length - 4}</span>}</div>
            </div>
          </div>
        ) : null;
      })()}
      <OrdersBoard />
      <h4>Today's summary</h4>
      <div className="summary-box">
        {!todays.length ? <Empty text="No orders today yet. The spoken summary is ready once your team books orders." /> : (
          playing ? (
            <button className="btn" onClick={() => { playing.abort(); setPlaying(null); }}>
              <Icon name="stop" size={15} /> Stop
            </button>
          ) : (
            <button className="btn primary" onClick={summary} disabled={busy}>
              <Icon name="play" size={15} /> {busy ? 'Writing summary…' : 'Hear today\'s summary'}
            </button>
          )
        )}
        {err && <div className="err">{err}</div>}
        {s.ownerSummary && (
          <blockquote className="summary-text">
            {s.ownerSummary.text}
            <footer>{s.ownerSummary.model} · {s.ownerSummary.ms} ms · {time(s.ownerSummary.at)}</footer>
          </blockquote>
        )}
      </div>
    </div>
  );
}

/** Malik: every order from the team in one list. Approve one, or tick several and approve together. */
function OrdersBoard() {
  const s = useScoped();
  const ownerId = useContext(ScopeCtx);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [open, setOpen] = useState<string | null>(null);
  const [filter0, setFilter] = useState<'pending' | 'shop' | 'unpaid' | 'paid' | null>(null);
  useStore((x) => x.payments);
  const rep = (id?: string) => s.users.find((u) => u.id === id)?.name || '—';
  const shop = (id: string) => s.shops.find((x) => x.id === id);
  const [repF, setRepF] = useState('all');
  const allOrders = s.drafts.filter((d) => d.status !== 'draft').sort((a, b) => b.updatedAt - a.updatedAt);
  const repIds = Array.from(new Set(allOrders.map((d) => d.repId || '')));
  const orders = repF === 'all' ? allOrders : allOrders.filter((d) => (d.repId || '') === repF);
  const pending = orders.filter((d) => d.status === 'owner_approval');
  const paidOf = (d: (typeof orders)[number]) => orderPay(d).status === 'received';
  const count = (k: 'pending' | 'shop' | 'unpaid' | 'paid') => orders.filter((d) => k === 'pending' ? d.status === 'owner_approval' : k === 'shop' ? ['awaiting_shopkeeper', 'shop_verified', 'confirmed'].includes(d.status) : k === 'unpaid' ? d.status === 'committed' && !paidOf(d) : (d.status === 'committed' && paidOf(d)) || ['cancelled', 'disputed'].includes(d.status)).length;
  const filter = filter0 ?? ((['pending', 'shop', 'unpaid', 'paid'] as const).find((k) => count(k)) || 'shop');
  const shown = orders.filter((d) => filter === 'pending' ? d.status === 'owner_approval' : filter === 'shop' ? ['awaiting_shopkeeper', 'shop_verified', 'confirmed'].includes(d.status) : filter === 'unpaid' ? d.status === 'committed' && !paidOf(d) : (d.status === 'committed' && paidOf(d)) || ['cancelled', 'disputed'].includes(d.status));
  const toggle = (id: string) => setSel((x) => { const n = new Set(x); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const isOver = (d: { shopId: string; newBalance: number }) => { const sh = s.shops.find((x) => x.id === d.shopId); return !!sh && d.newBalance > sh.creditLimit; };
  const approveSel = () => {
    const over = orders.filter((d) => sel.has(d.id) && isOver(d)).length;
    if (over && !confirm(`${over} of ${sel.size} orders are above the shop's credit limit. Approve anyway?`)) return;
    sel.forEach((id) => ownerDecide(id, true)); setSel(new Set());
  };
  const when = (t: number) => new Date(t).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  const voiceItems = orders.filter((d) => d.status === 'owner_approval' || d.status === 'shop_verified' || (d.status === 'committed' && ['unpaid', 'rejected'].includes(orderPay(d).status)))
    .map((d) => ({ id: d.id, label: `${shop(d.shopId)?.name}, rep ${rep(d.repId)}, ${inr(d.orderTotal)}, ${d.status === 'owner_approval' ? 'waiting for approval' : d.status === 'shop_verified' ? 'shop changed it, needs final OK' : 'payment due'}${isOver(d) ? ', above credit limit' : ''}` }));
  const onVoice = (r: CmdResult) => {
    const want = (st: string, extra?: (d: (typeof orders)[number]) => boolean) => orders.filter((d) => d.status === st && (!extra || extra(d)) && (r.all || !r.ids.length ? true : r.ids.includes(d.id)));
    const names = (ds: typeof orders) => ds.map((d) => shop(d.shopId)?.name).join(', ');
    if (r.action === 'approve' || r.action === 'reject') {
      const ds = want('owner_approval'); if (!ds.length) return 'Approve karne ko kuch nahi hai.';
      ds.forEach((d) => ownerDecide(d.id, r.action === 'approve'));
      const over = ds.filter(isOver).length;
      return `${r.action === 'approve' ? '✓ Approved' : '✕ Rejected'}: ${names(ds)}${r.action === 'approve' && over ? ` (${over} limit se upar)` : ''}`;
    }
    if (r.action === 'final_ok' || r.action === 'cancel_order') {
      const ds = want('shop_verified'); if (!ds.length) return 'Aisa koi order nahi jisme shop ne badlav kiya ho.';
      ds.forEach((d) => (r.action === 'final_ok' ? repFinalApprove(d.id, 'malik') : rejectShopChanges(d.id, 'malik')));
      return `${r.action === 'final_ok' ? '✓ OK diya' : '✕ Cancel kiya'}: ${names(ds)}`;
    }
    if (r.action === 'pay_cash') {
      const ds = want('committed', (d) => ['unpaid', 'rejected'].includes(orderPay(d).status)); if (!ds.length) return 'Koi payment baaki nahi.';
      ds.forEach((d) => payOrder(d.id, 'cash', 'malik'));
      return `✓ Cash diya, dukaandaar ki haan ka intezaar: ${names(ds)}`;
    }
  };
  return (
    <>
      <div className="ob-head">
        <h4>Orders <span className="h-count">{allOrders.length}</span></h4>
        <div className="filters">
          {([['pending', 'Approve'], ['shop', 'At shop'], ['unpaid', 'Due'], ['paid', 'Paid']] as const).filter(([k]) => k !== 'pending' || count('pending')).map(([k, l]) => <button key={k} className={filter === k ? 'on' : ''} onClick={() => setFilter(k)}>{l} · {count(k)}</button>)}
        </div>
      </div>
      {!!sel.size && ownerId && <button className="btn ok" onClick={approveSel}><Icon name="check" size={15} /> Approve {sel.size} selected</button>}
      {!shown.length && <Empty text={filter === 'pending' ? 'Nothing to approve.' : 'No orders yet. Book one from the Munshi tab.'} />}
      <ul className="ob-list">
        {shown.map((d) => {
          const sh = shop(d.shopId);
          const isP = d.status === 'owner_approval';
          return (
            <li key={d.id} className={`ob-row ${isP ? 'pending' : ''}`}>
              <div className="ob-top" onClick={() => setOpen(open === d.id ? null : d.id)}>
                {isP && ownerId && <input type="checkbox" checked={sel.has(d.id)} onClick={(e) => e.stopPropagation()} onChange={() => toggle(d.id)} aria-label="Select" />}
                <div className="ob-main">
                  <b>{sh?.name}</b> <span className="muted small">{sh?.area}</span>
                  <div className="muted small"><span className="oid">#{d.id.replace(/^ENT-/, '')}</span> · {when(d.updatedAt)} · {d.items.length} items{d.requests?.length ? ` · ${d.requests.length} request` : ''}</div>
                </div>
                <div className="ob-amt"><b>{inr(d.orderTotal)}</b><PayChip d={d} side="business" /><span className={`chip st-${d.status}`}>{STATUS_LABEL[d.status]}</span>{isOver(d) && d.status !== 'cancelled' && <span className="chip over-limit">⚠ Over limit</span>}</div>
              </div>
              {d.status === 'shop_verified' && ownerId && (
                <div className="appr-actions">
                  <button className="btn ok" onClick={() => repFinalApprove(d.id, 'malik')}><Icon name="check" size={15} /> OK, chalega · {inr(d.orderTotal)}</button>
                  <button className="btn" onClick={() => { if (confirm('Cancel this order?')) rejectShopChanges(d.id, 'malik'); }}><Icon name="x" size={15} /> Cancel order</button>
                </div>
              )}
              <OrderPay d={d} who="owner" />
              {open === d.id && (
                <div className="ob-detail">
                  <ul>
                    {d.items.map((i) => (
                      <li key={i.sku} className={i.off || i.unavailable ? 'off' : ''}>
                        {isP && ownerId ? <input type="checkbox" checked={!i.off} onChange={(e) => setRepTick(d.id, i.sku, e.target.checked)} aria-label={i.name} /> : null}
                        <span>{i.askedQty != null && <s>{i.askedQty} </s>}{i.qty} {i.unit} {i.name}{i.unavailable ? ' · not available' : ''}</span><span>{inr(i.amount)}</span>
                      </li>
                    ))}
                    {d.messages?.map((m) => <li key={m.id}><span>💬 <b>{m.from === 'shop' ? sh?.owner || 'Shop' : m.from === 'malik' ? 'You' : rep(d.repId)}:</b> {m.text}</span></li>)}
                    {d.requests?.map((r) => <li key={r.id}><span>📝 {r.qty} {r.text}{r.by ? ` · ${r.by.label}` : ''}</span><span className="muted small">{r.status}</span></li>)}
                  </ul>
                  <div className="muted small">Balance {inr(d.prevBalance)} → {inr(d.newBalance)}{sh && d.newBalance > sh.creditLimit ? ` · above limit ${inr(sh.creditLimit)}${d.ownerApproval?.status === 'approved' && d.ownerApproval.at ? ` · approved by you ${when(d.ownerApproval.at)}` : isP ? ' · needs your OK' : ''}` : ''}{d.payment.amount ? ` · paid ${inr(d.payment.amount)} ${d.payment.mode}` : ''}</div>
                  {isP && ownerId && (
                    <div className="appr-actions">
                      <button className="btn ok" onClick={() => ownerDecide(d.id, true)}><Icon name="check" size={15} /> Approve & send to shop</button>
                      <button className="btn" onClick={() => { const why = prompt('Reason (optional)') || undefined; ownerDecide(d.id, false, why); }}><Icon name="x" size={15} /> Reject</button>
                    </div>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}

function RouteCard() {
  const route = useStore((s) => s.route);
  const shops = useStore((s) => s.shops);
  const [busy, setBusy] = useState(false);
  const plan = async () => {
    setBusy(true);
    const t0 = performance.now();
    const r = planRoute();
    store.set((s) => { s.route = { ...r, at: Date.now() }; });
    log('tool', "Tomorrow's route planned", { ok: true, detail: `${r.stops.length} stops · ${r.totalKm} km · nearest-first from the godown` });
    try {
      const res = await fetch('/api/gemini', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ task: 'route', plan: r, company: brand.company, rep: brand.repName }) });
      const j = await res.json();
      if (res.ok) {
        store.set((s) => { if (s.route) { s.route.narrative = j.text; s.route.model = j.model; } });
        metric('tool', performance.now() - t0, 'route');
      }
    } catch {}
    setBusy(false);
  };
  // tiny map: project lat/lng into the box
  const pts = route ? [{ lat: DEPOT.lat, lng: DEPOT.lng }, ...route.stops.map((st) => shops.find((x) => x.id === st.shopId)!.gps)] : [];
  const lats = pts.map((p) => p.lat), lngs = pts.map((p) => p.lng);
  const [a, b, c, d] = [Math.min(...lats), Math.max(...lats), Math.min(...lngs), Math.max(...lngs)];
  const X = (lng: number) => 20 + ((lng - c) / (d - c || 1)) * 260;
  const Y = (lat: number) => 150 - ((lat - a) / (b - a || 1)) * 130;
  return (
    <>
      <h4>Tomorrow's route</h4>
      <div className="route">
        <button className="btn" onClick={plan} disabled={busy}><Icon name="pin" size={15} /> {busy ? 'Planning…' : route ? 'Re-plan' : `Plan tomorrow for ${brand.repName}`}</button>
        {route && (
          <div className="route-body">
            <svg viewBox="0 0 300 165" className="route-map" role="img" aria-label="Route map">
              <polyline points={pts.map((p) => `${X(p.lng)},${Y(p.lat)}`).join(' ')} />
              {pts.map((p, i) => (
                <g key={i} transform={`translate(${X(p.lng)},${Y(p.lat)})`}>
                  <circle r={i === 0 ? 6 : 9} className={i === 0 ? 'depot' : ''} />
                  {i > 0 && <text dy="3.5">{i}</text>}
                </g>
              ))}
            </svg>
            <ol className="stops">
              {route.stops.map((st) => (
                <li key={st.shopId}><b>{st.name}</b> <span className="muted">{st.area} · {st.km} km</span><div>{st.reasons.join(' · ')}</div></li>
              ))}
              {!route.stops.length && <li>No visits needed tomorrow.</li>}
            </ol>
          </div>
        )}
        {route?.narrative && <blockquote className="summary-text small">{route.narrative}<footer>{route.model} · {route.totalKm} km total</footer></blockquote>}
      </div>
    </>
  );
}

/** Owner view: the team, which rep takes orders from which shop, and how much. */
function Team() {
  const s = useScoped();
  const ownerId = useContext(ScopeCtx);
  const [inv, setInv] = useState('');
  const [invName, setInvName] = useState('');
  const [msg, setMsg] = useState('');
  const reps = s.users.filter((u) => u.role === 'rep');
  const isInv = (r: (typeof reps)[number]) => !!ownerId && !(r.ownerId === ownerId && r.teamStatus) && !!r.invites?.includes(ownerId);
  const shopOf = (id: string) => s.shops.find((x) => x.id === id);
  const done = s.drafts.filter((d) => d.status === 'committed');
  const invite = () => { const r = inviteRep(ownerId!, inv, invName); setMsg(r.ok ? '✓ Invite sent — the rep accepts it in their app (Me)' : r.error!); if (r.ok) { setInv(''); setInvName(''); } };
  return (
    <div className="books">
      {ownerId && (
        <form className="invite-row" onSubmit={(e) => { e.preventDefault(); invite(); }}>
          <input placeholder="Rep name" value={invName} onChange={(e) => setInvName(e.target.value)} />
          <input placeholder="Rep mobile or email" value={inv} onChange={(e) => setInv(e.target.value)} />
          <button className="btn" disabled={!inv.trim()}>+ Add rep</button>
        </form>
      )}
      {msg && <p className="muted">{msg}</p>}
      <h4>Team</h4>
      {!reps.length && <Empty text="No reps yet. Add one by mobile number." />}
      {reps.map((r) => {
        const mine = done.filter((d) => d.repId === r.id);
        const shops = s.links.filter((l) => l.repId === r.id && l.status === 'connected').map((l) => shopOf(l.shopId)).filter(Boolean);
        const waiting = s.drafts.filter((d) => d.repId === r.id && ['awaiting_shopkeeper', 'owner_approval'].includes(d.status)).length;
        return (
          <div key={r.id} className={`rep-card ${isInv(r) ? 'invited' : ''}`}>
            <div className="rep-top">
              <div><b>{r.name}</b> <span className="muted small">{r.phone || r.email}{r.joinedAt && r.teamStatus === 'active' && r.ownerId === ownerId ? ` · joined ${new Date(r.joinedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}` : ''}</span></div>
              {isInv(r) ? <span className="row-btns"><span className="chip">Invite sent</span>{ownerId && <button className="link small" onClick={() => cancelInvite(r.id, ownerId)}>Cancel</button>}</span>
                : r.teamStatus === 'requested' ? <span className="row-btns"><span className="chip">Wants to join</span>{ownerId && <><button className="btn ok" onClick={() => answerJoin(r.id, true)}>Accept</button><button className="btn" onClick={() => answerJoin(r.id, false)}>Deny</button></>}</span>
                : <span className="chip ok">Active</span>}
              {ownerId && r.teamStatus === 'active' && r.ownerId === ownerId && <button className="link small" onClick={() => removeFromTeam(r.id)}>Remove</button>}
            </div>
            <div className="rep-stats">
              <span><b>{shops.length}</b> shops</span>
              <span><b>{mine.length}</b> orders</span>
              <span><b>{inr(mine.reduce((a, d) => a + d.orderTotal, 0))}</b> sales</span>
              <span><b>{inr(mine.reduce((a, d) => a + d.payment.amount, 0))}</b> cash</span>
              <span><b>{waiting}</b> waiting</span>
            </div>
            {!!shops.length && (
              <table className="rep-shops">
                <thead><tr><th>Shop</th><th>Orders</th><th>Sales</th><th>Due</th></tr></thead>
                <tbody>
                  {shops.map((sh) => {
                    const o = mine.filter((d) => d.shopId === sh!.id);
                    return <tr key={sh!.id}><td>{sh!.name}<br /><span className="muted small">{sh!.area}</span></td><td>{o.length}</td><td>{inr(o.reduce((a, d) => a + d.orderTotal, 0))}</td><td className={sh!.balance / sh!.creditLimit > 0.8 ? 'warn' : ''}>{inr(sh!.balance)}</td></tr>;
                  })}
                </tbody>
              </table>
            )}
          </div>
        );
      })}
      <h4>Who sold what</h4>
      {!done.length && <Empty text="No saved orders yet." />}
      <table>
        <tbody>
          {[...done].reverse().slice(0, 40).map((d) => (
            <tr key={d.id}>
              <td>{s.users.find((u) => u.id === d.repId)?.name || '—'}</td>
              <td>{shopOf(d.shopId)?.name}</td>
              <td>{d.items.filter((i) => !i.unavailable).map((i) => `${i.qty} ${i.name.split(' ')[0]}`).join(', ')}</td>
              <td className="num">{inr(d.orderTotal)}</td>
              <td className="muted">{time(d.committedAt || d.updatedAt)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Admin only: every account, shop and rep↔shop link. */
function People() {
  const s = useStore((x) => x);
  const [msg, setMsg] = useState('');
  const shopName = (id: string) => s.shops.find((x) => x.id === id)?.name || id;
  const userName = (id: string) => s.users.find((x) => x.id === id)?.name || id;
  return (
    <div className="books">
      <button className="btn" onClick={async () => { try { const p = await myLocation(); seedDemoShopsAround(p); setMsg('✓ 6 demo shops placed around your location'); } catch (e: any) { setMsg(e.message); } }}>📍 Place demo shops around my location</button>
      {msg && <p className="muted">{msg}</p>}
      <h4>Accounts ({s.users.length})</h4>
      <table><tbody>{s.users.map((u) => <tr key={u.id}><td>{u.role}</td><td><b>{u.name}</b></td><td className="mono">{u.phone || u.email}</td><td>{u.shopId ? shopName(u.shopId) : u.ownerId ? `team: ${userName(u.ownerId)}${u.teamStatus === 'invited' ? ' (invited)' : ''}` : ''}</td></tr>)}</tbody></table>
      <h4>Shops ({s.shops.length})</h4>
      <table><tbody>{s.shops.map((x) => <tr key={x.id}><td><b>{x.name}</b></td><td>{x.area}</td><td className="mono">{x.phone}</td><td>{x.pinned ? '📍' : '—'}</td><td className="num">{inr(x.balance)}</td></tr>)}</tbody></table>
      <h4>Links</h4>
      <table><tbody>{s.links.map((l) => <tr key={l.id}><td>{userName(l.repId)}</td><td>↔ {shopName(l.shopId)}</td><td>{l.status}</td></tr>)}</tbody></table>
    </div>
  );
}

function PaidTag({ d }: { d: State['drafts'][number] }) {
  useStore((s) => s.payments);
  const p = orderPay(d);
  if (!p.due && !p.payment) return null;
  return <span className={`chip ${p.status === 'received' ? 'ok' : ''}`}>{p.status === 'received' ? '✓ Paid' : p.status === 'claimed' ? 'Paid · shop to confirm' : p.status === 'rejected' ? 'Shop: not received' : 'Unpaid'}</span>;
}

import React from 'react';
import type { Draft } from '../backend/store';
import { store, inr, useStore } from '../backend/store';
import { orderPay } from '../backend/api';

const P = (d: string) => <path d={d} />;
const paths: Record<string, React.ReactNode> = {
  mic: <>{P('M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3Z')}{P('M5 11a7 7 0 0 0 14 0M12 18v3')}</>,
  stop: <rect x="7" y="7" width="10" height="10" rx="2" />,
  send: P('M4 12 20 4l-6 16-3-7-7-1Z'),
  check: P('m5 12 5 5 9-10'),
  x: P('M6 6l12 12M18 6 6 18'),
  logout: <>{P('M10 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h4')}{P('M15 8l4 4-4 4M19 12H9')}</>,
  pin: <>{P('M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11Z')}<circle cx="12" cy="10" r="2.5" /></>,
  wave: P('M3 12h2M7 8v8M11 5v14M15 8v8M19 11v2'),
  bolt: P('M13 3 5 14h6l-1 7 8-11h-6l1-7Z'),
  shield: <>{P('M12 3 5 6v6c0 4.4 3 7.6 7 9 4-1.4 7-4.6 7-9V6l-7-3Z')}{P('m9 12 2 2 4-4')}</>,
  book: <>{P('M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3V4Z')}{P('M5 17a3 3 0 0 1 3-3h11')}</>,
  user: <><circle cx="12" cy="8" r="4" />{P('M4 21a8 8 0 0 1 16 0')}</>,
  clock: <><circle cx="12" cy="12" r="9" />{P('M12 7v5l3 2')}</>,
  flask: P('M9 3h6M10 3v6L4.5 18.5A2 2 0 0 0 6.2 21h11.6a2 2 0 0 0 1.7-2.5L14 9V3'),
  play: P('M7 4v16l13-8L7 4Z'),
  reset: P('M4 12a8 8 0 1 0 2.3-5.7M4 4v4h4'),
  spark: P('M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6'),
  phone: <><rect x="6" y="2" width="12" height="20" rx="3" />{P('M11 18h2')}</>,
  alert: <>{P('M12 3 2 20h20L12 3Z')}{P('M12 10v4M12 17v.5')}</>,
  camera: <>{P('M4 8h3l2-3h6l2 3h3v11H4V8Z')}<circle cx="12" cy="13" r="3.5" /></>,
  external: P('M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5'),
};

export function Icon({ name, size = 18, className = '' }: { name: keyof typeof paths | string; size?: number; className?: string }) {
  return (
    <svg className={`icon ${className}`} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {paths[name]}
    </svg>
  );
}

import type { StrKey } from '../strings';

export const STATUS_KEY: Record<Draft['status'], StrKey> = {
  draft: 'status_draft', owner_approval: 'status_owner', awaiting_shopkeeper: 'status_awaiting', shop_verified: 'status_verified', confirmed: 'status_confirmed', disputed: 'status_disputed', committed: 'status_saved', cancelled: 'status_cancelled',
};

export const STATUS_LABEL: Record<Draft['status'], string> = {
  draft: 'Writing the list',
  owner_approval: 'To approve',
  awaiting_shopkeeper: 'Waiting for shop',
  shop_verified: 'Shop changed it — final OK needed',
  confirmed: 'Shop confirmed',
  disputed: 'Not verified',
  committed: 'Saved to books',
  cancelled: 'Cancelled',
};

/** The three-step "Do-taraf haan" progress: rep yes → shopkeeper yes → saved. */
export function HaanSteps({ d }: { d: Draft }) {
  useStore((x) => x.payments); // light up the payment steps when money moves
  const malikYes = ['awaiting_shopkeeper', 'shop_verified', 'confirmed', 'disputed', 'committed'].includes(d.status);
  const repYes = ['owner_approval', 'awaiting_shopkeeper', 'shop_verified', 'confirmed', 'disputed', 'committed'].includes(d.status);
  const shopYes = ['shop_verified', 'confirmed', 'committed'].includes(d.status);
  const saved = d.status === 'committed';
  // Orders booked by the malik himself skip the approval step.
  const byMalik = store.get().users.find((u) => u.id === d.repId)?.role === 'owner';
  const steps = [
    ...(byMalik ? [{ label: 'Business', done: malikYes, active: d.status === 'draft' }] : [
      { label: 'Rep', done: repYes, active: d.status === 'draft' },
      { label: 'Business', done: malikYes, active: d.status === 'owner_approval' },
    ]),
    { label: 'Shop', done: shopYes, active: d.status === 'awaiting_shopkeeper', bad: d.status === 'disputed' },
    { label: d.status === 'shop_verified' ? (byMalik ? 'Final OK' : 'Rep: final OK') : 'Saved', done: saved, active: d.status === 'confirmed' || d.status === 'shop_verified' },
  ];
  // Money after the order is saved: Business pays, then the shop says Received.
  if (!['cancelled', 'disputed'].includes(d.status)) {
    const pay = saved ? orderPay(d) : null;
    const paid = !!pay && (pay.status === 'claimed' || pay.status === 'received');
    steps.push(
      { label: 'Paid', done: paid, active: !!pay && pay.status === 'unpaid', bad: pay?.status === 'rejected' },
      { label: 'Received', done: pay?.status === 'received', active: pay?.status === 'claimed' },
    );
  }
  return (
    <div className="haan-steps">
      {steps.map((s, i) => (
        <React.Fragment key={s.label}>
          {i > 0 && <span className={`haan-line ${s.done || s.active ? 'on' : ''}`} />}
          <span className={`haan-step ${s.done ? 'done' : ''} ${s.active ? 'active' : ''} ${s.bad ? 'bad' : ''}`}>
            <span className="dot">{s.done ? <Icon name="check" size={11} /> : s.bad ? <Icon name="x" size={11} /> : i + 1}</span>
            {s.label}
          </span>
        </React.Fragment>
      ))}
    </div>
  );
}

export function DraftLines({ d, compact = false }: { d: Draft; compact?: boolean }) {
  const shop = store.get().shops.find((s) => s.id === d.shopId);
  return (
    <div className={`draft-lines ${compact ? 'compact' : ''}`}>
      {d.items.map((i) => (
        <div className={`row ${i.unavailable ? 'struck' : ''}`} key={i.sku}>
          <span className="qty">{i.qty}</span>
          <span className="name">{i.unit} {i.name}</span>
          <span className="amt">{inr(i.amount)}</span>
        </div>
      ))}
      {!!d.items.length && (
        <div className="row total">
          <span />
          <span className="name">Order total</span>
          <span className="amt">{inr(d.orderTotal)}</span>
        </div>
      )}
      {d.payment.amount > 0 && (
        <div className="row pay">
          <span className="qty">₹</span>
          <span className="name">{d.payment.mode.toUpperCase()} received</span>
          <span className="amt">−{inr(d.payment.amount)}</span>
        </div>
      )}
      <div className="row bal">
        <span />
        <span className="name">Balance {inr(d.prevBalance)} →</span>
        <span className={`amt ${shop && d.newBalance > shop.creditLimit ? 'warn' : ''}`}>{inr(d.newBalance)}</span>
      </div>
      {d.nextVisit && (
        <div className="row visit">
          <span className="qty">↻</span>
          <span className="name">Next visit</span>
          <span className="amt">{d.nextVisit.label}</span>
        </div>
      )}
    </div>
  );
}

export const time = (t: number) => new Date(t).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
export const timeS = (t: number) => new Date(t).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

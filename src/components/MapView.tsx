// Free map (OpenStreetMap tiles via Leaflet). No key, no billing.
import { useEffect, useRef, useState } from 'react';
import { useStore } from '../backend/store';
const near = (a?: { lat: number; lng: number }, b?: { lat: number; lng: number }) => !!a && !!b && Math.abs(a.lat - b.lat) < 1e-5 && Math.abs(a.lng - b.lng) < 1e-5;
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

export type Pin = { id: string; lat: number; lng: number; label: string; kind: 'linked' | 'pending' | 'other' | 'me' | 'pin'; acc?: number };
const COLOR: Record<Pin['kind'], string> = { linked: '#1f8a4c', pending: '#d08a00', other: '#5b6470', me: '#1d6fe0', pin: '#c0392b' };

export function MapView({ center, zoom = 13, pins, onPick, onPin, height = 220 }: { center: { lat: number; lng: number }; zoom?: number; pins: Pin[]; onPick?: (p: { lat: number; lng: number }) => void; onPin?: (id: string) => void; height?: number }) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map>();
  const layer = useRef<L.LayerGroup>();
  const pick = useRef(onPick);
  const tap = useRef(onPin);
  pick.current = onPick;
  tap.current = onPin;

  useEffect(() => {
    if (!el.current || map.current) return;
    const m = L.map(el.current, { zoomControl: true, attributionControl: true, zoomAnimation: false, markerZoomAnimation: false, fadeAnimation: false, inertia: false }).setView([center.lat, center.lng], zoom);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(m);
    m.on('click', (e: L.LeafletMouseEvent) => pick.current?.({ lat: e.latlng.lat, lng: e.latlng.lng }));
    layer.current = L.layerGroup().addTo(m);
    map.current = m;
    const tm = setTimeout(() => map.current === m && m.invalidateSize(), 50);
    return () => { clearTimeout(tm); map.current = undefined; m.off(); m.stop(); m.remove(); };
  }, []);

  // Move the map only when the centre really changed (no shaking on every re-render).
  const last = useRef(center);
  useEffect(() => {
    if (near(last.current, center)) return;
    last.current = center;
    map.current?.setView([center.lat, center.lng], Math.max(zoom, map.current.getZoom()), { animate: false });
  }, [center.lat, center.lng]);
  const pinKey = pins.map((p) => `${p.id}:${p.kind}:${p.lat.toFixed(6)},${p.lng.toFixed(6)}`).join('|');

  useEffect(() => {
    const g = layer.current;
    if (!g) return;
    g.clearLayers();
    pins.forEach((p) => {
      if (p.kind === 'pin') {
        // The shop's own pin: drag it (or tap the map) to move it.
        const icon = L.divIcon({ className: 'pin-icon', html: '<span>📍</span>', iconSize: [34, 34], iconAnchor: [17, 32] });
        const m = L.marker([p.lat, p.lng], { icon, draggable: !!pick.current, autoPan: true });
        m.on('dragend', () => { const ll = m.getLatLng(); pick.current?.({ lat: ll.lat, lng: ll.lng }); });
        m.bindTooltip(p.label, { direction: 'top', offset: [0, -30] });
        m.addTo(g);
        return;
      }
      if (p.kind === 'me') {
        L.circle([p.lat, p.lng], { radius: Math.min(2000, Math.max(15, p.acc ?? 40)), color: COLOR.me, weight: 1, fillOpacity: 0.12 }).addTo(g);
      }
      const mk = L.circleMarker([p.lat, p.lng], { radius: p.kind === 'me' ? 9 : 8, color: '#fff', weight: 2, fillColor: COLOR[p.kind], fillOpacity: 1 });
      mk.bindTooltip(p.label, { direction: 'top', offset: [0, -6] });
      mk.on('click', () => tap.current?.(p.id));
      mk.addTo(g);
    });
  }, [pinKey]);

  return <div ref={el} className="map" style={{ height }} role="application" aria-label="Map" />;
}

/** Real phone GPS (fresh, high accuracy). Watches for a few seconds and keeps the most accurate fix. */
export function myLocation(maxMs = 12000): Promise<{ lat: number; lng: number; acc: number }> {
  return new Promise((res, rej) => {
    if (!navigator.geolocation) return rej(new Error('No GPS on this device'));
    let best: { lat: number; lng: number; acc: number } | null = null;
    const done = () => {
      navigator.geolocation.clearWatch(id); clearTimeout(tm);
      best ? res(best) : rej(new Error('Location nahi mili. Phone ka GPS on karein, ya map pe tap karke apni jagah rakhein.'));
    };
    const id = navigator.geolocation.watchPosition(
      (p) => {
        const f = { lat: p.coords.latitude, lng: p.coords.longitude, acc: Math.round(p.coords.accuracy) };
        if (!best || f.acc < best.acc) best = f;
        if (f.acc <= 25) done(); // good enough
      },
      (e) => { if (e.code === e.PERMISSION_DENIED) { navigator.geolocation.clearWatch(id); clearTimeout(tm); rej(new Error('Location permission chahiye — browser mein allow karein.')); } },
      { enableHighAccuracy: true, timeout: maxMs, maximumAge: 0 },
    );
    const tm = setTimeout(done, maxMs);
  });
}

/** Free place search (OpenStreetMap Nominatim). */
export async function geocode(q: string): Promise<{ lat: number; lng: number; label: string } | null> {
  const u = new URL('https://nominatim.openstreetmap.org/search');
  u.search = new URLSearchParams({ q, format: 'jsonv2', countrycodes: 'in', limit: '1' }).toString();
  // (no city bias: the rep can look anywhere in India)
  const j = (await (await fetch(u, { headers: { 'Accept-Language': 'en' } })).json()) as any[];
  return j[0] ? { lat: +j[0].lat, lng: +j[0].lon, label: j[0].display_name.split(',').slice(0, 2).join(',') } : null;
}

/** Turn-by-turn directions from wherever the phone is to the shop. */
export const gmapsDirections = (p: { lat: number; lng: number }) => `https://www.google.com/maps/dir/?api=1&destination=${p.lat.toFixed(6)},${p.lng.toFixed(6)}`;
export const gmapsLink = (p: { lat: number; lng: number }) => `https://www.google.com/maps/search/?api=1&query=${p.lat.toFixed(6)},${p.lng.toFixed(6)}`;

/** Area / locality box: suggestions appear while typing (known areas first, then free OpenStreetMap search). */
export function AreaInput({ value, onChange, onPick, disabled, placeholder }: { value: string; onChange: (v: string) => void; onPick?: (p: { lat: number; lng: number; label: string }) => void; disabled?: boolean; placeholder?: string }) {
  const [list, setList] = useState<{ label: string; sub?: string; lat?: number; lng?: number }[]>([]);
  const [open, setOpen] = useState(false);
  const known = useStore((s) => Array.from(new Set(s.shops.map((x) => x.area).filter(Boolean))));
  useEffect(() => {
    const q = value.trim();
    if (!open || q.length < 2) { setList([]); return; }
    const local = known.filter((a) => a.toLowerCase().includes(q.toLowerCase())).slice(0, 3).map((a) => ({ label: a }));
    setList(local);
    const ac = new AbortController();
    const tm = setTimeout(async () => {
      try {
        const g = await areaSearch(q, ac.signal);
        setList([...local, ...g.filter((x) => !local.some((l) => l.label.toLowerCase() === x.label.toLowerCase()))].slice(0, 6));
      } catch {}
    }, 350);
    return () => { clearTimeout(tm); ac.abort(); };
  }, [value, open]);
  return (
    <div className="area-input">
      <input value={value} disabled={disabled} placeholder={placeholder} autoComplete="off" onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)} onChange={(e) => { onChange(e.target.value); setOpen(true); }} />
      {open && !!list.length && (
        <ul className="area-sugg" role="listbox">
          {list.map((x, i) => (
            <li key={i} role="option" aria-selected={false} onMouseDown={(e) => { e.preventDefault(); onChange(x.label); if (x.lat != null) onPick?.({ lat: x.lat, lng: x.lng!, label: x.label }); setOpen(false); }}>
              <b>{x.label}</b>{x.sub && <span>{x.sub}</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Free place suggestions in India: Photon (made for type-ahead), else Nominatim. */
async function areaSearch(q: string, signal: AbortSignal) {
  try {
    const u = `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=6&lang=en&bbox=68.1,6.5,97.4,35.7`;
    const j: any = await (await fetch(u, { signal })).json();
    const out = (j.features || []).filter((f: any) => !f.properties.countrycode || f.properties.countrycode === 'IN').map((f: any) => {
      const p = f.properties;
      return { label: p.name, sub: [p.district || p.city, p.state].filter((x: string) => x && x !== p.name).join(', '), lat: f.geometry.coordinates[1], lng: f.geometry.coordinates[0] };
    }).filter((x: any) => x.label);
    if (out.length) return out as { label: string; sub?: string; lat: number; lng: number }[];
  } catch (e: any) { if (e?.name === 'AbortError') throw e; }
  const u = new URL('https://nominatim.openstreetmap.org/search');
  u.search = new URLSearchParams({ q, format: 'jsonv2', countrycodes: 'in', limit: '6', addressdetails: '1' }).toString();
  const j = (await (await fetch(u, { signal, headers: { 'Accept-Language': 'en' } })).json()) as any[];
  return j.map((r) => ({ label: r.name || r.display_name.split(',')[0], sub: r.display_name.split(',').slice(1, 3).join(',').trim(), lat: +r.lat, lng: +r.lon }));
}

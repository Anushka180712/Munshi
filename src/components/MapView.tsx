// Free map (OpenStreetMap tiles via Leaflet). No key, no billing.
import { useEffect, useRef } from 'react';
const near = (a?: { lat: number; lng: number }, b?: { lat: number; lng: number }) => !!a && !!b && Math.abs(a.lat - b.lat) < 1e-5 && Math.abs(a.lng - b.lng) < 1e-5;
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

export type Pin = { id: string; lat: number; lng: number; label: string; kind: 'linked' | 'pending' | 'other' | 'me' | 'pin' };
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
        L.circle([p.lat, p.lng], { radius: 60, color: COLOR.me, weight: 1, fillOpacity: 0.12 }).addTo(g);
      }
      const mk = L.circleMarker([p.lat, p.lng], { radius: p.kind === 'me' ? 9 : 8, color: '#fff', weight: 2, fillColor: COLOR[p.kind], fillOpacity: 1 });
      mk.bindTooltip(p.label, { direction: 'top', offset: [0, -6] });
      mk.on('click', () => tap.current?.(p.id));
      mk.addTo(g);
    });
  }, [pinKey]);

  return <div ref={el} className="map" style={{ height }} role="application" aria-label="Map" />;
}

/** Browser GPS, with a short timeout. */
export function myLocation(): Promise<{ lat: number; lng: number }> {
  return new Promise((res, rej) => {
    if (!navigator.geolocation) return rej(new Error('No GPS on this device'));
    navigator.geolocation.getCurrentPosition((p) => res({ lat: p.coords.latitude, lng: p.coords.longitude }), (e) => rej(new Error(e.message || 'Location not allowed')), { enableHighAccuracy: true, timeout: 8000, maximumAge: 60000 });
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

export const gmapsLink = (p: { lat: number; lng: number }) => `https://www.google.com/maps/search/?api=1&query=${p.lat.toFixed(6)},${p.lng.toFixed(6)}`;

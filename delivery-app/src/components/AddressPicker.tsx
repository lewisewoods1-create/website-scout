import { useEffect, useMemo, useRef, useState } from 'react';
import { Circle, MapContainer, Marker, TileLayer, useMap, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { LocateFixed, MapPin, Search } from 'lucide-react';
import { reverseGeocode, searchAddress, supportsAutocomplete, type GeoResult } from '@/lib/geo';
import type { Address } from '@/lib/types';
import { Spinner } from './ui';

const pin = (color: string, glyph: string) =>
  L.divIcon({
    className: '',
    iconSize: [34, 42],
    iconAnchor: [17, 40],
    html: `<div style="width:34px;height:34px;border-radius:50% 50% 50% 0;background:${color};transform:rotate(-45deg);display:flex;align-items:center;justify-content:center;box-shadow:0 4px 10px rgba(0,0,0,.25);border:3px solid #fff"><span style="transform:rotate(45deg);color:#fff;font-size:15px">${glyph}</span></div>`,
  });

function Recenter({ lat, lng }: { lat: number; lng: number }) {
  const map = useMap();
  useEffect(() => { map.flyTo([lat, lng], Math.max(map.getZoom(), 16), { duration: 0.6 }); }, [lat, lng, map]);
  return null;
}

function ClickToMove({ onPick }: { onPick: (lat: number, lng: number) => void }) {
  useMapEvents({ click: (e) => onPick(e.latlng.lat, e.latlng.lng) });
  return null;
}

interface Props {
  store: { lat: number; lng: number; radiusMiles: number; color: string };
  value: Address | null;
  onChange: (a: Address) => void;
  saved?: Address[];
}

export function AddressPicker({ store, value, onChange, saved = [] }: Props) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<GeoResult[]>([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const debounce = useRef<number>(undefined);

  const run = async (q: string) => {
    setBusy(true);
    setMsg(null);
    try {
      const r = await searchAddress(q, store);
      setResults(r);
      if (!r.length) setMsg('No matches. Try your postcode, or drop the pin on the map.');
    } catch {
      setMsg('Address search is unavailable. Drop the pin on the map instead.');
    } finally {
      setBusy(false);
    }
  };

  // As-you-type only with a provider that allows it (Mapbox).
  useEffect(() => {
    if (!supportsAutocomplete) return;
    window.clearTimeout(debounce.current);
    if (query.trim().length < 4) return setResults([]);
    debounce.current = window.setTimeout(() => run(query), 300);
    return () => window.clearTimeout(debounce.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);

  const pick = (r: GeoResult) => {
    onChange({ line1: r.line1 || value?.line1 || '', line2: value?.line2 ?? '', city: r.city ?? '', postcode: r.postcode ?? '', lat: r.lat, lng: r.lng });
    setResults([]);
    setQuery('');
    if (!r.line1) setMsg('Postcode found. Add your house number and street below, then fine-tune the pin.');
  };

  const movePin = async (lat: number, lng: number) => {
    onChange({ ...(value ?? { line1: '' }), lat, lng });
    // Only auto-fill fields the customer hasn't typed yet.
    const r = await reverseGeocode(lat, lng).catch(() => null);
    if (r) onChange({
      ...(value ?? { line1: '' }),
      lat, lng,
      line1: value?.line1 || r.line1,
      city: value?.city || r.city || '',
      postcode: value?.postcode || r.postcode || '',
    });
  };

  const locate = () => {
    if (!navigator.geolocation) return setMsg('Location is not available on this device.');
    setBusy(true);
    navigator.geolocation.getCurrentPosition(
      (p) => { setBusy(false); movePin(p.coords.latitude, p.coords.longitude); },
      () => { setBusy(false); setMsg('Could not get your location.'); },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  const icons = useMemo(() => ({ store: pin('#1c1917', '★'), home: pin(store.color, '⌂') }), [store.color]);
  const radiusM = store.radiusMiles * 1609.34;

  return (
    <div className="space-y-3">
      {saved.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {saved.map((a) => (
            <button key={a.id} type="button" onClick={() => onChange(a)}
              className={`chip ring-1 ${value?.id === a.id ? 'bg-brand text-brand-fg ring-brand' : 'bg-white ring-stone-200'}`}>
              <MapPin className="h-3 w-3" /> {a.label || a.line1}
            </button>
          ))}
        </div>
      )}

      <form className="relative" onSubmit={(e) => { e.preventDefault(); run(query); }}>
        <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-stone-400" />
        <input className="input pl-9 pr-24" placeholder="Postcode or address" value={query}
          onChange={(e) => setQuery(e.target.value)} autoComplete="postal-code" />
        <div className="absolute right-1.5 top-1.5 flex gap-1">
          <button type="button" className="btn-ghost btn-sm" onClick={locate} title="Use my location"><LocateFixed className="h-4 w-4" /></button>
          <button type="submit" className="btn-primary btn-sm">{busy ? <Spinner className="h-4 w-4 text-current" /> : 'Find'}</button>
        </div>
        {results.length > 0 && (
          <ul className="card absolute inset-x-0 top-full z-[500] mt-1 max-h-64 overflow-auto py-1">
            {results.map((r, i) => (
              <li key={i}>
                <button type="button" className="w-full px-3.5 py-2 text-left text-sm hover:bg-stone-50" onClick={() => pick(r)}>
                  {r.label}
                </button>
              </li>
            ))}
          </ul>
        )}
      </form>
      {msg && <p className="text-xs text-stone-500">{msg}</p>}

      <div className="h-64 overflow-hidden rounded-2xl ring-1 ring-stone-200">
        <MapContainer center={value ? [value.lat, value.lng] : [store.lat, store.lng]} zoom={value ? 16 : 12} className="h-full w-full" scrollWheelZoom={false}>
          <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
          <Circle center={[store.lat, store.lng]} radius={radiusM} pathOptions={{ color: store.color, weight: 1.5, fillOpacity: 0.06, dashArray: '6 6' }} />
          <Marker position={[store.lat, store.lng]} icon={icons.store} />
          {value && (
            <>
              <Marker position={[value.lat, value.lng]} icon={icons.home} draggable
                eventHandlers={{ dragend: (e) => { const ll = (e.target as L.Marker).getLatLng(); movePin(ll.lat, ll.lng); } }} />
              <Recenter lat={value.lat} lng={value.lng} />
            </>
          )}
          <ClickToMove onPick={movePin} />
        </MapContainer>
      </div>
      <p className="text-xs text-stone-500">Tap the map or drag the pin to your front door so our driver finds you first time. Dashed ring = delivery area.</p>

      {value && (
        <div className="grid grid-cols-2 gap-2">
          <input className="input col-span-2" placeholder="House number and street *" value={value.line1}
            onChange={(e) => onChange({ ...value, line1: e.target.value })} autoComplete="address-line1" required />
          <input className="input col-span-2" placeholder="Flat, floor, building (optional)" value={value.line2 ?? ''}
            onChange={(e) => onChange({ ...value, line2: e.target.value })} autoComplete="address-line2" />
          <input className="input" placeholder="Town" value={value.city ?? ''}
            onChange={(e) => onChange({ ...value, city: e.target.value })} autoComplete="address-level2" />
          <input className="input" placeholder="Postcode" value={value.postcode ?? ''}
            onChange={(e) => onChange({ ...value, postcode: e.target.value.toUpperCase() })} autoComplete="postal-code" />
        </div>
      )}
    </div>
  );
}

// Address search behind a tiny interface so the provider can be swapped.
//
// Default (free, no key): postcodes.io for UK postcodes, OpenStreetMap
// Nominatim for free text. Nominatim's usage policy forbids keystroke
// autocomplete, so free-text search runs on submit only.
//
// With VITE_MAPBOX_TOKEN set: Mapbox geocoding with as-you-type suggestions.
// For a busy store, Google Places or Mapbox is worth the money: better house-
// number accuracy = fewer drivers ringing customers.

export interface GeoResult {
  label: string;
  line1: string;
  city?: string;
  postcode?: string;
  lat: number;
  lng: number;
}

const MAPBOX = import.meta.env.VITE_MAPBOX_TOKEN as string | undefined;
export const supportsAutocomplete = Boolean(MAPBOX);

const UK_POSTCODE = /^[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}$/i;

export async function searchAddress(query: string, near?: { lat: number; lng: number }): Promise<GeoResult[]> {
  const q = query.trim();
  if (q.length < 3) return [];

  if (MAPBOX) {
    const prox = near ? `&proximity=${near.lng},${near.lat}` : '';
    const r = await fetch(
      `https://api.mapbox.com/search/geocode/v6/forward?q=${encodeURIComponent(q)}&country=gb&limit=6&types=address,postcode,street${prox}&access_token=${MAPBOX}`,
    );
    const j = await r.json();
    return (j.features ?? []).map((f: any) => ({
      label: f.properties.full_address ?? f.properties.name,
      line1: f.properties.name,
      city: f.properties.context?.place?.name,
      postcode: f.properties.context?.postcode?.name,
      lat: f.geometry.coordinates[1],
      lng: f.geometry.coordinates[0],
    }));
  }

  if (UK_POSTCODE.test(q)) {
    const r = await fetch(`https://api.postcodes.io/postcodes/${encodeURIComponent(q)}`);
    if (r.ok) {
      const { result } = await r.json();
      return [{
        label: `${result.postcode}, ${result.admin_district}`,
        line1: '',
        city: result.post_town ?? result.admin_district,
        postcode: result.postcode,
        lat: result.latitude,
        lng: result.longitude,
      }];
    }
  }

  const viewbox = near ? `&viewbox=${near.lng - 0.3},${near.lat + 0.2},${near.lng + 0.3},${near.lat - 0.2}` : '';
  const r = await fetch(
    `https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&countrycodes=gb&limit=6&q=${encodeURIComponent(q)}${viewbox}`,
    { headers: { 'Accept-Language': 'en-GB' } },
  );
  const j = await r.json();
  return j.map(nominatimToResult);
}

export async function reverseGeocode(lat: number, lng: number): Promise<GeoResult | null> {
  if (MAPBOX) {
    const r = await fetch(`https://api.mapbox.com/search/geocode/v6/reverse?longitude=${lng}&latitude=${lat}&limit=1&access_token=${MAPBOX}`);
    const f = (await r.json()).features?.[0];
    if (!f) return null;
    return {
      label: f.properties.full_address, line1: f.properties.name,
      city: f.properties.context?.place?.name, postcode: f.properties.context?.postcode?.name, lat, lng,
    };
  }
  const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&addressdetails=1&lat=${lat}&lon=${lng}`);
  if (!r.ok) return null;
  const j = await r.json();
  return j?.address ? { ...nominatimToResult(j), lat, lng } : null;
}

function nominatimToResult(j: any): GeoResult {
  const a = j.address ?? {};
  const street = [a.house_number, a.road].filter(Boolean).join(' ');
  return {
    label: j.display_name,
    line1: street || a.building || j.name || '',
    city: a.town ?? a.city ?? a.village ?? a.suburb,
    postcode: a.postcode,
    lat: parseFloat(j.lat),
    lng: parseFloat(j.lon),
  };
}

export const directionsUrl = (lat: number, lng: number) =>
  `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}&travelmode=driving`;

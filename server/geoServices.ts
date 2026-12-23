// Live Geospatial, Weather, Elevation, and OSM Fallback Services (Server-Side)
// Zero API keys required for Open-Meteo, Nominatim, and Overpass.
// Every response explicitly documents provider, freshness timestamp, and data category.

export interface LiveWeatherResponse {
  provider: string;
  data_category: 'live_provider_data';
  observation_type: 'numerical_weather_model_nowcast';
  timestamp: string;
  coordinates: { lat: number; lng: number };
  temperature_c: number;
  rainfall_mm_hr: number;
  wind_speed_kmh: number;
  humidity_percent: number;
  visibility_km: number;
  weather_code: number;
  condition_label: string;
  elevation_m: number | null;
}

export interface ElevationProfileResponse {
  provider: string;
  data_category: 'live_provider_data';
  timestamp: string;
  sampled_points_count: number;
  elevations_m: number[];
  elevation_gain_m: number;
  elevation_loss_m: number;
  min_elevation_m: number;
  max_elevation_m: number;
}

export interface FallbackGeocodeResult {
  provider: string;
  data_category: 'live_provider_data';
  display_name: string;
  lat: number;
  lng: number;
  place_type: string;
}

export interface FallbackChargerResult {
  id: string;
  name: string;
  operator: string | null;
  latitude: number;
  longitude: number;
  address: string | null;
  connector_types: string[];
  max_power_kw: number | null;
  total_ports: number | null;
  available_ports: number | null;
  availability_status: 'Unknown';
  last_updated: string | null;
  provider: string;
}

const weatherCache = new Map<string, { expires: number; data: LiveWeatherResponse }>();
const geocodeCache = new Map<string, { expires: number; data: FallbackGeocodeResult[] }>();
const reverseCache = new Map<string, { expires: number; data: FallbackGeocodeResult }>();

export function isValidLatLng(lat: unknown, lng: unknown): boolean {
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

function mapWmoCodeToLabel(code: number): string {
  if (code === 0) return 'Clear Sky';
  if (code === 1 || code === 2) return 'Partly Cloudy';
  if (code === 3) return 'Overcast';
  if (code === 45 || code === 48) return 'Fog / Mist';
  if (code >= 51 && code <= 57) return 'Drizzle';
  if (code >= 61 && code <= 65) return 'Rain';
  if (code === 66 || code === 67) return 'Freezing Rain';
  if (code >= 71 && code <= 77) return 'Snow';
  if (code >= 80 && code <= 82) return 'Rain Showers';
  if (code >= 95) return 'Thunderstorm';
  return 'Atmospheric Conditions';
}

export async function fetchOpenMeteoWeather(lat: number, lng: number): Promise<LiveWeatherResponse> {
  if (!isValidLatLng(lat, lng)) {
    throw new Error('Invalid latitude or longitude coordinates');
  }

  const cacheKey = `${lat.toFixed(2)},${lng.toFixed(2)}`;
  const cached = weatherCache.get(cacheKey);
  if (cached && cached.expires > Date.now()) {
    return cached.data;
  }

  const url =
    `https://api.open-meteo.com/v1/forecast` +
    `?latitude=${lat.toFixed(4)}&longitude=${lng.toFixed(4)}` +
    `&current=temperature_2m,relative_humidity_2m,precipitation,rain,weather_code,wind_speed_10m,visibility` +
    `&timezone=auto`;

  const resp = await fetch(url, { signal: AbortSignal.timeout(5000) });
  if (!resp.ok) {
    throw new Error(`Open-Meteo weather request failed (${resp.status})`);
  }

  const json = (await resp.json()) as {
    elevation?: number;
    current?: {
      time?: string;
      temperature_2m?: number;
      relative_humidity_2m?: number;
      precipitation?: number;
      rain?: number;
      weather_code?: number;
      wind_speed_10m?: number;
      visibility?: number;
    };
  };

  const c = json.current ?? {};
  const rainMmHr = Number(c.rain ?? c.precipitation ?? 0);
  const visibilityMeters = typeof c.visibility === 'number' ? c.visibility : 10000;
  const visibilityKm = Math.round((visibilityMeters / 1000) * 10) / 10;
  const code = Number(c.weather_code ?? 0);

  const result: LiveWeatherResponse = {
    provider: 'Open-Meteo Live Weather API',
    data_category: 'live_provider_data',
    observation_type: 'numerical_weather_model_nowcast',
    timestamp: c.time ? new Date(c.time).toISOString() : new Date().toISOString(),
    coordinates: { lat, lng },
    temperature_c: Number(c.temperature_2m ?? 28),
    rainfall_mm_hr: Math.round(rainMmHr * 10) / 10,
    wind_speed_kmh: Math.round(Number(c.wind_speed_10m ?? 10) * 10) / 10,
    humidity_percent: Math.round(Number(c.relative_humidity_2m ?? 60)),
    visibility_km: Math.max(0.2, Math.min(25, visibilityKm)),
    weather_code: code,
    condition_label: mapWmoCodeToLabel(code),
    elevation_m: typeof json.elevation === 'number' ? Math.round(json.elevation) : null,
  };

  weatherCache.set(cacheKey, {
    expires: Date.now() + 5 * 60 * 1000,
    data: result,
  });

  return result;
}

export async function fetchOpenMeteoElevationProfile(
  rawPoints: Array<{ lat: number; lng: number }>
): Promise<ElevationProfileResponse> {
  const validPoints = rawPoints.filter((p) => isValidLatLng(p.lat, p.lng));
  if (validPoints.length === 0) {
    throw new Error('At least one valid coordinate point is required for elevation profiling');
  }

  // Downsample up to 40 points to preserve URL length and avoid quota waste
  const maxSamples = 40;
  let sampled = validPoints;
  if (validPoints.length > maxSamples) {
    sampled = [];
    for (let i = 0; i < maxSamples; i++) {
      const idx = Math.min(
        validPoints.length - 1,
        Math.round((i / (maxSamples - 1)) * (validPoints.length - 1))
      );
      sampled.push(validPoints[idx]);
    }
  }

  const lats = sampled.map((p) => p.lat.toFixed(4)).join(',');
  const lngs = sampled.map((p) => p.lng.toFixed(4)).join(',');
  const url = `https://api.open-meteo.com/v1/elevation?latitude=${lats}&longitude=${lngs}`;

  const resp = await fetch(url, { signal: AbortSignal.timeout(5000) });
  if (!resp.ok) {
    throw new Error(`Open-Meteo elevation request failed (${resp.status})`);
  }

  const json = (await resp.json()) as { elevation?: number[] };
  const elevations = Array.isArray(json.elevation) ? json.elevation.map((e) => Math.round(e)) : [];

  if (elevations.length === 0) {
    throw new Error('Elevation service returned empty profile');
  }

  let gain = 0;
  let loss = 0;
  for (let i = 1; i < elevations.length; i++) {
    const diff = elevations[i] - elevations[i - 1];
    // Ignore tiny <3m DEM jitter noise
    if (diff > 3) gain += diff;
    else if (diff < -3) loss += Math.abs(diff);
  }

  return {
    provider: 'Open-Meteo Elevation (SRTM/Copernicus DEM)',
    data_category: 'live_provider_data',
    timestamp: new Date().toISOString(),
    sampled_points_count: elevations.length,
    elevations_m: elevations,
    elevation_gain_m: Math.round(gain),
    elevation_loss_m: Math.round(loss),
    min_elevation_m: Math.min(...elevations),
    max_elevation_m: Math.max(...elevations),
  };
}

export async function geocodeWithNominatimFallback(query: string): Promise<FallbackGeocodeResult[]> {
  const cleaned = query.trim();
  if (cleaned.length < 2) return [];

  const cacheKey = cleaned.toLowerCase();
  const cached = geocodeCache.get(cacheKey);
  if (cached && cached.expires > Date.now()) {
    return cached.data;
  }

  const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&q=${encodeURIComponent(cleaned)}`;
  const resp = await fetch(url, {
    headers: { 'User-Agent': 'ZepGO-EV-Assistant/1.0' },
    signal: AbortSignal.timeout(5000),
  });
  if (!resp.ok) {
    throw new Error(`Nominatim geocode failed (${resp.status})`);
  }

  const rows = (await resp.json()) as Array<{
    display_name?: string;
    lat?: string;
    lon?: string;
    type?: string;
  }>;

  const mapped: FallbackGeocodeResult[] = rows
    .map((r) => ({
      provider: 'OpenStreetMap Nominatim (Fallback)',
      data_category: 'live_provider_data' as const,
      display_name: r.display_name || cleaned,
      lat: Number(r.lat),
      lng: Number(r.lon),
      place_type: r.type || 'place',
    }))
    .filter((r) => isValidLatLng(r.lat, r.lng));

  geocodeCache.set(cacheKey, {
    expires: Date.now() + 10 * 60 * 1000,
    data: mapped,
  });

  return mapped;
}

export async function reverseGeocodeWithNominatimFallback(
  lat: number,
  lng: number
): Promise<FallbackGeocodeResult> {
  if (!isValidLatLng(lat, lng)) {
    throw new Error('Invalid coordinates');
  }

  const cacheKey = `${lat.toFixed(4)},${lng.toFixed(4)}`;
  const cached = reverseCache.get(cacheKey);
  if (cached && cached.expires > Date.now()) {
    return cached.data;
  }

  const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat.toFixed(6)}&lon=${lng.toFixed(6)}`;
  const resp = await fetch(url, {
    headers: { 'User-Agent': 'ZepGO-EV-Assistant/1.0' },
    signal: AbortSignal.timeout(5000),
  });
  if (!resp.ok) {
    throw new Error(`Nominatim reverse geocode failed (${resp.status})`);
  }

  const row = (await resp.json()) as { display_name?: string; name?: string; type?: string };
  const result: FallbackGeocodeResult = {
    provider: 'OpenStreetMap Nominatim (Fallback)',
    data_category: 'live_provider_data',
    display_name: row.display_name || row.name || `${lat.toFixed(4)}, ${lng.toFixed(4)}`,
    lat,
    lng,
    place_type: row.type || 'location',
  };

  reverseCache.set(cacheKey, {
    expires: Date.now() + 10 * 60 * 1000,
    data: result,
  });

  return result;
}

export async function fetchOverpassChargersFallback(
  lat: number,
  lng: number,
  radiusMeters = 20000
): Promise<FallbackChargerResult[]> {
  if (!isValidLatLng(lat, lng)) {
    throw new Error('Invalid coordinates');
  }
  const safeRadius = Math.max(1000, Math.min(25000, Math.round(radiusMeters)));
  const overpassQuery = `[out:json][timeout:8];(node["amenity"="charging_station"](around:${safeRadius},${lat},${lng});way["amenity"="charging_station"](around:${safeRadius},${lat},${lng}););out center 25;`;

  const resp = await fetch('https://overpass-api.de/api/interpreter', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      'User-Agent': 'ZepGO-EV-Assistant/1.0',
    },
    body: `data=${encodeURIComponent(overpassQuery)}`,
    signal: AbortSignal.timeout(9000),
  });

  if (!resp.ok) {
    throw new Error(`Overpass EV query failed (${resp.status})`);
  }

  const json = (await resp.json()) as {
    elements?: Array<{
      id: number;
      type: string;
      lat?: number;
      lon?: number;
      center?: { lat: number; lon: number };
      tags?: Record<string, string>;
    }>;
  };

  const results: FallbackChargerResult[] = [];
  for (const el of json.elements ?? []) {
    const elLat = el.lat ?? el.center?.lat;
    const elLng = el.lon ?? el.center?.lon;
    if (!isValidLatLng(elLat, elLng)) continue;

    const tags = el.tags ?? {};
    const connectorTypes: string[] = [];
    if (tags['socket:type2_combo'] || tags['socket:ccs']) connectorTypes.push('CCS2');
    if (tags['socket:type2']) connectorTypes.push('Type 2');
    if (tags['socket:chademo']) connectorTypes.push('CHAdeMO');
    if (tags['socket:gb_t'] || tags['socket:gbt']) connectorTypes.push('GB/T');

    const outputRaw =
      tags['socket:type2_combo:output'] ||
      tags['socket:ccs:output'] ||
      tags['maxpower'] ||
      tags['capacity:kw'] ||
      '';
    const powerMatch = outputRaw.match(/(\d+(?:\.\d+)?)/);
    const maxPowerKw = powerMatch ? Number(powerMatch[1]) : null;
    const capNum = tags['capacity'] ? Number(tags['capacity']) : null;

    const addrParts = [tags['addr:street'], tags['addr:city'], tags['addr:state']].filter(Boolean);

    results.push({
      id: `osm-${el.type}-${el.id}`,
      name: tags['name'] || tags['operator'] || 'EV Charging Station (OSM)',
      operator: tags['operator'] || tags['brand'] || null,
      latitude: elLat as number,
      longitude: elLng as number,
      address: addrParts.length > 0 ? addrParts.join(', ') : tags['addr:full'] || null,
      connector_types: connectorTypes,
      max_power_kw: maxPowerKw && Number.isFinite(maxPowerKw) ? maxPowerKw : null,
      total_ports: capNum && Number.isFinite(capNum) ? capNum : null,
      available_ports: null,
      availability_status: 'Unknown',
      last_updated: null,
      provider: 'OpenStreetMap Overpass API (Fallback)',
    });
  }

  return results;
}

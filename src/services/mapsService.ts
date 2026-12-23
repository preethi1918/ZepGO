import { useCallback, useEffect, useRef, useState } from 'react';
import { useMapsLibrary } from '@vis.gl/react-google-maps';
import type {
  Charger,
  ChargerConnectorInfo,
  GeoLocationPoint,
  LiveRouteOption,
  RouteStep,
} from '../types';
import {
  dispatchGmpQuotaExceeded,
  GMP_ATTRIBUTION_ID,
  isGmpQuotaError,
  isNonRetryableGmpError,
} from '../utils/gmpQuota';
import {
  distanceToRoutePolylineMeters,
  formatDurationMinutes,
  haversineDistanceKm,
  sampleRoutePoints,
  type LatLngPoint,
} from '../utils/geoMath';

// ============================================================================
// 1. Helpers
// ============================================================================

function mapGoogleConnectorType(raw: string | null | undefined): string {
  switch (raw) {
    case 'CCS_COMBO_2':
      return 'CCS2';
    case 'CCS_COMBO_1':
      return 'CCS1';
    case 'TYPE_2':
      return 'Type 2';
    case 'CHADEMO':
      return 'CHAdeMO';
    case 'UNSPECIFIED_GB_T':
      return 'GB/T';
    case 'NACS':
      return 'NACS';
    case 'J1772':
      return 'J1772';
    case 'TESLA':
      return 'Tesla';
    default:
      return 'Other / Unspecified';
  }
}

function latLngToLiteral(
  ll: google.maps.LatLng | google.maps.LatLngAltitude | google.maps.LatLngLiteral | null | undefined
): LatLngPoint | null {
  if (!ll) return null;
  if (typeof (ll as google.maps.LatLng).lat === 'function') {
    const fnLl = ll as google.maps.LatLng;
    return { lat: fnLl.lat(), lng: fnLl.lng() };
  }
  const lit = ll as unknown as { lat?: number; lng?: number };
  if (typeof lit.lat === 'number' && typeof lit.lng === 'number') {
    return { lat: lit.lat, lng: lit.lng };
  }
  return null;
}

export interface LiveWeatherSnapshot {
  provider: string;
  timestamp: string;
  temperature_c: number;
  rainfall_mm_hr: number;
  wind_speed_kmh: number;
  humidity_percent: number;
  visibility_km: number;
  condition_label: string;
  elevation_m: number | null;
}

export async function fetchLiveWeatherForPoint(
  lat: number,
  lng: number
): Promise<LiveWeatherSnapshot | null> {
  try {
    const resp = await fetch(`/api/geo/weather?lat=${lat}&lng=${lng}`);
    if (!resp.ok) return null;
    return (await resp.json()) as LiveWeatherSnapshot;
  } catch {
    return null;
  }
}

export async function fetchElevationForRoutePath(path: LatLngPoint[]): Promise<{
  provider: string;
  elevation_gain_m: number;
  elevation_loss_m: number;
  elevations_m: number[];
} | null> {
  if (path.length < 2) return null;
  try {
    const sampled = sampleRoutePoints(path, 30);
    const apiBase = (import.meta.env.VITE_API_BASE_URL || import.meta.env.VITE_API_URL || '').replace(/\/+$/, '');
    const resp = await fetch(`${apiBase}/api/geo/elevation`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ points: sampled }),
    });
    if (!resp.ok) return null;
    return (await resp.json()) as {
      provider: string;
      elevation_gain_m: number;
      elevation_loss_m: number;
      elevations_m: number[];
    };
  } catch {
    return null;
  }
}

// ============================================================================
// 2. Places Autocomplete Hook (New AutocompleteSuggestion + Session Tokens)
// ============================================================================

export interface PlaceSuggestionItem {
  id: string;
  primaryText: string;
  secondaryText: string;
  fullText: string;
  source: 'google_places' | 'osm_fallback';
  placePrediction?: google.maps.places.PlacePrediction;
  fallbackCoords?: { lat: number; lng: number };
}

export function usePlaceAutocomplete(
  input: string,
  biasCenter?: LatLngPoint | null
) {
  const placesLib = useMapsLibrary('places');
  const [suggestions, setSuggestions] = useState<PlaceSuggestionItem[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const sessionTokenRef = useRef<google.maps.places.AutocompleteSessionToken | null>(null);
  const inFlightRef = useRef(false);
  const lastKeyRef = useRef('');
  const quotaBlockedRef = useRef(false);

  const biasLat = biasCenter?.lat ?? null;
  const biasLng = biasCenter?.lng ?? null;

  useEffect(() => {
    const trimmed = input.trim();
    if (trimmed.length < 2) {
      setSuggestions([]);
      setError(null);
      return;
    }

    const reqKey = `${trimmed.toLowerCase()}|${biasLat?.toFixed(2) ?? ''}|${biasLng?.toFixed(2) ?? ''}`;
    if (reqKey === lastKeyRef.current) return;

    const timer = window.setTimeout(async () => {
      if (inFlightRef.current) return;
      inFlightRef.current = true;
      setIsLoading(true);
      setError(null);

      try {
        if (placesLib && !quotaBlockedRef.current) {
          if (!sessionTokenRef.current) {
            sessionTokenRef.current = new placesLib.AutocompleteSessionToken();
          }
          const req: google.maps.places.AutocompleteRequest = {
            input: trimmed,
            sessionToken: sessionTokenRef.current,
          };
          if (biasLat !== null && biasLng !== null) {
            req.locationBias = {
              center: { lat: biasLat, lng: biasLng },
              radius: 50000,
            };
          }

          const { suggestions: raw } =
            await placesLib.AutocompleteSuggestion.fetchAutocompleteSuggestions(req);

          const mapped: PlaceSuggestionItem[] = raw
            .filter((s) => s.placePrediction)
            .map((s) => {
              const pred = s.placePrediction!;
              return {
                id: pred.placeId,
                primaryText: pred.mainText?.text || pred.text.text,
                secondaryText: pred.secondaryText?.text || '',
                fullText: pred.text.text,
                source: 'google_places',
                placePrediction: pred,
              };
            });

          lastKeyRef.current = reqKey;
          setSuggestions(mapped);
          setIsLoading(false);
          inFlightRef.current = false;
          return;
        }
      } catch (err) {
        if (isGmpQuotaError(err)) {
          quotaBlockedRef.current = true;
          dispatchGmpQuotaExceeded('Google Places Autocomplete quota exceeded');
        }
        if (isNonRetryableGmpError(err)) {
          // Latch key so we don't spin on non-retryable Google error
          lastKeyRef.current = reqKey;
        }
      }

      // Fallback to OSM Nominatim server proxy
      try {
        const resp = await fetch(`/api/geo/geocode?q=${encodeURIComponent(trimmed)}`);
        if (resp.ok) {
          const json = (await resp.json()) as {
            results: Array<{ display_name: string; lat: number; lng: number }>;
          };
          const mapped: PlaceSuggestionItem[] = (json.results || []).map((r, i) => ({
            id: `osm-${i}-${r.lat.toFixed(4)}`,
            primaryText: r.display_name.split(',')[0] || r.display_name,
            secondaryText: r.display_name.split(',').slice(1).join(',').trim(),
            fullText: r.display_name,
            source: 'osm_fallback',
            fallbackCoords: { lat: r.lat, lng: r.lng },
          }));
          lastKeyRef.current = reqKey;
          setSuggestions(mapped);
        } else {
          setError('Unable to fetch place suggestions.');
          lastKeyRef.current = reqKey;
        }
      } catch {
        setError('Place search is temporarily unavailable.');
        lastKeyRef.current = reqKey;
      } finally {
        setIsLoading(false);
        inFlightRef.current = false;
      }
    }, 320);

    return () => window.clearTimeout(timer);
  }, [input, biasLat, biasLng, placesLib]);

  const resolveSuggestion = useCallback(
    async (item: PlaceSuggestionItem): Promise<GeoLocationPoint | null> => {
      if (item.source === 'osm_fallback' && item.fallbackCoords) {
        return {
          lat: item.fallbackCoords.lat,
          lng: item.fallbackCoords.lng,
          label: item.primaryText,
          address: item.fullText,
          source: 'osm_fallback',
        };
      }

      if (item.placePrediction) {
        try {
          const place = item.placePrediction.toPlace();
          await place.fetchFields({
            fields: ['displayName', 'formattedAddress', 'location', 'id'],
          });
          sessionTokenRef.current = null; // Reset session after selection
          const loc = latLngToLiteral(place.location);
          if (loc) {
            return {
              lat: loc.lat,
              lng: loc.lng,
              label: place.displayName || item.primaryText,
              address: place.formattedAddress || item.fullText,
              placeId: place.id,
              source: 'google_places',
            };
          }
        } catch (err) {
          if (isGmpQuotaError(err)) {
            dispatchGmpQuotaExceeded('Google Place Details quota exceeded');
          }
          sessionTokenRef.current = null;
        }
      }

      return null;
    },
    []
  );

  const resetSession = useCallback(() => {
    sessionTokenRef.current = null;
    setSuggestions([]);
  }, []);

  return { suggestions, isLoading, error, resolveSuggestion, resetSession };
}

// ============================================================================
// 3. Geocoding & Reverse Geocoding Hook
// ============================================================================

export function useGeocodingService() {
  const geocodingLib = useMapsLibrary('geocoding');

  const geocodeAddress = useCallback(
    async (address: string): Promise<GeoLocationPoint | null> => {
      const cleaned = address.trim();
      if (!cleaned) return null;

      // Support raw "lat, lng" user input
      const coordMatch = cleaned.match(/^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/);
      if (coordMatch) {
        const lat = Number(coordMatch[1]);
        const lng = Number(coordMatch[2]);
        if (lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) {
          return {
            lat,
            lng,
            label: `${lat.toFixed(4)}, ${lng.toFixed(4)}`,
            source: 'manual_coords',
          };
        }
      }

      if (geocodingLib) {
        try {
          const geocoder = new geocodingLib.Geocoder();
          const resp = await geocoder.geocode({ address: cleaned });
          const first = resp.results?.[0];
          if (first?.geometry?.location) {
            return {
              lat: first.geometry.location.lat(),
              lng: first.geometry.location.lng(),
              label: first.formatted_address?.split(',')[0] || cleaned,
              address: first.formatted_address,
              placeId: first.place_id,
              source: 'google_geocoder',
            };
          }
        } catch (err) {
          if (isGmpQuotaError(err)) {
            dispatchGmpQuotaExceeded('Google Geocoding quota exceeded');
          }
        }
      }

      // Fallback to Nominatim server proxy
      try {
        const resp = await fetch(`/api/geo/geocode?q=${encodeURIComponent(cleaned)}`);
        if (!resp.ok) return null;
        const json = (await resp.json()) as {
          results?: Array<{ display_name: string; lat: number; lng: number }>;
        };
        const first = json.results?.[0];
        if (!first) return null;
        return {
          lat: first.lat,
          lng: first.lng,
          label: first.display_name.split(',')[0] || cleaned,
          address: first.display_name,
          source: 'osm_fallback',
        };
      } catch {
        return null;
      }
    },
    [geocodingLib]
  );

  const reverseGeocode = useCallback(
    async (lat: number, lng: number): Promise<GeoLocationPoint> => {
      if (geocodingLib) {
        try {
          const geocoder = new geocodingLib.Geocoder();
          // Note: Do NOT pass componentRestrictions with location reverse geocoding
          const resp = await geocoder.geocode({ location: { lat, lng } });
          const first = resp.results?.[0];
          if (first) {
            return {
              lat,
              lng,
              label: first.formatted_address?.split(',').slice(0, 2).join(', ') || first.formatted_address,
              address: first.formatted_address,
              placeId: first.place_id,
              source: 'google_geocoder',
            };
          }
        } catch (err) {
          if (isGmpQuotaError(err)) {
            dispatchGmpQuotaExceeded('Google Reverse Geocoding quota exceeded');
          }
        }
      }

      try {
        const resp = await fetch(`/api/geo/reverse-geocode?lat=${lat}&lng=${lng}`);
        if (resp.ok) {
          const json = (await resp.json()) as { display_name?: string };
          return {
            lat,
            lng,
            label: json.display_name?.split(',').slice(0, 2).join(', ') || `${lat.toFixed(4)}, ${lng.toFixed(4)}`,
            address: json.display_name,
            source: 'osm_fallback',
          };
        }
      } catch {
        // Fallback label with raw verified coordinates
      }

      return {
        lat,
        lng,
        label: `${lat.toFixed(4)}, ${lng.toFixed(4)}`,
        source: 'gps',
      };
    },
    [geocodingLib]
  );

  return { geocodeAddress, reverseGeocode };
}

// ============================================================================
// 4. Real Route Calculation Hook (Google Routes API Route.computeRoutes)
// ============================================================================

export function useRouteCalculationService() {
  const routesLib = useMapsLibrary('routes');

  const computeRealRoutes = useCallback(
    async (params: {
      origin: LatLngPoint | string;
      destination: LatLngPoint | string;
      intermediates?: Array<LatLngPoint | string>;
      avoidTolls?: boolean;
      batteryCapacityKwh: number;
      currentSocPercent: number;
      vehicleEfficiencyKmKwh: number;
      temperatureC?: number;
      trafficFactor?: number;
    }): Promise<{
      routes: LiveRouteOption[];
      provider: string;
      error?: string;
    }> => {
      if (!routesLib) {
        return {
          routes: [],
          provider: 'Google Maps Routes API',
          error: 'Google Maps Routes library is still loading or API key is unavailable.',
        };
      }

      const formatEndpoint = (
        val: LatLngPoint | string
      ): string | google.maps.LatLngLiteral =>
        typeof val === 'string' ? val : { lat: val.lat, lng: val.lng };

      try {
        const req: google.maps.routes.ComputeRoutesRequest = {
          origin: formatEndpoint(params.origin),
          destination: formatEndpoint(params.destination),
          travelMode: 'DRIVING',
          routingPreference: 'TRAFFIC_AWARE',
          computeAlternativeRoutes: !(params.intermediates && params.intermediates.length > 0),
          polylineQuality: 'HIGH_QUALITY',
          routeModifiers: params.avoidTolls ? { avoidTolls: true } : undefined,
          intermediates:
            params.intermediates && params.intermediates.length > 0
              ? params.intermediates.map(
                  (wp): google.maps.routes.Waypoint =>
                    typeof wp === 'string'
                      ? { location: wp }
                      : { location: { lat: wp.lat, lng: wp.lng } }
                )
              : undefined,
          fields: [
            'path',
            'distanceMeters',
            'durationMillis',
            'staticDurationMillis',
            'viewport',
            'warnings',
            'localizedValues',
            'description',
            'legs',
          ],
          internalUsageAttributionIds: [GMP_ATTRIBUTION_ID],
        };

        const { routes: rawRoutes } = await routesLib.Route.computeRoutes(req);
        if (!rawRoutes || rawRoutes.length === 0) {
          return {
            routes: [],
            provider: 'Google Maps Routes API',
            error: 'No drivable road routes were found between those locations.',
          };
        }

        const mapped: LiveRouteOption[] = await Promise.all(
          rawRoutes.map(async (r, index): Promise<LiveRouteOption> => {
            const distanceKm = Math.round(((r.distanceMeters ?? 0) / 1000) * 10) / 10;
            const durationMs = r.durationMillis ?? r.staticDurationMillis ?? 0;
            const durationMinutes = Math.max(1, Math.round(durationMs / 60000));
            const staticMinutes = r.staticDurationMillis
              ? Math.max(1, Math.round(r.staticDurationMillis / 60000))
              : undefined;

            const path: LatLngPoint[] = (r.path || [])
              .map((pt) => latLngToLiteral(pt))
              .filter((pt): pt is LatLngPoint => Boolean(pt));

            const steps: RouteStep[] = [];
            for (const leg of r.legs || []) {
              for (const st of leg.steps || []) {
                const startPt = latLngToLiteral(st.startLocation);
                const endPt = latLngToLiteral(st.endLocation);
                if (!startPt || !endPt) continue;
                steps.push({
                  instruction: st.instructions || 'Continue on route',
                  maneuver: st.maneuver || undefined,
                  distanceMeters: st.distanceMeters || 0,
                  durationMillis: st.staticDurationMillis || 0,
                  startLocation: startPt,
                  endLocation: endPt,
                });
              }
            }

            // Real elevation gain/loss via Open-Meteo DEM (zero Google Elevation quota use)
            const elev = path.length >= 2 ? await fetchElevationForRoutePath(path) : null;
            const gainM = elev?.elevation_gain_m ?? 0;
            const lossM = elev?.elevation_loss_m ?? 0;

            // ZepGO AI Energy Prediction using real road distance + real elevation (no double counting)
            let predictedEnergyKwh: number | undefined;
            let predictedArrivalSoc: number | undefined;
            try {
              const avgSpeed = Math.min(95, Math.max(35, (distanceKm / Math.max(durationMinutes, 1)) * 60));
              const apiBase = (import.meta.env.VITE_API_BASE_URL || import.meta.env.VITE_API_URL || '').replace(/\/+$/, '');
              const energyResp = await fetch(`${apiBase}/api/energy/predict`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  distance_km: Math.max(1, distanceKm),
                  current_soc_percent: params.currentSocPercent,
                  battery_capacity_kwh: params.batteryCapacityKwh,
                  vehicle_efficiency_km_kwh: params.vehicleEfficiencyKmKwh,
                  avg_speed_kmh: Math.round(avgSpeed),
                  traffic_factor: params.trafficFactor ?? 1.0,
                  weather_factor: 1.0,
                  elevation_gain_m: gainM,
                  elevation_loss_m: lossM,
                  temperature_c: params.temperatureC ?? 29,
                  ac_enabled: true,
                  include_regen: true,
                  safety_reserve_percent: 18,
                }),
              });
              if (energyResp.ok) {
                const energyJson = (await energyResp.json()) as {
                  predicted_energy_consumption_kwh: number;
                  expected_arrival_soc_percent: number;
                };
                predictedEnergyKwh = energyJson.predicted_energy_consumption_kwh;
                predictedArrivalSoc = energyJson.expected_arrival_soc_percent;
              }
            } catch {
              // Optional AI ranking fallback
            }

            return {
              id: `groute-${index}-${Math.round(distanceKm * 10)}`,
              name: r.description ? `via ${r.description}` : `Route Option ${index + 1}`,
              category: 'FASTEST' as LiveRouteOption['category'],
              provider: 'Google Maps Routes API',
              dataCategory: 'live_provider_data' as const,
              distanceKm,
              durationMinutes,
              durationText: r.localizedValues?.duration || formatDurationMinutes(durationMinutes),
              staticDurationMinutes: staticMinutes,
              hasTrafficData: typeof r.durationMillis === 'number',
              path,
              steps,
              warnings: r.warnings || [],
              elevationGainM: elev ? gainM : undefined,
              elevationLossM: elev ? lossM : undefined,
              elevationProvider: elev?.provider,
              predictedEnergyKwh,
              predictedArrivalSoc,
            };
          })
        );

        // Assign honest ZepGO AI rankings on top of the actual Google routes
        if (mapped.length > 0) {
          const fastest = [...mapped].sort((a, b) => a.durationMinutes - b.durationMinutes)[0];
          const eco = [...mapped].sort(
            (a, b) =>
              (a.predictedEnergyKwh ?? a.distanceKm) - (b.predictedEnergyKwh ?? b.distanceKm)
          )[0];
          const safest = [...mapped].sort((a, b) => {
            const scoreA = (a.predictedArrivalSoc ?? 0) - a.warnings.length * 5 - (a.elevationGainM ?? 0) / 200;
            const scoreB = (b.predictedArrivalSoc ?? 0) - b.warnings.length * 5 - (b.elevationGainM ?? 0) / 200;
            return scoreB - scoreA;
          })[0];

          for (const item of mapped) {
            if (item.id === eco.id && eco.id !== fastest.id) {
              item.category = 'ENERGY_EFFICIENT';
              item.aiRankingReason = `ZepGO AI: Lowest projected energy (${item.predictedEnergyKwh ?? '--'} kWh) with +${item.elevationGainM ?? 0}m climb.`;
            } else if (item.id === safest.id && safest.id !== fastest.id && safest.id !== eco.id) {
              item.category = 'SAFEST';
              item.aiRankingReason = `ZepGO AI: Highest projected arrival reserve (${item.predictedArrivalSoc ?? '--'}% SOC) and lowest terrain/warning stress.`;
            } else {
              item.category = 'FASTEST';
              item.aiRankingReason = `Google Routes: Fastest traffic-aware ETA (${item.durationText}).`;
            }
          }
        }

        return { routes: mapped, provider: 'Google Maps Routes API' };
      } catch (err) {
        if (isGmpQuotaError(err)) {
          dispatchGmpQuotaExceeded('Google Routes API quota exceeded');
        }
        return {
          routes: [],
          provider: 'Google Maps Routes API',
          error: err instanceof Error ? err.message : 'Unable to compute real road route.',
        };
      }
    },
    [routesLib]
  );

  return { computeRealRoutes, isReady: Boolean(routesLib) };
}

// ============================================================================
// 5. Real EV Charging Station Discovery Hook (Google Places New + OSM Fallback)
// ============================================================================

export function useEvChargerDiscovery() {
  const placesLib = useMapsLibrary('places');

  const discoverChargers = useCallback(
    async (params: {
      center: LatLngPoint;
      radiusMeters?: number;
      routePath?: LatLngPoint[];
      searchQuery?: string;
    }): Promise<{
      chargers: Charger[];
      provider: string;
      error?: string;
    }> => {
      const safeRadius = Math.max(1000, Math.min(50000, Math.round(params.radiusMeters ?? 25000)));
      const nowIso = new Date().toISOString();

      const mapGooglePlaceToCharger = (place: google.maps.places.Place): Charger | null => {
        const loc = latLngToLiteral(place.location);
        if (!loc) return null;

        const evOpts = place.evChargeOptions;
        const aggs = evOpts?.connectorAggregations ?? [];
        const connectors: ChargerConnectorInfo[] = aggs.map((agg) => ({
          type: mapGoogleConnectorType(agg.type),
          maxPowerKw: typeof agg.maxChargeRateKw === 'number' ? Math.round(agg.maxChargeRateKw) : null,
          count: typeof agg.count === 'number' ? agg.count : null,
          availableCount:
            typeof agg.availableCount === 'number' ? agg.availableCount : null,
          outOfServiceCount:
            typeof agg.outOfServiceCount === 'number' ? agg.outOfServiceCount : null,
          availabilityUpdatedAt: agg.availabilityLastUpdateTime
            ? new Date(agg.availabilityLastUpdateTime).toISOString()
            : null,
        }));

        const maxKw = connectors.reduce<number | null>(
          (best, c) => (c.maxPowerKw !== null && (best === null || c.maxPowerKw > best) ? c.maxPowerKw : best),
          null
        );

        const totalPorts =
          typeof evOpts?.connectorCount === 'number' && evOpts.connectorCount > 0
            ? evOpts.connectorCount
            : connectors.reduce((sum, c) => sum + (c.count ?? 0), 0) || null;

        const verifiedAvailValues = connectors
          .map((c) => c.availableCount)
          .filter((v): v is number => typeof v === 'number');

        const isVerifiedAvail = verifiedAvailValues.length > 0;
        const freePorts = isVerifiedAvail
          ? verifiedAvailValues.reduce((s, v) => s + v, 0)
          : null;

        const latestUpdate =
          connectors
            .map((c) => c.availabilityUpdatedAt)
            .filter((d): d is string => Boolean(d))
            .sort()
            .pop() || nowIso;

        const status = place.businessStatus;
        let availability: Charger['availability'] = 'Unknown';
        if (status === 'CLOSED_TEMPORARILY' || status === 'CLOSED_PERMANENTLY') {
          availability = 'Offline';
        } else if (isVerifiedAvail && freePorts !== null) {
          availability = freePorts > 0 ? 'Available' : 'Busy';
        }

        const distFromCenter = Math.round(haversineDistanceKm(params.center, loc) * 10) / 10;
        const detourKm =
          params.routePath && params.routePath.length >= 2
            ? Math.round((distanceToRoutePolylineMeters(loc, params.routePath).distanceMeters / 1000) * 10) / 10
            : null;

        const primaryConnector =
          connectors.length > 0
            ? connectors.map((c) => c.type).filter((v, i, arr) => arr.indexOf(v) === i).join(', ')
            : 'Unknown';

        return {
          id: place.id,
          placeId: place.id,
          name: place.displayName || 'EV Charging Station',
          operator: null,
          latitude: loc.lat,
          longitude: loc.lng,
          distanceKm: distFromCenter,
          detourKm,
          ports: totalPorts,
          freePorts,
          availability,
          isAvailabilityVerified: isVerifiedAvail,
          queueLevel: 'Unknown',
          faultRisk: status === 'CLOSED_TEMPORARILY' || status === 'CLOSED_PERMANENTLY' ? 'High' : 'Unknown',
          maintenance: status === 'CLOSED_TEMPORARILY',
          pricePerKwh: null,
          connector: primaryConnector,
          connectors,
          chargingSpeed: maxKw,
          reliabilityScore: null,
          locationName: place.shortFormattedAddress || place.formattedAddress || 'Verified Location',
          address: place.formattedAddress || undefined,
          provider: 'Google Maps Places API',
          dataCategory: 'live_provider_data',
          lastUpdated: latestUpdate,
          googleMapsUri: place.googleMapsURI || null,
          businessStatus: status || null,
        };
      };

      if (placesLib) {
        try {
          const fields = [
            'id',
            'displayName',
            'formattedAddress',
            'shortFormattedAddress',
            'location',
            'evChargeOptions',
            'businessStatus',
            'googleMapsURI',
          ];

          let placesList: google.maps.places.Place[] = [];
          if (params.searchQuery && params.searchQuery.trim().length >= 2) {
            const res = await placesLib.Place.searchByText({
              textQuery: `${params.searchQuery.trim()} EV charging station`,
              includedType: 'electric_vehicle_charging_station',
              locationBias: {
                center: params.center,
                radius: safeRadius,
              },
              maxResultCount: 20,
              fields,
            });
            placesList = res.places || [];
          } else {
            const res = await placesLib.Place.searchNearby({
              locationRestriction: {
                center: params.center,
                radius: safeRadius,
              },
              includedPrimaryTypes: ['electric_vehicle_charging_station'],
              maxResultCount: 20,
              fields,
            });
            placesList = res.places || [];
          }

          const mapped = placesList
            .map(mapGooglePlaceToCharger)
            .filter((c): c is Charger => Boolean(c))
            .sort((a, b) => a.distanceKm - b.distanceKm);

          return {
            chargers: mapped,
            provider: 'Google Maps Places API',
          };
        } catch (err) {
          if (isGmpQuotaError(err)) {
            dispatchGmpQuotaExceeded('Google Places EV Charger discovery quota exceeded');
          }
        }
      }

      // Fallback to OSM Overpass server endpoint
      try {
        const resp = await fetch(
          `/api/geo/overpass-chargers?lat=${params.center.lat}&lng=${params.center.lng}&radius=${Math.min(25000, safeRadius)}`
        );
        if (resp.ok) {
          const json = (await resp.json()) as {
            provider: string;
            timestamp: string;
            stations: Array<{
              id: string;
              name: string;
              operator: string | null;
              latitude: number;
              longitude: number;
              address: string | null;
              connector_types: string[];
              max_power_kw: number | null;
              total_ports: number | null;
              provider: string;
            }>;
          };

          const mapped: Charger[] = (json.stations || [])
            .map((s) => {
              const dist = Math.round(
                haversineDistanceKm(params.center, { lat: s.latitude, lng: s.longitude }) * 10
              ) / 10;
              const detourKm =
                params.routePath && params.routePath.length >= 2
                  ? Math.round(
                      (distanceToRoutePolylineMeters(
                        { lat: s.latitude, lng: s.longitude },
                        params.routePath
                      ).distanceMeters /
                        1000) *
                        10
                    ) / 10
                  : null;
              return {
                id: s.id,
                name: s.name,
                operator: s.operator,
                latitude: s.latitude,
                longitude: s.longitude,
                distanceKm: dist,
                detourKm,
                ports: s.total_ports,
                freePorts: null,
                availability: 'Unknown' as const,
                isAvailabilityVerified: false,
                queueLevel: 'Unknown' as const,
                faultRisk: 'Unknown' as const,
                maintenance: false,
                pricePerKwh: null,
                connector: s.connector_types.length > 0 ? s.connector_types.join(', ') : 'Unknown',
                connectors: s.connector_types.map((t) => ({
                  type: t,
                  maxPowerKw: s.max_power_kw,
                  count: s.total_ports,
                  availableCount: null,
                  outOfServiceCount: null,
                  availabilityUpdatedAt: null,
                })),
                chargingSpeed: s.max_power_kw,
                reliabilityScore: null,
                locationName: s.address || `${s.latitude.toFixed(4)}, ${s.longitude.toFixed(4)}`,
                address: s.address || undefined,
                provider: s.provider,
                dataCategory: 'live_provider_data' as const,
                lastUpdated: json.timestamp,
              };
            })
            .sort((a, b) => a.distanceKm - b.distanceKm);

          return {
            chargers: mapped,
            provider: json.provider,
          };
        }
      } catch {
        // Fallback error handled below
      }

      return {
        chargers: [],
        provider: 'Unavailable',
        error: 'Could not discover live charging stations for this area.',
      };
    },
    [placesLib]
  );

  return { discoverChargers, isReady: Boolean(placesLib) };
}

// ============================================================================
// 6. Real Nearby Emergency / Rest Stop Places Discovery
// ============================================================================

export interface LiveNearbyFacility {
  id: string;
  name: string;
  category: string;
  lat: number;
  lng: number;
  distanceKm: number;
  address: string;
  phoneNumber: string | null;
  openNow: boolean | null;
  rating: number | null;
  googleMapsUri: string | null;
  provider: string;
}

export function useNearbyPlacesDiscovery() {
  const placesLib = useMapsLibrary('places');

  const searchNearbyCategory = useCallback(
    async (
      center: LatLngPoint,
      types: string[],
      categoryLabel: string,
      radiusMeters = 15000,
      maxResults = 5
    ): Promise<LiveNearbyFacility[]> => {
      if (!placesLib) return [];
      try {
        const { places } = await placesLib.Place.searchNearby({
          locationRestriction: {
            center,
            radius: Math.max(500, Math.min(50000, radiusMeters)),
          },
          includedPrimaryTypes: types,
          maxResultCount: maxResults,
          fields: [
            'id',
            'displayName',
            'formattedAddress',
            'shortFormattedAddress',
            'location',
            'nationalPhoneNumber',
            'rating',
            'businessStatus',
            'googleMapsURI',
          ],
        });

        const results: LiveNearbyFacility[] = [];
        for (const p of places || []) {
          const loc = latLngToLiteral(p.location);
          if (!loc) continue;
          results.push({
            id: p.id,
            name: p.displayName || categoryLabel,
            category: categoryLabel,
            lat: loc.lat,
            lng: loc.lng,
            distanceKm: Math.round(haversineDistanceKm(center, loc) * 10) / 10,
            address: p.shortFormattedAddress || p.formattedAddress || `${loc.lat.toFixed(4)}, ${loc.lng.toFixed(4)}`,
            phoneNumber: p.nationalPhoneNumber || null,
            openNow: p.businessStatus === 'OPERATIONAL' ? true : p.businessStatus ? false : null,
            rating: typeof p.rating === 'number' ? p.rating : null,
            googleMapsUri: p.googleMapsURI || null,
            provider: 'Google Maps Places API',
          });
        }
        return results.sort((a, b) => a.distanceKm - b.distanceKm);
      } catch (err) {
        if (isGmpQuotaError(err)) {
          dispatchGmpQuotaExceeded('Google Places nearby facility lookup quota exceeded');
        }
        return [];
      }
    },
    [placesLib]
  );

  return { searchNearbyCategory, isReady: Boolean(placesLib) };
}

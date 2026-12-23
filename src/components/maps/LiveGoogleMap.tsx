import React, { useEffect, useRef, useState } from 'react';
import {
  Map as GoogleMap,
  AdvancedMarker,
  Pin,
  InfoWindow,
  useMap,
  useApiLoadingStatus,
  APILoadingStatus,
} from '@vis.gl/react-google-maps';
import { Crosshair, AlertTriangle, ExternalLink, MapPin } from 'lucide-react';
import type { Charger, LiveRouteOption } from '../../types';
import { GMP_ATTRIBUTION_ID, GMP_MAP_ID } from '../../utils/gmpQuota';
import type { LiveNearbyFacility } from '../../services/mapsService';

export interface MapMarkerPoint {
  lat: number;
  lng: number;
  label?: string;
}

interface LiveGoogleMapProps {
  center?: MapMarkerPoint | null;
  zoom?: number;
  gpsPosition?: (MapMarkerPoint & { accuracyMeters?: number }) | null;
  origin?: MapMarkerPoint | null;
  destination?: MapMarkerPoint | null;
  waypoints?: MapMarkerPoint[];
  routes?: LiveRouteOption[];
  activeRouteId?: string;
  routePath?: MapMarkerPoint[];
  chargers?: Charger[];
  primaryChargerId?: string;
  backupChargerId?: string;
  nearbyFacilities?: LiveNearbyFacility[];
  onSelectCharger?: (charger: Charger) => void;
  onMapClick?: (coords: { lat: number; lng: number }) => void;
  pickModeLabel?: string | null;
  heightClassName?: string;
  showRecenterButton?: boolean;
}

const DEFAULT_FALLBACK_VIEW_CENTER = { lat: 20.5937, lng: 78.9629 };

const RouteOverlayController: React.FC<{
  routes?: LiveRouteOption[];
  activeRouteId?: string;
  fallbackPath?: MapMarkerPoint[];
  origin?: MapMarkerPoint | null;
  destination?: MapMarkerPoint | null;
  gpsPosition?: MapMarkerPoint | null;
  recenterSignal: number;
}> = ({
  routes,
  activeRouteId,
  fallbackPath,
  origin,
  destination,
  gpsPosition,
  recenterSignal,
}) => {
  const map = useMap();
  const polylinesRef = useRef<google.maps.Polyline[]>([]);
  const lastFitKeyRef = useRef<string>('');

  const routeKey = routes?.length
    ? `${routes.map((r) => `${r.id}:${r.path.length}`).join('|')}|active:${activeRouteId || ''}`
    : fallbackPath?.length
      ? `path:${fallbackPath.length}:${fallbackPath[0].lat.toFixed(4)},${fallbackPath[0].lng.toFixed(4)}`
      : `${origin?.lat?.toFixed(3) ?? ''},${origin?.lng?.toFixed(3) ?? ''}-${destination?.lat?.toFixed(3) ?? ''},${destination?.lng?.toFixed(3) ?? ''}`;

  useEffect(() => {
    if (!map || typeof google === 'undefined' || !google.maps?.Polyline) return;

    for (const pl of polylinesRef.current) {
      pl.setMap(null);
    }
    polylinesRef.current = [];

    const bounds = new google.maps.LatLngBounds();
    let hasBounds = false;

    if (routes && routes.length > 0) {
      const ordered = [...routes].sort((a, b) => {
        if (a.id === activeRouteId) return 1;
        if (b.id === activeRouteId) return -1;
        return 0;
      });

      for (const r of ordered) {
        if (!r.path || r.path.length < 2) continue;
        const isActive = !activeRouteId || r.id === activeRouteId;
        const pl = new google.maps.Polyline({
          path: r.path,
          strokeColor: isActive ? '#3B82F6' : '#64748B',
          strokeOpacity: isActive ? 0.95 : 0.55,
          strokeWeight: isActive ? 5 : 4,
          zIndex: isActive ? 20 : 10,
          map,
        });
        polylinesRef.current.push(pl);
        if (isActive) {
          for (const pt of r.path) {
            bounds.extend(pt);
            hasBounds = true;
          }
        }
      }
    } else if (fallbackPath && fallbackPath.length >= 2) {
      const pl = new google.maps.Polyline({
        path: fallbackPath,
        strokeColor: '#3B82F6',
        strokeOpacity: 0.95,
        strokeWeight: 5,
        zIndex: 20,
        map,
      });
      polylinesRef.current.push(pl);
      for (const pt of fallbackPath) {
        bounds.extend(pt);
        hasBounds = true;
      }
    }

    if (origin) {
      bounds.extend({ lat: origin.lat, lng: origin.lng });
      hasBounds = true;
    }
    if (destination) {
      bounds.extend({ lat: destination.lat, lng: destination.lng });
      hasBounds = true;
    }

    if (hasBounds && routeKey && routeKey !== lastFitKeyRef.current) {
      lastFitKeyRef.current = routeKey;
      map.fitBounds(bounds, 48);
    }

    return () => {
      for (const pl of polylinesRef.current) {
        pl.setMap(null);
      }
      polylinesRef.current = [];
    };
  }, [map, routeKey, activeRouteId, routes, fallbackPath, origin, destination]);

  useEffect(() => {
    if (!map || recenterSignal === 0 || !gpsPosition) return;
    map.panTo({ lat: gpsPosition.lat, lng: gpsPosition.lng });
    if ((map.getZoom() ?? 0) < 13) {
      map.setZoom(14);
    }
  }, [map, recenterSignal, gpsPosition]);

  return null;
};

export const LiveGoogleMap: React.FC<LiveGoogleMapProps> = ({
  center,
  zoom,
  gpsPosition,
  origin,
  destination,
  waypoints,
  routes,
  activeRouteId,
  routePath,
  chargers = [],
  primaryChargerId,
  backupChargerId,
  nearbyFacilities = [],
  onSelectCharger,
  onMapClick,
  pickModeLabel,
  heightClassName = 'h-80',
  showRecenterButton = true,
}) => {
  const apiKeyPresent = Boolean(import.meta.env.VITE_GOOGLE_MAPS_API_KEY);
  const loadingStatus = useApiLoadingStatus();
  const [selectedCharger, setSelectedCharger] = useState<Charger | null>(null);
  const [selectedFacility, setSelectedFacility] = useState<LiveNearbyFacility | null>(null);
  const [recenterSignal, setRecenterSignal] = useState(0);

  const initialCenter =
    center ||
    gpsPosition ||
    origin ||
    destination ||
    (chargers[0] ? { lat: chargers[0].latitude, lng: chargers[0].longitude } : null) ||
    DEFAULT_FALLBACK_VIEW_CENTER;

  const initialZoom =
    zoom ??
    (gpsPosition || origin || chargers.length > 0 ? 12 : 5);

  if (!apiKeyPresent) {
    return (
      <div
        className={`w-full ${heightClassName} rounded-2xl border border-[#F59E0B]/40 bg-[#F59E0B]/10 flex flex-col items-center justify-center p-6 text-center space-y-2`}
      >
        <AlertTriangle className="w-7 h-7 text-[#F59E0B]" />
        <p className="text-sm font-bold text-[#F8FAFC]">Google Maps API Key Not Configured</p>
        <p className="text-xs text-[#94A3B8] max-w-md">
          Set VITE_GOOGLE_MAPS_API_KEY to enable interactive map tiles and live navigation overlays.
        </p>
      </div>
    );
  }

  if (
    loadingStatus === APILoadingStatus.FAILED ||
    loadingStatus === APILoadingStatus.AUTH_FAILURE
  ) {
    return (
      <div
        className={`w-full ${heightClassName} rounded-2xl border border-[#EF4444]/40 bg-[#EF4444]/10 flex flex-col items-center justify-center p-6 text-center space-y-2`}
      >
        <AlertTriangle className="w-7 h-7 text-[#EF4444]" />
        <p className="text-sm font-bold text-[#F8FAFC]">Interactive Map Unavailable</p>
        <p className="text-xs text-[#94A3B8] max-w-md">
          Google Maps tiles could not load ({loadingStatus}). Verify quota or authorization settings.
        </p>
      </div>
    );
  }

  return (
    <div className={`relative w-full ${heightClassName} rounded-2xl overflow-hidden border border-[#233653] bg-[#0D1528]`}>
      {pickModeLabel && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 px-3 py-1.5 rounded-full bg-[#080D1B]/95 border border-[#3B82F6]/50 text-[#F8FAFC] text-[11px] font-bold shadow-md flex items-center gap-1.5 pointer-events-none">
          <MapPin className="w-3.5 h-3.5 text-[#22D3EE]" />
          <span>{pickModeLabel}</span>
        </div>
      )}

      {showRecenterButton && gpsPosition && (
        <button
          type="button"
          onClick={() => setRecenterSignal((s) => s + 1)}
          className="absolute bottom-4 right-14 z-20 px-3 py-2 rounded-xl bg-[#111D33]/95 hover:bg-[#172642] border border-[#233653] shadow-lg text-xs font-bold text-[#F8FAFC] flex items-center gap-1.5 cursor-pointer"
          title="Recenter map on current GPS location"
        >
          <Crosshair className="w-3.5 h-3.5 text-[#22D3EE]" />
          <span>Recenter GPS</span>
        </button>
      )}

      <GoogleMap
        mapId={GMP_MAP_ID}
        internalUsageAttributionIds={[GMP_ATTRIBUTION_ID]}
        defaultCenter={{ lat: initialCenter.lat, lng: initialCenter.lng }}
        defaultZoom={initialZoom}
        gestureHandling="greedy"
        disableDefaultUI={false}
        onClick={(ev) => {
          if (onMapClick && ev.detail?.latLng) {
            onMapClick({
              lat: ev.detail.latLng.lat,
              lng: ev.detail.latLng.lng,
            });
          } else {
            setSelectedCharger(null);
            setSelectedFacility(null);
          }
        }}
        className="w-full h-full"
      >
        <RouteOverlayController
          routes={routes}
          activeRouteId={activeRouteId}
          fallbackPath={routePath}
          origin={origin}
          destination={destination}
          gpsPosition={gpsPosition}
          recenterSignal={recenterSignal}
        />

        {gpsPosition && (
          <AdvancedMarker
            position={{ lat: gpsPosition.lat, lng: gpsPosition.lng }}
            title={`Your GPS Location${gpsPosition.accuracyMeters ? ` (±${gpsPosition.accuracyMeters}m)` : ''}`}
            zIndex={40}
          >
            <div className="relative flex items-center justify-center">
              <span className="animate-ping absolute w-6 h-6 rounded-full bg-[#22D3EE] opacity-60" />
              <span className="relative w-4 h-4 rounded-full bg-[#2563EB] border-2 border-white shadow-md" />
            </div>
          </AdvancedMarker>
        )}

        {origin && (
          <AdvancedMarker position={{ lat: origin.lat, lng: origin.lng }} title={origin.label || 'Origin'} zIndex={30}>
            <Pin background="#22C55E" borderColor="#14532D" glyphColor="#FFFFFF" glyph="A" />
          </AdvancedMarker>
        )}

        {waypoints?.map((wp, idx) => (
          <AdvancedMarker
            key={`wp-${idx}-${wp.lat.toFixed(4)}`}
            position={{ lat: wp.lat, lng: wp.lng }}
            title={wp.label || `Stop ${idx + 1}`}
            zIndex={28}
          >
            <Pin background="#3B82F6" borderColor="#1E3A8A" glyphColor="#FFFFFF" glyph="S" />
          </AdvancedMarker>
        ))}

        {destination && (
          <AdvancedMarker
            position={{ lat: destination.lat, lng: destination.lng }}
            title={destination.label || 'Destination'}
            zIndex={30}
          >
            <Pin background="#EF4444" borderColor="#7F1D1D" glyphColor="#FFFFFF" glyph="B" />
          </AdvancedMarker>
        )}

        {chargers.map((ch) => {
          const isPrimary = primaryChargerId === ch.id;
          const isBackup = backupChargerId === ch.id;
          const bg = isPrimary
            ? '#22C55E'
            : isBackup
              ? '#3B82F6'
              : ch.availability === 'Available'
                ? '#16A34A'
                : ch.availability === 'Offline'
                  ? '#EF4444'
                  : '#F59E0B';

          return (
            <AdvancedMarker
              key={ch.id}
              position={{ lat: ch.latitude, lng: ch.longitude }}
              title={ch.name}
              zIndex={isPrimary ? 35 : 22}
              onClick={() => {
                setSelectedFacility(null);
                setSelectedCharger(ch);
                if (onSelectCharger) onSelectCharger(ch);
              }}
            >
              <Pin
                background={bg}
                borderColor="#080D1B"
                glyphColor="#FFFFFF"
                glyph={isPrimary ? 'P' : isBackup ? '2' : '⚡'}
              />
            </AdvancedMarker>
          );
        })}

        {nearbyFacilities.map((fac) => (
          <AdvancedMarker
            key={fac.id}
            position={{ lat: fac.lat, lng: fac.lng }}
            title={fac.name}
            zIndex={25}
            onClick={() => {
              setSelectedCharger(null);
              setSelectedFacility(fac);
            }}
          >
            <Pin background="#EF4444" borderColor="#7F1D1D" glyphColor="#FFFFFF" glyph="+" />
          </AdvancedMarker>
        ))}

        {selectedCharger && (
          <InfoWindow
            position={{ lat: selectedCharger.latitude, lng: selectedCharger.longitude }}
            onCloseClick={() => setSelectedCharger(null)}
          >
            <div className="p-1 max-w-[230px] text-xs space-y-1 text-slate-900">
              <div className="font-bold text-sm leading-tight">{selectedCharger.name}</div>
              {selectedCharger.address && (
                <div className="text-[11px] text-slate-600">{selectedCharger.address}</div>
              )}
              <div className="text-[11px] font-semibold">
                Connectors: {selectedCharger.connector || 'Unknown'}
                {selectedCharger.chargingSpeed ? ` • ${selectedCharger.chargingSpeed} kW` : ' • Power Unknown'}
              </div>
              <div className="text-[11px]">
                Availability:{' '}
                <strong>
                  {selectedCharger.isAvailabilityVerified && selectedCharger.freePorts !== null
                    ? `${selectedCharger.freePorts}/${selectedCharger.ports ?? '?'} Free (${selectedCharger.availability})`
                    : `${selectedCharger.availability} (No live stall count)`}
                </strong>
              </div>
              <div className="text-[10px] text-slate-500">
                {selectedCharger.distanceKm} km away
                {typeof selectedCharger.detourKm === 'number' ? ` • ${selectedCharger.detourKm} km off route` : ''}
                {selectedCharger.provider ? ` • ${selectedCharger.provider}` : ''}
              </div>
              {selectedCharger.googleMapsUri && (
                <a
                  href={selectedCharger.googleMapsUri}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-700 hover:underline pt-0.5"
                >
                  <span>Open in Google Maps</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>
          </InfoWindow>
        )}

        {selectedFacility && (
          <InfoWindow
            position={{ lat: selectedFacility.lat, lng: selectedFacility.lng }}
            onCloseClick={() => setSelectedFacility(null)}
          >
            <div className="p-1 max-w-[220px] text-xs space-y-1 text-slate-900">
              <div className="text-[10px] uppercase font-bold text-rose-700">{selectedFacility.category}</div>
              <div className="font-bold text-sm leading-tight">{selectedFacility.name}</div>
              <div className="text-[11px] text-slate-600">{selectedFacility.address}</div>
              <div className="text-[11px] font-semibold">{selectedFacility.distanceKm} km away</div>
              {selectedFacility.googleMapsUri && (
                <a
                  href={selectedFacility.googleMapsUri}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-700 hover:underline pt-0.5"
                >
                  <span>Directions in Google Maps</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>
          </InfoWindow>
        )}
      </GoogleMap>
    </div>
  );
};

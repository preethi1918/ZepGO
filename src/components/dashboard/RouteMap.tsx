import React from 'react';
import { Navigation, Clock, ShieldCheck } from 'lucide-react';
import { Card } from '../ui/Card';
import { Badge } from '../ui/Badge';
import { DataSourceBadge } from '../ui/DataSourceBadge';
import { LiveGoogleMap, type MapMarkerPoint } from '../maps/LiveGoogleMap';
import type { Charger, DataCategory, LiveRouteOption } from '../../types';

interface RouteMapProps {
  origin?: MapMarkerPoint | null;
  destination?: MapMarkerPoint | null;
  waypoints?: MapMarkerPoint[];
  gpsPosition?: (MapMarkerPoint & { accuracyMeters?: number }) | null;
  routes?: LiveRouteOption[];
  activeRouteId?: string;
  routePath?: MapMarkerPoint[];
  chargers?: Charger[];
  primaryChargerId?: string;
  backupChargerId?: string;
  title?: string;
  distanceKm?: number;
  travelTimeText?: string;
  hasTrafficData?: boolean;
  routeProvider?: string;
  dataCategory?: DataCategory;
  onMapClick?: (coords: { lat: number; lng: number }) => void;
  pickModeLabel?: string | null;
  heightClassName?: string;
}

export const RouteMap: React.FC<RouteMapProps> = ({
  origin,
  destination,
  waypoints,
  gpsPosition,
  routes,
  activeRouteId,
  routePath,
  chargers = [],
  primaryChargerId,
  backupChargerId,
  title,
  distanceKm,
  travelTimeText,
  hasTrafficData = false,
  routeProvider,
  dataCategory = 'live_provider_data',
  onMapClick,
  pickModeLabel,
  heightClassName = 'h-80',
}) => {
  const displayTitle =
    title ||
    (origin?.label && destination?.label
      ? `${origin.label} → ${destination.label}${typeof distanceKm === 'number' ? ` (${distanceKm} km)` : ''}`
      : 'Interactive Navigation Map');

  return (
    <Card variant="solid" className="relative overflow-hidden p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 z-10 relative">
        <div className="flex items-center gap-2.5">
          <div className="p-2 bg-[#172642] rounded-xl border border-[#233653] text-[#22D3EE]">
            <Navigation className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-[#94A3B8]">
              Interactive Google Maps View
            </h3>
            <p className="text-sm font-bold text-[#F8FAFC]">{displayTitle}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <DataSourceBadge
            category={dataCategory}
            provider={routeProvider || 'Google Maps Platform'}
            compact
          />
          {hasTrafficData && (
            <Badge variant="success" icon={<Navigation className="w-3 h-3" />}>
              Traffic-Aware ETA
            </Badge>
          )}
          {travelTimeText && (
            <Badge variant="info" icon={<Clock className="w-3 h-3" />}>
              {travelTimeText}
            </Badge>
          )}
        </div>
      </div>

      <LiveGoogleMap
        gpsPosition={gpsPosition}
        origin={origin}
        destination={destination}
        waypoints={waypoints}
        routes={routes}
        activeRouteId={activeRouteId}
        routePath={routePath}
        chargers={chargers}
        primaryChargerId={primaryChargerId}
        backupChargerId={backupChargerId}
        onMapClick={onMapClick}
        pickModeLabel={pickModeLabel}
        heightClassName={heightClassName}
      />

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#94A3B8] bg-[#0D1528] p-3 rounded-xl border border-[#233653]">
        <div className="flex flex-wrap items-center gap-4">
          <span className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-full bg-[#3B82F6] inline-block" />
            <span className="text-[#F8FAFC] font-medium">Live GPS</span>
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-full bg-[#22C55E] inline-block" />
            <span className="text-[#F8FAFC] font-medium">Origin / Active Route</span>
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-full bg-[#EF4444] inline-block" />
            <span className="text-[#F8FAFC] font-medium">Destination</span>
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-full bg-[#F59E0B] inline-block" />
            <span className="text-[#F8FAFC] font-medium tabular-nums">
              Chargers ({chargers.length})
            </span>
          </span>
        </div>
        <span className="text-[#22D3EE] font-semibold flex items-center gap-1">
          <ShieldCheck className="w-4 h-4 text-[#22D3EE]" />
          <span>{routeProvider ? `Powered by ${routeProvider}` : 'Real Road Geometry'}</span>
        </span>
      </div>
    </Card>
  );
};

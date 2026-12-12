import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Zap,
  Search,
  Filter,
  CheckCircle2,
  Wrench,
  ShieldCheck,
  ChevronRight,
  MapPin,
  Clock,
  Sparkles,
  SlidersHorizontal,
  Crosshair,
  ExternalLink,
  Loader2,
  AlertTriangle,
} from 'lucide-react';
import { AppLayout } from '../layouts/AppLayout';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Badge } from '../components/ui/Badge';
import { PageTitle, PageSubtitle } from '../components/ui/PageTitle';
import { DataSourceBadge } from '../components/ui/DataSourceBadge';
import { LiveGoogleMap } from '../components/maps/LiveGoogleMap';
import { calculateChargerRisk, predictArrivalStatus } from '../utils/chargerEngine';
import { storage } from '../utils/storage';
import { useLocationContext } from '../context/LocationContext';
import { useEvChargerDiscovery, useGeocodingService } from '../services/mapsService';
import type { Charger, TripCalculationResult } from '../types';

export const ChargersPage: React.FC = () => {
  const navigate = useNavigate();
  const { reading, gpsError, requestCurrentPosition, originPoint } = useLocationContext();
  const { discoverChargers, isReady: placesReady } = useEvChargerDiscovery();
  const { geocodeAddress } = useGeocodingService();

  const [chargers, setChargers] = useState<Charger[]>(() => storage.getDiscoveredChargers());
  const [providerName, setProviderName] = useState<string>('');
  const [searchCenter, setSearchCenter] = useState<{ lat: number; lng: number; label: string } | null>(null);
  const [primaryCharger, setPrimaryCharger] = useState<Charger | null>(() => storage.getPrimaryCharger());

  const [locationQuery, setLocationQuery] = useState('');
  const [filterQuery, setFilterQuery] = useState('');
  const [availableOnly, setAvailableOnly] = useState(false);
  const [fastChargingOnly, setFastChargingOnly] = useState(false);
  const [ccs2Only, setCcs2Only] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const getActiveRouteContext = (): {
    path?: Array<{ lat: number; lng: number }>;
    midPt?: { lat: number; lng: number; label: string };
  } => {
    const trip = storage.getActiveTrip<TripCalculationResult>();
    if (!trip) return {};
    const path = trip.route.path || [];
    if (path.length >= 2) {
      const mid = path[Math.floor(path.length / 2)];
      return { path, midPt: { ...mid, label: `${trip.route.origin} → ${trip.route.destination} Midpoint` } };
    }
    if (trip.route.destinationCoords) {
      return { midPt: { ...trip.route.destinationCoords, label: trip.route.destination } };
    }
    return {};
  };

  const runDiscovery = useCallback(
    async (center: { lat: number; lng: number; label: string }, queryText?: string) => {
      setIsLoading(true);
      setError(null);
      const routeCtx = getActiveRouteContext();
      const res = await discoverChargers({
        center: { lat: center.lat, lng: center.lng },
        radiusMeters: 30000,
        routePath: routeCtx.path,
        searchQuery: queryText,
      });

      setSearchCenter(center);
      setChargers(res.chargers);
      setProviderName(res.provider);
      storage.setDiscoveredChargers(res.chargers);
      if (res.error) setError(res.error);
      setIsLoading(false);
    },
    [discoverChargers]
  );

  useEffect(() => {
    if (chargers.length > 0 && providerName) return;
    if (reading) {
      void runDiscovery({ lat: reading.lat, lng: reading.lng, label: 'Current GPS Position' });
    } else if (originPoint) {
      void runDiscovery({ lat: originPoint.lat, lng: originPoint.lng, label: originPoint.label });
    } else {
      const ctx = getActiveRouteContext();
      if (ctx.midPt) {
        void runDiscovery(ctx.midPt);
      }
    }
  }, [placesReady]);

  const handleUseMyGps = async () => {
    setError(null);
    const fix = await requestCurrentPosition();
    if (fix) {
      await runDiscovery({ lat: fix.lat, lng: fix.lng, label: 'Current GPS Position' });
    }
  };

  const handleLocationSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!locationQuery.trim()) return;
    setIsLoading(true);
    setError(null);
    const resolved = await geocodeAddress(locationQuery.trim());
    if (!resolved) {
      setIsLoading(false);
      setError(`Could not find location "${locationQuery}". Try a city name, landmark, or "lat, lng".`);
      return;
    }
    await runDiscovery({ lat: resolved.lat, lng: resolved.lng, label: resolved.label }, locationQuery.trim());
  };

  const handleSelectPrimary = (charger: Charger, e: React.MouseEvent) => {
    e.stopPropagation();
    storage.setPrimaryCharger(charger);
    setPrimaryCharger(charger);
  };

  const filteredChargers = chargers.filter((charger) => {
    if (filterQuery.trim()) {
      const q = filterQuery.toLowerCase();
      const matchName = charger.name.toLowerCase().includes(q);
      const matchLoc = charger.locationName.toLowerCase().includes(q);
      if (!matchName && !matchLoc) return false;
    }

    if (availableOnly && (!charger.isAvailabilityVerified || (charger.freePorts ?? 0) <= 0)) {
      return false;
    }

    if (fastChargingOnly && (charger.chargingSpeed === null || charger.chargingSpeed < 50)) {
      return false;
    }

    if (ccs2Only && !charger.connector.toLowerCase().includes('ccs2')) {
      return false;
    }

    return true;
  });

  return (
    <AppLayout>
      <div className="space-y-6 max-w-6xl mx-auto py-2">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#233653] pb-4">
          <div>
            <div className="flex flex-wrap items-center gap-2 mb-1">
              <Badge variant="success" icon={<Zap className="w-3.5 h-3.5" />}>
                Real EV Station Discovery
              </Badge>
              <DataSourceBadge
                category="live_provider_data"
                provider={providerName || 'Google Places / Overpass'}
                compact
              />
            </div>
            <PageTitle gradient>Live EV Charging Stations</PageTitle>
            <PageSubtitle>
              Discovers real-world EV stations via Google Maps Places API & OpenStreetMap Overpass. Missing provider stall counts are honestly marked Unknown.
            </PageSubtitle>
          </div>

          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => void handleUseMyGps()}
              leftIcon={<Crosshair className="w-4 h-4 text-[#22D3EE]" />}
            >
              Search Near My GPS
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={() => navigate('/backup-charger')}
              leftIcon={<ShieldCheck className="w-4 h-4" />}
            >
              Backup Planner
            </Button>
          </div>
        </div>

        {(gpsError || error) && (
          <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <span>{error || gpsError}</span>
          </div>
        )}

        {/* LOCATION SEARCH + FILTER BAR */}
        <Card variant="solid" className="p-4 space-y-3">
          <form onSubmit={(e) => void handleLocationSearch(e)} className="flex flex-col sm:flex-row items-center gap-2.5">
            <div className="relative flex-1 w-full">
              <Search className="w-4 h-4 text-[#64748B] absolute left-3.5 top-3" />
              <input
                type="text"
                value={locationQuery}
                onChange={(e) => setLocationQuery(e.target.value)}
                placeholder="Search any real city, highway, or address (e.g., Bengaluru, NH-48, Mumbai)..."
                className="w-full bg-[#0D1528] text-xs text-[#F8FAFC] placeholder-[#64748B] font-semibold pl-10 pr-4 py-2.5 rounded-xl border border-[#233653] focus:border-[#3B82F6] outline-none"
              />
            </div>
            <Button type="submit" variant="primary" size="sm" disabled={isLoading}>
              {isLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Discover Real Chargers'}
            </Button>
          </form>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2 border-t border-[#233653]">
            <div className="flex flex-wrap items-center gap-2">
              <span className="flex items-center gap-1 text-xs font-bold text-[#94A3B8] mr-1">
                <SlidersHorizontal className="w-3.5 h-3.5 text-[#22D3EE]" />
                Filters:
              </span>
              <button
                type="button"
                onClick={() => setAvailableOnly(!availableOnly)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                  availableOnly
                    ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                    : 'bg-[#0D1528] text-[#94A3B8] border-[#233653]'
                }`}
              >
                Verified Available Only
              </button>
              <button
                type="button"
                onClick={() => setFastChargingOnly(!fastChargingOnly)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                  fastChargingOnly
                    ? 'bg-[#2563EB]/20 text-[#60A5FA] border-[#3B82F6]'
                    : 'bg-[#0D1528] text-[#94A3B8] border-[#233653]'
                }`}
              >
                DC Fast (≥50 kW)
              </button>
              <button
                type="button"
                onClick={() => setCcs2Only(!ccs2Only)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                  ccs2Only
                    ? 'bg-amber-500/15 text-amber-300 border-amber-500/40'
                    : 'bg-[#0D1528] text-[#94A3B8] border-[#233653]'
                }`}
              >
                CCS2 Connector
              </button>
            </div>

            <input
              type="text"
              value={filterQuery}
              onChange={(e) => setFilterQuery(e.target.value)}
              placeholder="Filter visible results..."
              className="bg-[#0D1528] text-xs text-[#F8FAFC] placeholder-[#64748B] px-3 py-1.5 rounded-xl border border-[#233653] outline-none"
            />
          </div>
        </Card>

        {chargers.length > 0 && (
          <LiveGoogleMap
            gpsPosition={reading ? { lat: reading.lat, lng: reading.lng, accuracyMeters: reading.accuracyMeters } : null}
            origin={searchCenter}
            chargers={filteredChargers}
            primaryChargerId={primaryCharger?.id}
            heightClassName="h-72"
          />
        )}

        {isLoading ? (
          <Card variant="solid" className="p-10 text-center text-xs text-[#94A3B8] flex flex-col items-center gap-2">
            <Loader2 className="w-6 h-6 animate-spin text-[#22D3EE]" />
            <span>Querying real EV charging stations...</span>
          </Card>
        ) : filteredChargers.length === 0 ? (
          <div className="text-center py-12 bg-[#111D33] rounded-2xl border border-[#233653] p-8 space-y-3">
            <Filter className="w-8 h-8 text-[#64748B] mx-auto" />
            <h3 className="text-base font-bold text-[#F8FAFC]">
              {chargers.length === 0 ? 'Search a Location or Grant GPS to Discover Stations' : 'No Stations Match Active Filters'}
            </h3>
            <p className="text-xs text-[#94A3B8] font-medium max-w-md mx-auto">
              {chargers.length === 0
                ? 'Click "Search Near My GPS" or enter any city/highway above to query Google Maps Places EV stations and OpenStreetMap Overpass.'
                : 'Try clearing "Verified Available Only" — many public providers do not share live stall occupancy feeds.'}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredChargers.map((charger) => {
              const risk = calculateChargerRisk(charger);
              const predictedStatus = predictArrivalStatus(charger);
              const isPrimary = primaryCharger?.id === charger.id;

              return (
                <Card
                  key={charger.id}
                  variant="solid"
                  onClick={() => navigate(`/chargers/${encodeURIComponent(charger.id)}`)}
                  className={`space-y-4 cursor-pointer hover:border-[#3B82F6]/60 transition-all duration-200 flex flex-col justify-between ${
                    isPrimary ? 'border-[#3B82F6] bg-[#172642]' : ''
                  }`}
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2 border-b border-[#233653] pb-3">
                      <div>
                        <h3 className="text-sm font-bold text-[#F8FAFC] tracking-tight leading-snug">
                          {charger.name}
                        </h3>
                        <p className="text-[11px] text-[#94A3B8] font-medium flex items-center gap-1 mt-0.5">
                          <MapPin className="w-3 h-3 text-[#22D3EE] shrink-0" />
                          <span>{charger.locationName}</span>
                        </p>
                      </div>

                      <Badge variant="info" className="shrink-0 font-mono font-bold">
                        {charger.detourKm !== null && charger.detourKm !== undefined
                          ? `${charger.detourKm} km detour`
                          : `${charger.distanceKm} km`}
                      </Badge>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <div className="bg-[#0D1528] p-2.5 rounded-xl border border-[#233653]">
                        <span className="text-[10px] text-[#64748B] font-bold block uppercase">Availability</span>
                        <span className="font-bold text-[#F8FAFC] flex items-center gap-1">
                          <Zap className="w-3.5 h-3.5 text-[#22D3EE]" />
                          {charger.isAvailabilityVerified && charger.freePorts !== null
                            ? `${charger.freePorts} / ${charger.ports ?? '?'} Free`
                            : charger.ports
                              ? `${charger.ports} Ports (Status Unknown)`
                              : 'Unknown'}
                        </span>
                      </div>

                      <div className="bg-[#0D1528] p-2.5 rounded-xl border border-[#233653]">
                        <span className="text-[10px] text-[#64748B] font-bold block uppercase">Power & Plugs</span>
                        <span className="font-bold text-[#3B82F6] truncate block font-mono">
                          {charger.chargingSpeed !== null ? `${charger.chargingSpeed} kW` : 'Power Unknown'} • {charger.connector}
                        </span>
                      </div>

                      <div className="bg-[#0D1528] p-2.5 rounded-xl border border-[#233653]">
                        <span className="text-[10px] text-[#64748B] font-bold block uppercase">Operator</span>
                        <span className="font-semibold text-[#F8FAFC] truncate block">
                          {charger.operator || 'Unknown'}
                        </span>
                      </div>

                      <div className="bg-[#0D1528] p-2.5 rounded-xl border border-[#233653]">
                        <span className="text-[10px] text-[#64748B] font-bold block uppercase">Telemetry Risk</span>
                        <span
                          className={`font-bold ${
                            risk === 'Low' ? 'text-emerald-400' : risk === 'Unknown' ? 'text-[#94A3B8]' : 'text-amber-400'
                          }`}
                        >
                          {risk}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-[11px] bg-[#0D1528] p-2.5 rounded-xl border border-[#233653] font-medium">
                      <span className="text-[#94A3B8] flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5 text-[#3B82F6] shrink-0" />
                        <span className="truncate">{predictedStatus}</span>
                      </span>
                      <span className="text-[10px] text-[#64748B] shrink-0 ml-2">
                        {charger.provider}
                      </span>
                    </div>

                    {charger.maintenance && (
                      <div className="bg-red-500/10 border border-red-500/30 p-2 rounded-xl text-[11px] text-red-300 flex items-center gap-1.5 font-bold">
                        <Wrench className="w-3.5 h-3.5 shrink-0" />
                        <span>Reported Temporarily Closed by Provider</span>
                      </div>
                    )}
                  </div>

                  <div className="pt-2 border-t border-[#233653] flex items-center gap-2">
                    <Button
                      variant={isPrimary ? 'primary' : 'secondary'}
                      size="sm"
                      fullWidth
                      onClick={(e) => handleSelectPrimary(charger, e)}
                      leftIcon={isPrimary ? <CheckCircle2 className="w-4 h-4" /> : <Sparkles className="w-4 h-4 text-[#22D3EE]" />}
                    >
                      {isPrimary ? 'Primary Charger' : 'Set as Primary'}
                    </Button>

                    {charger.googleMapsUri && (
                      <a
                        href={charger.googleMapsUri}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className="p-2 rounded-xl border border-[#233653] bg-[#0D1528] text-[#3B82F6] hover:border-[#3B82F6]"
                        title="Open in Google Maps"
                      >
                        <ExternalLink className="w-4 h-4" />
                      </a>
                    )}

                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => navigate(`/chargers/${encodeURIComponent(charger.id)}`)}
                      rightIcon={<ChevronRight className="w-4 h-4" />}
                    >
                      Details
                    </Button>
                  </div>
                </Card>
              );
            })}
          </div>
        )}
      </div>
    </AppLayout>
  );
};

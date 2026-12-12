import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { Coffee, MapPin, Navigation, Star, Crosshair, ExternalLink, Loader2, AlertTriangle } from 'lucide-react';
import { AppLayout } from '../layouts/AppLayout';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Badge } from '../components/ui/Badge';
import { PageTitle, PageSubtitle } from '../components/ui/PageTitle';
import { DataSourceBadge } from '../components/ui/DataSourceBadge';
import { storage } from '../utils/storage';
import { useLocationContext } from '../context/LocationContext';
import { useNearbyPlacesDiscovery, type LiveNearbyFacility } from '../services/mapsService';
import { distanceToRoutePolylineMeters } from '../utils/geoMath';
import type { TripCalculationResult } from '../types';

interface DiscoveredStop extends LiveNearbyFacility {
  detourKm: number | null;
}

export const SmartStopsPage: React.FC = () => {
  const navigate = useNavigate();
  const { reading, originPoint, gpsError, requestCurrentPosition } = useLocationContext();
  const { searchNearbyCategory, isReady } = useNearbyPlacesDiscovery();

  const [stops, setStops] = useState<DiscoveredStop[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [searchOriginLabel, setSearchOriginLabel] = useState<string>('');

  const loadStops = useCallback(
    async (center: { lat: number; lng: number }, label: string, routePath?: Array<{ lat: number; lng: number }>) => {
      setIsLoading(true);
      setSearchOriginLabel(label);
      const found = await searchNearbyCategory(
        center,
        ['cafe', 'rest_stop', 'restaurant'],
        'Rest Stop / Café',
        15000,
        9
      );
      const enriched: DiscoveredStop[] = found.map((item) => ({
        ...item,
        detourKm:
          routePath && routePath.length >= 2
            ? Math.round((distanceToRoutePolylineMeters({ lat: item.lat, lng: item.lng }, routePath).distanceMeters / 1000) * 10) / 10
            : null,
      }));
      setStops(enriched);
      setIsLoading(false);
    },
    [searchNearbyCategory]
  );

  useEffect(() => {
    if (!isReady) return;
    let center: { lat: number; lng: number } | null = null;
    let label = '';
    let routePath: Array<{ lat: number; lng: number }> | undefined;

    const trip = storage.getActiveTrip<TripCalculationResult>();
    if (trip) {
      routePath = trip.route.path;
      if (routePath && routePath.length >= 2) {
        center = routePath[Math.floor(routePath.length / 2)];
        label = `${trip.route.origin} → ${trip.route.destination} Midpoint`;
      } else if (trip.route.destinationCoords) {
        center = trip.route.destinationCoords;
        label = trip.route.destination;
      }
    }

    if (!center && reading) {
      center = { lat: reading.lat, lng: reading.lng };
      label = 'Current GPS Position';
    } else if (!center && originPoint) {
      center = { lat: originPoint.lat, lng: originPoint.lng };
      label = originPoint.label;
    }

    if (center) {
      void loadStops(center, label, routePath);
    }
  }, [isReady]);

  const handleUseGps = async () => {
    const fix = await requestCurrentPosition();
    if (fix) {
      await loadStops({ lat: fix.lat, lng: fix.lng }, 'Current GPS Position');
    }
  };

  const recommendedStop = stops[0];

  return (
    <AppLayout>
      <div className="space-y-6 max-w-6xl mx-auto py-2">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#233653] pb-4">
          <div>
            <div className="flex flex-wrap items-center gap-2 mb-1">
              <Badge variant="success" icon={<Coffee className="w-3.5 h-3.5" />}>
                Real Places Rest Stop Discovery
              </Badge>
              <DataSourceBadge category="live_provider_data" provider="Google Maps Places API" compact />
            </div>
            <PageTitle gradient>Contextual Journey Stops</PageTitle>
            <PageSubtitle>
              Real cafés, highway rest areas, and diners near {searchOriginLabel || 'your route or GPS location'}.
            </PageSubtitle>
          </div>

          <Button
            variant="outline"
            size="sm"
            onClick={() => void handleUseGps()}
            leftIcon={<Crosshair className="w-4 h-4 text-[#22D3EE]" />}
          >
            Find Stops Near My GPS
          </Button>
        </div>

        {gpsError && (
          <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
            <span>{gpsError}</span>
          </div>
        )}

        {isLoading ? (
          <Card variant="solid" className="p-10 text-center text-xs text-[#94A3B8] flex flex-col items-center gap-2">
            <Loader2 className="w-6 h-6 animate-spin text-[#22D3EE]" />
            <span>Discovering real rest stops via Google Maps Places API...</span>
          </Card>
        ) : stops.length === 0 ? (
          <Card variant="solid" className="p-10 text-center space-y-3">
            <Coffee className="w-8 h-8 text-[#64748B] mx-auto" />
            <h3 className="text-base font-bold text-[#F8FAFC]">No Active Route or Location Selected</h3>
            <p className="text-xs text-[#94A3B8] max-w-md mx-auto">
              Plan a real route or click "Find Stops Near My GPS" to load nearby rest areas, cafés, and dining options.
            </p>
            <div className="flex justify-center gap-2">
              <Button variant="primary" size="sm" onClick={() => void handleUseGps()}>
                Use My GPS
              </Button>
              <Button variant="secondary" size="sm" onClick={() => navigate('/plan-trip')}>
                Plan a Trip
              </Button>
            </div>
          </Card>
        ) : (
          <>
            {recommendedStop && (
              <Card variant="glow" className="p-6 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#233653] pb-3">
                  <div className="flex items-center gap-2.5">
                    <div className="p-2.5 bg-[#0D1528] rounded-xl border border-[#233653] text-[#22D3EE]">
                      <Coffee className="w-5 h-5" />
                    </div>
                    <div>
                      <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#22D3EE] block">
                        CLOSEST VERIFIED STOP
                      </span>
                      <h2 className="text-xl font-black text-[#F8FAFC]">{recommendedStop.name}</h2>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <Badge variant="success">
                      {recommendedStop.detourKm !== null
                        ? `${recommendedStop.detourKm} km detour from route`
                        : `${recommendedStop.distanceKm} km away`}
                    </Badge>
                    {recommendedStop.rating !== null && (
                      <Badge variant="info">Rating {recommendedStop.rating}</Badge>
                    )}
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                  <div className="space-y-1">
                    <p className="font-semibold text-[#F8FAFC]">{recommendedStop.address}</p>
                    <p className="text-[#94A3B8]">
                      Status:{' '}
                      {recommendedStop.openNow === true
                        ? 'Operational'
                        : recommendedStop.openNow === false
                          ? 'Closed / Restricted'
                          : 'Unknown'}{' '}
                      • Source: {recommendedStop.provider}
                    </p>
                  </div>
                  {recommendedStop.googleMapsUri && (
                    <a
                      href={recommendedStop.googleMapsUri}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-4 py-2 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-bold inline-flex items-center gap-1.5 shrink-0"
                    >
                      <span>Open in Google Maps</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                </div>
              </Card>
            )}

            <div className="space-y-4">
              <h3 className="text-sm font-bold text-[#94A3B8] uppercase tracking-wider flex items-center gap-2">
                <MapPin className="w-4 h-4 text-[#22D3EE]" />
                <span>Discovered Stops & Rest Areas ({stops.length})</span>
              </h3>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {stops.map((stop) => (
                  <Card key={stop.id} variant="solid" className="space-y-3 flex flex-col justify-between">
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-bold text-[#64748B] uppercase">{stop.category}</span>
                        {stop.rating !== null && (
                          <div className="flex items-center gap-1 text-xs text-amber-400 font-bold">
                            <Star className="w-3.5 h-3.5 fill-amber-400" />
                            <span>{stop.rating}</span>
                          </div>
                        )}
                      </div>

                      <h4 className="text-sm font-bold text-[#F8FAFC]">{stop.name}</h4>
                      <p className="text-[11px] text-[#94A3B8]">{stop.address}</p>

                      <div className="p-2.5 rounded-xl bg-[#0D1528] border border-[#233653] text-xs space-y-1">
                        <div className="flex justify-between text-[11px]">
                          <span className="text-[#64748B]">Distance:</span>
                          <span className="font-bold text-[#F8FAFC] font-mono">{stop.distanceKm} km</span>
                        </div>
                        {stop.detourKm !== null && (
                          <div className="flex justify-between text-[11px]">
                            <span className="text-[#64748B]">Route Detour:</span>
                            <span className="font-bold text-emerald-400 font-mono">{stop.detourKm} km</span>
                          </div>
                        )}
                      </div>
                    </div>

                    {stop.googleMapsUri ? (
                      <a
                        href={stop.googleMapsUri}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="w-full py-2 px-3 rounded-xl bg-[#0D1528] hover:bg-[#172642] border border-[#233653] text-[#F8FAFC] font-bold text-xs flex items-center justify-center gap-1.5"
                      >
                        <Navigation className="w-3.5 h-3.5 text-[#3B82F6]" />
                        <span>View in Google Maps</span>
                      </a>
                    ) : (
                      <Button variant="secondary" size="sm" fullWidth onClick={() => navigate('/live-journey')}>
                        Open Live Map
                      </Button>
                    )}
                  </Card>
                ))}
              </div>
            </div>
          </>
        )}
      </div>
    </AppLayout>
  );
};

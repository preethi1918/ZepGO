import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Navigation,
  Clock,
  BatteryCharging,
  LifeBuoy,
  MapPin,
  Wifi,
  WifiOff,
  Play,
  Square,
  AlertTriangle,
  Crosshair,
  RefreshCw,
  VolumeX,
  BookmarkCheck,
} from 'lucide-react';
import { AppLayout } from '../layouts/AppLayout';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Badge } from '../components/ui/Badge';
import { PageTitle, PageSubtitle } from '../components/ui/PageTitle';
import { DataSourceBadge } from '../components/ui/DataSourceBadge';
import { RouteMap } from '../components/dashboard/RouteMap';
import { SimulatedControlPanel } from '../components/live/SimulatedControlPanel';
import { JourneyAlertList } from '../components/live/JourneyAlertList';
import { ActionRecommendationWidget } from '../components/live/ActionRecommendationWidget';
import { storage } from '../utils/storage';
import { recalculateJourneyState } from '../utils/liveJourneyEngine';
import { useAuth } from '../context/AuthContext';
import { useLocationContext } from '../context/LocationContext';
import {
  distanceToRoutePolylineMeters,
  formatDurationMinutes,
  haversineDistanceMeters,
  remainingPolylineKm,
} from '../utils/geoMath';
import {
  useEvChargerDiscovery,
  useRouteCalculationService,
} from '../services/mapsService';
import type {
  Charger,
  EnvironmentalConditions,
  LiveJourneyState,
  LiveRouteOption,
  RouteStep,
  TripCalculationResult,
  Vehicle,
} from '../types';

const OFF_ROUTE_THRESHOLD_METERS = 250;
const RECALC_COOLDOWN_MS = 15000;

const FALLBACK_NAV_EV: Vehicle = {
  id: 'manual_nav',
  brand: 'Custom',
  model: 'EV Profile',
  soc: 70,
  batteryCapacity: 40.5,
  efficiency: 150,
  connectorType: 'CCS2',
  maxChargingSpeed: 120,
  status: 'Active',
  currentLocation: 'Live GPS',
  vehicleStatus: 'Normal',
};

export const LiveJourneyPage: React.FC = () => {
  const navigate = useNavigate();
  const { activeVehicle, safetyReserve, logTrip } = useAuth();
  const {
    reading,
    gpsStatus,
    gpsError,
    isTracking,
    isLowAccuracy,
    requestCurrentPosition,
    startTracking,
    stopTracking,
  } = useLocationContext();

  const { computeRealRoutes } = useRouteCalculationService();
  const { discoverChargers } = useEvChargerDiscovery();

  const vehicle = activeVehicle ?? FALLBACK_NAV_EV;

  const [activeTrip, setActiveTrip] = useState<TripCalculationResult | null>(() =>
    storage.getActiveTrip<TripCalculationResult>()
  );

  const [routePath, setRoutePath] = useState<Array<{ lat: number; lng: number }>>(
    () => activeTrip?.route.path || []
  );
  const [routeSteps, setRouteSteps] = useState<RouteStep[]>(() => activeTrip?.route.steps || []);
  const [nearbyChargers, setNearbyChargers] = useState<Charger[]>(() => storage.getDiscoveredChargers());

  const [isRecalculating, setIsRecalculating] = useState(false);
  const [recalcError, setRecalcError] = useState<string | null>(null);
  const [deviationMeters, setDeviationMeters] = useState<number | null>(null);
  const [savingHistory, setSavingHistory] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const recalcInFlightRef = useRef(false);
  const lastRecalcAtRef = useRef(0);

  const [journeyState, setJourneyState] = useState<LiveJourneyState>(() => {
    const startSoc = activeTrip?.startingSOC ?? vehicle.soc ?? 70;
    const totalKm = activeTrip?.route.distanceKm ?? 0;
    const effKwhPerKm = (vehicle.efficiency || 150) / 1000;
    const cap = vehicle.batteryCapacity || 40.5;
    const estRange = Math.round((cap * (startSoc / 100)) / effKwhPerKm);
    const resPct = activeTrip?.reservePercent ?? safetyReserve;

    return {
      origin: activeTrip?.route.origin || 'Not selected',
      destination: activeTrip?.route.destination || 'No active destination',
      currentLocation: reading
        ? `${reading.lat.toFixed(4)}, ${reading.lng.toFixed(4)}`
        : 'Awaiting GPS Fix',
      etaText: activeTrip?.route.travelTimeText || '--',
      distanceRemainingKm: totalKm,
      startingSOC: startSoc,
      currentSOC: startSoc,
      arrivalSOC: activeTrip?.arrivalSOC ?? Math.max(0, startSoc),
      remainingRangeKm: estRange,
      reservePercent: resPct,
      safetyMarginPercent: activeTrip?.safetyMarginPercent ?? Math.max(0, (activeTrip?.arrivalSOC ?? startSoc) - resPct),
      conditions: activeTrip?.conditions || { traffic: 'normal', weather: 'clear', road: 'good' },
      isOnline: navigator.onLine,
      alerts: [
        {
          id: 'init_live',
          title: activeTrip ? 'Route Ready for Live GPS Navigation' : 'No Active Route Planned Yet',
          message: activeTrip
            ? 'Click "Start Live Navigation" to continuously track browser GPS along this road route.'
            : 'Plan a trip from Trip Planner to unlock live turn-by-turn maneuvers and route deviation alerts.',
          severity: activeTrip ? 'info' : 'warning',
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        },
      ],
      recommendation: {
        type: 'NO_ACTION_REQUIRED',
        title: activeTrip ? 'Ready to Navigate' : 'Plan a Route First',
        description: activeTrip
          ? 'Press Start Live Navigation to stream browser GPS updates.'
          : 'Select an origin and destination in Plan Trip.',
        badgeVariant: activeTrip ? 'success' : 'warning',
      },
    };
  });

  useEffect(() => {
    return () => {
      stopTracking();
    };
  }, [stopTracking]);

  useEffect(() => {
    const onOnline = () => setJourneyState((prev) => ({ ...prev, isOnline: true }));
    const onOffline = () => setJourneyState((prev) => ({ ...prev, isOnline: false }));
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const nextManeuver = useMemo(() => {
    if (!reading || routeSteps.length === 0) return null;
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < routeSteps.length; i++) {
      const d = haversineDistanceMeters(reading, routeSteps[i].endLocation);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    const targetIdx = bestDist < 45 && bestIdx + 1 < routeSteps.length ? bestIdx + 1 : bestIdx;
    const step = routeSteps[targetIdx];
    const distMeters = Math.round(haversineDistanceMeters(reading, step.endLocation));
    return {
      index: targetIdx + 1,
      totalSteps: routeSteps.length,
      instruction: step.instruction,
      maneuver: step.maneuver,
      distanceMeters: distMeters,
    };
  }, [reading, routeSteps]);

  useEffect(() => {
    if (!reading) return;

    const coordText = `${reading.lat.toFixed(5)}, ${reading.lng.toFixed(5)} (±${reading.accuracyMeters}m)`;
    const totalRouteKm = activeTrip?.route.distanceKm ?? 0;

    if (routePath.length >= 2) {
      const dev = distanceToRoutePolylineMeters(reading, routePath);
      setDeviationMeters(Math.round(dev.distanceMeters));

      const remKm = Math.round(remainingPolylineKm(reading, routePath, dev.closestIndex) * 10) / 10;
      const avgSpeedKmh =
        reading.speedMps && reading.speedMps > 2
          ? reading.speedMps * 3.6
          : activeTrip?.route.durationMinutes && totalRouteKm > 0
            ? (totalRouteKm / activeTrip.route.durationMinutes) * 60
            : 45;
      const etaMins = Math.max(1, Math.round((remKm / Math.max(15, avgSpeedKmh)) * 60));

      const traveledKm = Math.max(0, totalRouteKm - remKm);
      const effKwhPerKm = (vehicle.efficiency || 150) / 1000;
      const cap = vehicle.batteryCapacity || 40.5;
      const usedSoc = ((traveledKm * effKwhPerKm) / cap) * 100;
      const estCurrentSoc = Math.max(1, Math.round((journeyState.startingSOC - usedSoc) * 10) / 10);

      setJourneyState((prev) => {
        const nextBase: LiveJourneyState = {
          ...prev,
          currentLocation: coordText,
          distanceRemainingKm: remKm,
          etaText: formatDurationMinutes(etaMins),
          currentSOC: estCurrentSoc,
        };
        return recalculateJourneyState(nextBase, prev.conditions, vehicle);
      });

      const now = Date.now();
      const destCoords = activeTrip?.route.destinationCoords;
      if (
        isTracking &&
        destCoords &&
        dev.distanceMeters > OFF_ROUTE_THRESHOLD_METERS &&
        !recalcInFlightRef.current &&
        now - lastRecalcAtRef.current >= RECALC_COOLDOWN_MS
      ) {
        recalcInFlightRef.current = true;
        lastRecalcAtRef.current = now;
        setIsRecalculating(true);
        setRecalcError(null);

        void computeRealRoutes({
          origin: { lat: reading.lat, lng: reading.lng },
          destination: destCoords,
          batteryCapacityKwh: cap,
          currentSocPercent: estCurrentSoc,
          vehicleEfficiencyKmKwh: vehicle.efficiency ? 1000 / vehicle.efficiency : 6.7,
        })
          .then((res) => {
            if (res.routes.length > 0) {
              const rerouted: LiveRouteOption = res.routes[0];
              setRoutePath(rerouted.path);
              setRouteSteps(rerouted.steps);
              setDeviationMeters(0);
              if (activeTrip) {
                const updatedTrip: TripCalculationResult = {
                  ...activeTrip,
                  route: {
                    ...activeTrip.route,
                    distanceKm: rerouted.distanceKm,
                    travelTimeText: rerouted.durationText,
                    durationMinutes: rerouted.durationMinutes,
                    path: rerouted.path,
                    steps: rerouted.steps,
                  },
                };
                setActiveTrip(updatedTrip);
                storage.setActiveTrip(updatedTrip);
              }
              setJourneyState((prev) => ({
                ...prev,
                distanceRemainingKm: rerouted.distanceKm,
                etaText: rerouted.durationText,
                alerts: [
                  {
                    id: `reroute_${Date.now()}`,
                    title: 'Route Recalculated',
                    message: `Off-route deviation detected (${Math.round(dev.distanceMeters)}m). New road route applied (${rerouted.distanceKm} km, ${rerouted.durationText}).`,
                    severity: 'info',
                    timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                  },
                  ...prev.alerts,
                ],
              }));
            } else {
              setRecalcError(res.error || 'Off-route recalculation returned no road route.');
            }
          })
          .catch(() => {
            setRecalcError('Off-route recalculation failed. Check connectivity or quota.');
          })
          .finally(() => {
            recalcInFlightRef.current = false;
            setIsRecalculating(false);
          });
      }
    } else {
      setJourneyState((prev) => ({
        ...prev,
        currentLocation: coordText,
      }));
    }
  }, [reading, isTracking]);

  const handleStartNavigation = async () => {
    setRecalcError(null);
    const fix = await requestCurrentPosition();
    startTracking();
    if (fix && nearbyChargers.length === 0) {
      const chRes = await discoverChargers({
        center: { lat: fix.lat, lng: fix.lng },
        radiusMeters: 25000,
        routePath: routePath.length >= 2 ? routePath : undefined,
      });
      setNearbyChargers(chRes.chargers);
      storage.setDiscoveredChargers(chRes.chargers);
    }
  };

  const handleEndNavigation = (saveToHistory: boolean) => {
    stopTracking();
    setJourneyState((prev) => ({
      ...prev,
      alerts: [
        {
          id: `stop_${Date.now()}`,
          title: 'GPS Tracking Stopped',
          message: 'Journey location watch stopped cleanly.',
          severity: 'info',
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        },
        ...prev.alerts,
      ],
    }));

    if (saveToHistory && activeTrip) {
      setSavingHistory(true);
      const veh = activeVehicle || activeTrip.vehicleSnapshot;
      void logTrip({
        date: new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
        origin: activeTrip.route.origin,
        destination: activeTrip.route.destination,
        distanceKm: activeTrip.route.distanceKm,
        travelTime: activeTrip.route.travelTimeText || `${activeTrip.route.durationMinutes || Math.round(activeTrip.route.distanceKm * 1.15)} mins`,
        energyConsumedKwh: activeTrip.adjustedEnergyRequiredKwh,
        efficiencyWhKm: Math.round(activeTrip.adjustedEfficiencyWhPerKm || veh.efficiency || 150),
        chargingTimeMin: activeTrip.decision === 'NO_CHARGING_REQUIRED' ? 0 : 25,
        chargingCost: 0,
        startingSOC: journeyState.startingSOC,
        arrivalSOC: Math.round(journeyState.currentSOC),
        chargerUsed: activeTrip.decision === 'NO_CHARGING_REQUIRED' ? 'None (Direct Journey)' : 'Corridor Charger Stop',
        vehicleModel: `${veh.brand} ${veh.model} (${veh.batteryCapacity} kWh)`,
        routeProvider: activeTrip.route.routeProvider || 'Google Maps Navigation',
        isLiveRoute: Boolean(activeTrip.route.isLiveRoute),
      })
        .then(() => setSavedNotice('Completed trip saved to your Trip History.'))
        .catch(() => {})
        .finally(() => setSavingHistory(false));
    }
  };

  const handleConditionChange = (newConditions: EnvironmentalConditions) => {
    setJourneyState((prev) => recalculateJourneyState(prev, newConditions, vehicle));
  };

  const handleToggleOnline = () => {
    setJourneyState((prev) => ({ ...prev, isOnline: !prev.isOnline }));
  };

  const handleResetConditions = () => {
    const baseline: EnvironmentalConditions = { traffic: 'normal', weather: 'clear', road: 'good' };
    setJourneyState((prev) => recalculateJourneyState(prev, baseline, vehicle));
  };

  const speedKmh =
    reading?.speedMps !== null && reading?.speedMps !== undefined
      ? Math.round(reading.speedMps * 3.6)
      : null;

  const isLowMargin = journeyState.safetyMarginPercent < safetyReserve || journeyState.arrivalSOC < safetyReserve;

  return (
    <AppLayout>
      <div className="space-y-6 max-w-6xl mx-auto py-2">
        {/* HEADER */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#233653] pb-4">
          <div>
            <div className="flex flex-wrap items-center gap-2 mb-1">
              <Badge variant={isTracking ? 'success' : 'neutral'} icon={<Navigation className="w-3.5 h-3.5" />}>
                {isTracking ? 'Live GPS Watch Active' : 'GPS Standby'}
              </Badge>
              <DataSourceBadge
                category="live_provider_data"
                provider={isTracking ? 'Browser Geolocation + Google Maps' : 'Ready to Start'}
                compact
              />
              <span className="text-xs font-mono px-2.5 py-0.5 rounded-full bg-[#111D33] border border-[#233653] flex items-center gap-1">
                {journeyState.isOnline ? (
                  <>
                    <Wifi className="w-3 h-3 text-emerald-400" />
                    <span className="text-emerald-300 font-bold">Online</span>
                  </>
                ) : (
                  <>
                    <WifiOff className="w-3 h-3 text-amber-400" />
                    <span className="text-amber-300 font-bold">Offline</span>
                  </>
                )}
              </span>
            </div>

            <PageTitle gradient>
              {journeyState.origin} → {journeyState.destination}
            </PageTitle>
            <PageSubtitle>
              GPS Position: <strong className="text-[#F8FAFC] font-mono">{journeyState.currentLocation}</strong>
              {deviationMeters !== null && ` • Off-route deviation: ${deviationMeters}m`}
            </PageSubtitle>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!isTracking ? (
              <Button
                variant="primary"
                size="sm"
                onClick={() => void handleStartNavigation()}
                leftIcon={<Play className="w-4 h-4 fill-white" />}
              >
                Start Live Navigation
              </Button>
            ) : (
              <>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => handleEndNavigation(false)}
                  leftIcon={<Square className="w-4 h-4 text-red-400" />}
                >
                  Stop GPS Watch
                </Button>
                {activeTrip && (
                  <Button
                    variant="outline"
                    size="sm"
                    isLoading={savingHistory}
                    onClick={() => handleEndNavigation(true)}
                    leftIcon={<BookmarkCheck className="w-4 h-4 text-emerald-400" />}
                  >
                    End & Log Trip
                  </Button>
                )}
              </>
            )}
            <Button
              variant="outline"
              size="sm"
              onClick={() => void requestCurrentPosition()}
              leftIcon={<Crosshair className="w-4 h-4" />}
            >
              Recenter GPS
            </Button>
            <Button
              variant="danger"
              size="sm"
              onClick={() => navigate('/assistance')}
              leftIcon={<LifeBuoy className="w-4 h-4" />}
            >
              SOS
            </Button>
          </div>
        </div>

        {savedNotice && (
          <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-200 flex items-center justify-between">
            <span>{savedNotice}</span>
            <button
              type="button"
              onClick={() => navigate('/history')}
              className="font-bold text-[#22D3EE] hover:underline cursor-pointer"
            >
              View History →
            </button>
          </div>
        )}

        {/* GPS & RECALCULATION STATUS BANNERS */}
        {(gpsError || isLowAccuracy || recalcError || isRecalculating) && (
          <div className="space-y-2">
            {gpsError && (
              <div className="p-3.5 rounded-2xl bg-red-500/10 border border-red-500/30 text-xs text-red-200 flex items-center justify-between gap-3">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                  <div>
                    <strong className="block">GPS Unavailable ({gpsStatus})</strong>
                    <span>{gpsError}</span>
                  </div>
                </div>
                <Button size="sm" variant="secondary" onClick={() => navigate('/plan-trip')}>
                  Enter Location Manually
                </Button>
              </div>
            )}
            {isLowAccuracy && !gpsError && (
              <div className="p-3 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                <span>
                  Low GPS accuracy (±{reading?.accuracyMeters}m). Navigation precision may improve outdoors.
                </span>
              </div>
            )}
            {isRecalculating && (
              <div className="p-3 rounded-2xl bg-[#2563EB]/15 border border-[#3B82F6]/30 text-xs text-[#60A5FA] flex items-center gap-2">
                <RefreshCw className="w-4 h-4 animate-spin" />
                <span>Vehicle deviated &gt;250m from planned route. Recalculating real road route...</span>
              </div>
            )}
            {recalcError && (
              <div className="p-3 rounded-2xl bg-red-500/10 border border-red-500/30 text-xs text-red-200 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-red-400" />
                <span>{recalcError}</span>
              </div>
            )}
          </div>
        )}

        {/* TURN-BY-TURN MANEUVER BANNER */}
        <Card variant="solid" className="p-5 bg-[#0D1528] border-[#3B82F6]/40">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-[11px] font-bold text-[#22D3EE] uppercase tracking-wider">
                <Navigation className="w-3.5 h-3.5" />
                <span>
                  {nextManeuver
                    ? `Next Maneuver (${nextManeuver.index}/${nextManeuver.totalSteps})`
                    : 'Turn-by-Turn Visual Guidance'}
                </span>
              </div>
              <h2 className="text-lg sm:text-xl font-black text-[#F8FAFC]">
                {nextManeuver
                  ? nextManeuver.instruction
                  : activeTrip
                    ? 'Click "Start Live Navigation" and grant GPS permission to track next maneuvers.'
                    : 'No active route loaded — plan a route to see live turn-by-turn instructions.'}
              </h2>
              <p className="text-[11px] text-[#94A3B8] flex items-center gap-1.5">
                <VolumeX className="w-3.5 h-3.5" />
                <span>Visual turn guidance only — spoken audio navigation is not enabled.</span>
              </p>
            </div>

            <div className="flex items-center gap-4 bg-[#111D33] px-4 py-3 rounded-2xl border border-[#233653] shrink-0">
              <div>
                <span className="text-[10px] text-[#64748B] uppercase font-bold block">Next Turn</span>
                <span className="text-base font-black text-[#22D3EE] font-mono">
                  {nextManeuver
                    ? nextManeuver.distanceMeters >= 1000
                      ? `${(nextManeuver.distanceMeters / 1000).toFixed(1)} km`
                      : `${nextManeuver.distanceMeters} m`
                    : '--'}
                </span>
              </div>
              <div className="h-8 w-px bg-[#233653]" />
              <div>
                <span className="text-[10px] text-[#64748B] uppercase font-bold block">Remaining</span>
                <span className="text-base font-black text-[#F8FAFC] font-mono">
                  {journeyState.distanceRemainingKm} km
                </span>
              </div>
              <div className="h-8 w-px bg-[#233653]" />
              <div>
                <span className="text-[10px] text-[#64748B] uppercase font-bold block">ETA</span>
                <span className="text-base font-black text-[#3B82F6] font-mono flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5" />
                  {journeyState.etaText}
                </span>
              </div>
            </div>
          </div>
        </Card>

        {/* REAL INTERACTIVE GOOGLE MAP */}
        <RouteMap
          origin={
            activeTrip?.route.originCoords
              ? { ...activeTrip.route.originCoords, label: activeTrip.route.origin }
              : null
          }
          destination={
            activeTrip?.route.destinationCoords
              ? { ...activeTrip.route.destinationCoords, label: activeTrip.route.destination }
              : null
          }
          gpsPosition={
            reading
              ? { lat: reading.lat, lng: reading.lng, accuracyMeters: reading.accuracyMeters, label: 'Your GPS Position' }
              : null
          }
          routePath={routePath}
          chargers={nearbyChargers}
          distanceKm={journeyState.distanceRemainingKm}
          travelTimeText={journeyState.etaText}
          hasTrafficData={activeTrip?.route.hasTrafficData}
          routeProvider={
            speedKmh !== null ? `Speed: ${speedKmh} km/h (GPS)` : activeTrip?.route.routeProvider || 'Google Maps'
          }
          heightClassName="h-96"
        />

        {/* BATTERY & ACTION RECOMMENDATIONS */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-stretch">
          <div className="md:col-span-6 flex flex-col">
            <Card variant="solid" className="p-5 space-y-4 flex-1 flex flex-col justify-between">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#233653] pb-3">
                <div className="flex items-center gap-2">
                  <BatteryCharging className="w-5 h-5 text-[#22D3EE]" />
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#94A3B8]">
                    ESTIMATED BATTERY PROGRESS (FROM USER SOC)
                  </h3>
                </div>
                <DataSourceBadge category="ai_predicted_data" provider="ZepGO Model" compact />
              </div>

              {isLowMargin && (
                <div className="bg-red-500/10 border border-red-500/30 p-3.5 rounded-2xl flex items-start gap-3">
                  <AlertTriangle className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
                  <div className="space-y-0.5">
                    <span className="text-xs font-black text-red-300 uppercase tracking-wider">
                      LOW SAFETY MARGIN WARNING
                    </span>
                    <p className="text-[11px] text-red-200 font-medium">
                      Arrival SOC estimated at {journeyState.arrivalSOC}% — below the {safetyReserve}% safety reserve threshold.
                    </p>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div className="bg-[#0D1528] p-3 rounded-xl border border-[#233653] space-y-0.5">
                  <span className="text-[10px] text-[#64748B] uppercase font-bold block">Est. Current SOC</span>
                  <span className="text-2xl font-black text-[#F8FAFC] font-mono">{journeyState.currentSOC}%</span>
                  <span className="text-[10px] text-[#64748B] block">Derived from {journeyState.startingSOC}% start</span>
                </div>

                <div className="bg-[#0D1528] p-3 rounded-xl border border-[#233653] space-y-0.5">
                  <span className="text-[10px] text-[#64748B] uppercase font-bold block">Est. Range Left</span>
                  <span className="text-2xl font-black text-emerald-400 font-mono">{journeyState.remainingRangeKm} km</span>
                  <span className="text-[10px] text-[#64748B] block">No direct BMS read</span>
                </div>

                <div className="bg-[#0D1528] p-3 rounded-xl border border-[#233653] space-y-0.5">
                  <span className="text-[10px] text-[#64748B] uppercase font-bold block">Predicted Arrival SOC</span>
                  <span className={`text-2xl font-black font-mono ${journeyState.arrivalSOC >= safetyReserve ? 'text-emerald-400' : 'text-red-400'}`}>
                    {journeyState.arrivalSOC}%
                  </span>
                </div>

                <div className="bg-[#0D1528] p-3 rounded-xl border border-[#233653] space-y-0.5">
                  <span className="text-[10px] text-[#64748B] uppercase font-bold block">GPS Speed / Acc.</span>
                  <span className="text-lg font-black text-[#3B82F6] font-mono">
                    {speedKmh !== null ? `${speedKmh} km/h` : '--'}
                  </span>
                  <span className="text-[10px] text-[#64748B] block">
                    {reading ? `±${reading.accuracyMeters}m` : 'No GPS fix'}
                  </span>
                </div>
              </div>
            </Card>
          </div>

          <div className="md:col-span-6 flex flex-col space-y-4">
            <Card variant="solid" className="p-5 space-y-3 flex-1 flex flex-col justify-between">
              <div className="flex items-center justify-between border-b border-[#233653] pb-2.5">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#94A3B8] flex items-center gap-1.5">
                  <MapPin className="w-4 h-4 text-[#3B82F6]" />
                  <span>NAVIGATION RECOMMENDATION</span>
                </h3>
                <Badge variant={isTracking ? 'success' : 'neutral'}>
                  {isTracking ? 'Tracking Live' : 'Idle'}
                </Badge>
              </div>
              <ActionRecommendationWidget recommendation={journeyState.recommendation} />
            </Card>
          </div>
        </div>

        {/* SIMULATED WHAT-IF OVERRIDE PANEL */}
        <SimulatedControlPanel
          conditions={journeyState.conditions}
          isOnline={journeyState.isOnline}
          onConditionChange={handleConditionChange}
          onToggleOnline={handleToggleOnline}
          onReset={handleResetConditions}
        />

        <JourneyAlertList alerts={journeyState.alerts} />
      </div>
    </AppLayout>
  );
};

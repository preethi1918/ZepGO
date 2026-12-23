import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Navigation,
  Zap,
  AlertTriangle,
  ArrowLeft,
  Sliders,
  Car,
  CheckCircle2,
  Activity,
  ShieldCheck,
  Sparkles,
  ChevronRight,
  Compass,
  Mountain,
  BookmarkPlus,
} from 'lucide-react';
import { AppLayout } from '../layouts/AppLayout';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Badge } from '../components/ui/Badge';
import { PageTitle, PageSubtitle } from '../components/ui/PageTitle';
import { DataSourceBadge } from '../components/ui/DataSourceBadge';
import { RouteMap } from '../components/dashboard/RouteMap';
import { calculateTripPlan } from '../utils/batteryEngine';
import { checkBackupReachability } from '../utils/chargerEngine';
import { storage } from '../utils/storage';
import { useEvChargerDiscovery } from '../services/mapsService';
import { useAuth } from '../context/AuthContext';
import { useLocationContext } from '../context/LocationContext';
import type { TripCalculationResult, Charger, LiveRouteOption } from '../types';

export const RouteResultPage: React.FC = () => {
  const navigate = useNavigate();
  const { activeVehicle, safetyReserve, logTrip } = useAuth();
  const { reading } = useLocationContext();
  const { discoverChargers, isReady: placesReady } = useEvChargerDiscovery();

  const [result, setResult] = useState<TripCalculationResult | null>(() =>
    storage.getActiveTrip<TripCalculationResult>()
  );

  const [selectedRouteIndex, setSelectedRouteIndex] = useState(0);
  const [corridorChargers, setCorridorChargers] = useState<Charger[]>([]);
  const [chargerProvider, setChargerProvider] = useState<string>('');
  const [primaryCharger, setPrimaryCharger] = useState<Charger | null>(null);
  const [backupCharger, setBackupCharger] = useState<Charger | null>(null);
  const [savingTrip, setSavingTrip] = useState(false);
  const [tripSavedMsg, setTripSavedMsg] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  const alternativeRoutes: LiveRouteOption[] = result?.alternativeRoutes || [];
  const activeAltRoute = alternativeRoutes[selectedRouteIndex];

  useEffect(() => {
    if (!result?.route) return;
    const path = activeAltRoute?.path || result.route.path || [];
    const midPt =
      path.length > 0
        ? path[Math.floor(path.length / 2)]
        : result.route.destinationCoords || result.route.originCoords;

    if (!midPt) return;

    let cancelled = false;
    void discoverChargers({
      center: midPt,
      radiusMeters: 30000,
      routePath: path,
    }).then((res) => {
      if (cancelled) return;
      setCorridorChargers(res.chargers);
      setChargerProvider(res.provider);
      storage.setDiscoveredChargers(res.chargers);
      if (res.chargers.length > 0) {
        setPrimaryCharger(res.chargers[0]);
        storage.setPrimaryCharger(res.chargers[0]);
      }
      if (res.chargers.length > 1) {
        setBackupCharger(res.chargers[1]);
        storage.setBackupCharger(res.chargers[1]);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [result?.route?.origin, result?.route?.destination, selectedRouteIndex, placesReady]);

  const handleSelectAlternative = (idx: number) => {
    setSelectedRouteIndex(idx);
    setTripSavedMsg(null);
    const chosen = alternativeRoutes[idx];
    if (!chosen || !result) return;

    const updated = calculateTripPlan(
      {
        ...result.route,
        distanceKm: chosen.distanceKm,
        travelTimeText: chosen.durationText,
        durationMinutes: chosen.durationMinutes,
        path: chosen.path,
        steps: chosen.steps,
        elevationGainM: chosen.elevationGainM,
        elevationLossM: chosen.elevationLossM,
        routeProvider: chosen.provider,
        isLiveRoute: true,
        hasTrafficData: chosen.hasTrafficData,
      },
      result.preference,
      result.conditions,
      result.departureTime,
      result.vehicleSnapshot,
      safetyReserve
    );
    updated.socSource = result.socSource;
    updated.alternativeRoutes = alternativeRoutes;
    setResult(updated);
    storage.setActiveTrip(updated);
  };

  const handleSaveTripToHistory = async () => {
    if (!result) return;
    setSavingTrip(true);
    setSaveError(null);
    try {
      const veh = activeVehicle || result.vehicleSnapshot;
      const chargerLabel =
        result.decision === 'NO_CHARGING_REQUIRED'
          ? 'None (Direct Route Planned)'
          : primaryCharger
            ? `${primaryCharger.name} (${primaryCharger.locationName})`
            : 'Corridor Charger Recommended';

      await logTrip({
        date: new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
        origin: result.route.origin,
        destination: result.route.destination,
        distanceKm: result.route.distanceKm,
        travelTime: result.route.travelTimeText || `${result.route.durationMinutes || Math.round(result.route.distanceKm * 1.15)} mins`,
        energyConsumedKwh: result.adjustedEnergyRequiredKwh,
        efficiencyWhKm: Math.round(result.adjustedEfficiencyWhPerKm || veh.efficiency || 150),
        chargingTimeMin: result.decision === 'NO_CHARGING_REQUIRED' ? 0 : 25,
        chargingCost: 0,
        startingSOC: result.startingSOC,
        arrivalSOC: result.arrivalSOC,
        chargerUsed: chargerLabel,
        vehicleModel: `${veh.brand} ${veh.model} (${veh.batteryCapacity} kWh)`,
        routeProvider: result.route.routeProvider || 'Google Routes API',
        isLiveRoute: Boolean(result.route.isLiveRoute),
      });
      setTripSavedMsg('Trip saved to your private account history.');
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Unable to save trip.');
    } finally {
      setSavingTrip(false);
    }
  };

  if (!result) {
    return (
      <AppLayout>
        <div className="py-12 text-center space-y-4 max-w-md mx-auto">
          <PageTitle>No Active Route Planned</PageTitle>
          <PageSubtitle>
            Plan a trip with real GPS/origin and destination coordinates first to view live route analysis.
          </PageSubtitle>
          <Button variant="primary" onClick={() => navigate('/plan-trip')}>
            Go to Trip Planner
          </Button>
        </div>
      </AppLayout>
    );
  }

  const {
    route,
    conditions,
    baseEnergyRequiredKwh,
    adjustedEnergyRequiredKwh,
    trafficImpactPercent,
    weatherImpactPercent,
    roadImpactPercent,
    startingSOC,
    arrivalSOC,
    availableEnergyKwh,
    reserveEnergyKwh,
    reservePercent,
    reserveReason,
    realisticRangeKm,
    safeReachableRangeKm,
    shortfallKm,
    kwhNeeded,
    decision,
    decisionTitle,
    decisionText,
    rangeUncertainty,
    vehicleSnapshot,
  } = result;

  const isChargingRequired = decision !== 'NO_CHARGING_REQUIRED';
  const backupAnalysis =
    primaryCharger && backupCharger
      ? checkBackupReachability(primaryCharger, backupCharger, vehicleSnapshot, startingSOC)
      : null;

  return (
    <AppLayout>
      <div className="space-y-6 max-w-6xl mx-auto py-2">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#233653] pb-4">
          <div>
            <div className="flex flex-wrap items-center gap-2 mb-1">
              <Badge variant="success" icon={<Navigation className="w-3.5 h-3.5" />}>
                Real Route Assessment
              </Badge>
              <DataSourceBadge
                category={route.isLiveRoute ? 'live_provider_data' : 'simulated_fallback_data'}
                provider={route.routeProvider || 'Route Data'}
                compact
              />
              <DataSourceBadge
                category={result.socSource || 'user_entered_data'}
                provider="Battery SOC"
                compact
              />
            </div>
            <PageTitle gradient>
              {route.origin} → {route.destination}
            </PageTitle>
            <PageSubtitle>
              Real road distance & ETA separated transparently from ZepGO AI energy predictions.
            </PageSubtitle>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => navigate('/plan-trip')}
              leftIcon={<ArrowLeft className="w-4 h-4" />}
            >
              Modify Trip
            </Button>
            <Button
              variant="outline"
              size="sm"
              isLoading={savingTrip}
              onClick={() => void handleSaveTripToHistory()}
              leftIcon={<BookmarkPlus className="w-4 h-4" />}
            >
              {tripSavedMsg ? 'Saved to History' : 'Save to History'}
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={() => navigate('/live-journey')}
              rightIcon={<Navigation className="w-4 h-4" />}
            >
              Start Live Navigation
            </Button>
          </div>
        </div>

        {tripSavedMsg && (
          <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-200 flex items-center justify-between">
            <span>{tripSavedMsg}</span>
            <button
              type="button"
              onClick={() => navigate('/history')}
              className="font-bold text-[#22D3EE] hover:underline cursor-pointer"
            >
              View History →
            </button>
          </div>
        )}

        {saveError && (
          <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-200">
            {saveError}
          </div>
        )}

        {/* REAL ROUTE OPTIONS */}
        {alternativeRoutes.length > 0 && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="text-[10px] font-extrabold text-[#22D3EE] uppercase tracking-widest block">
                  GOOGLE ROUTES API + ZEPGO AI RANKING
                </span>
                <h2 className="text-xl font-extrabold text-[#F8FAFC]">
                  Alternative Road Corridors ({alternativeRoutes.length})
                </h2>
              </div>
              <DataSourceBadge category="ai_predicted_data" provider="ZepGO Energy Ranking" compact />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {alternativeRoutes.map((cr, idx) => {
                const isSelected = selectedRouteIndex === idx;
                return (
                  <div
                    key={cr.id}
                    onClick={() => handleSelectAlternative(idx)}
                    className={`cursor-pointer rounded-2xl p-5 transition-all duration-200 flex flex-col justify-between ${
                      isSelected
                        ? 'border-2 border-[#3B82F6] bg-[#172642] shadow-lg'
                        : 'border border-[#233653] bg-[#111D33] hover:border-[#3B82F6]/60'
                    }`}
                  >
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`text-[10px] font-extrabold uppercase px-2.5 py-0.5 rounded-full tracking-wide ${
                            cr.category === 'FASTEST'
                              ? 'bg-[#2563EB]/20 text-[#60A5FA]'
                              : cr.category === 'ENERGY_EFFICIENT'
                                ? 'bg-emerald-500/15 text-emerald-300'
                                : 'bg-cyan-500/15 text-[#22D3EE]'
                          }`}
                        >
                          {cr.category.replace('_', ' ')}
                        </span>
                        {isSelected && (
                          <span className="flex items-center gap-1 text-[11px] font-bold text-emerald-300 bg-emerald-500/15 px-2 py-0.5 rounded-full">
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" /> Selected
                          </span>
                        )}
                      </div>

                      <h4 className="text-sm font-bold text-[#F8FAFC] leading-snug">{cr.name}</h4>

                      <div className="grid grid-cols-2 gap-2 text-xs pt-2 border-t border-[#233653]">
                        <div className="bg-[#0D1528] p-2 rounded-xl border border-[#233653]">
                          <span className="text-[10px] text-[#64748B] block font-semibold uppercase">Google Distance</span>
                          <span className="text-sm font-black text-[#F8FAFC] font-mono">{cr.distanceKm} km</span>
                        </div>
                        <div className="bg-[#0D1528] p-2 rounded-xl border border-[#233653]">
                          <span className="text-[10px] text-[#64748B] block font-semibold uppercase">
                            {cr.hasTrafficData ? 'Traffic ETA' : 'Est. Duration'}
                          </span>
                          <span className="text-sm font-black text-[#F8FAFC] font-mono">{cr.durationText}</span>
                        </div>
                        <div className="bg-[#0D1528] p-2 rounded-xl border border-[#233653]">
                          <span className="text-[10px] text-[#64748B] block font-semibold uppercase">AI Energy</span>
                          <span className="text-sm font-black text-[#3B82F6] font-mono">
                            {cr.predictedEnergyKwh !== undefined ? `${cr.predictedEnergyKwh} kWh` : '--'}
                          </span>
                        </div>
                        <div className="bg-[#0D1528] p-2 rounded-xl border border-[#233653]">
                          <span className="text-[10px] text-[#64748B] block font-semibold uppercase">AI Arrival SOC</span>
                          <span className="text-sm font-black text-emerald-400 font-mono">
                            {cr.predictedArrivalSoc !== undefined ? `${cr.predictedArrivalSoc}%` : '--'}
                          </span>
                        </div>
                      </div>

                      {typeof cr.elevationGainM === 'number' && (
                        <div className="flex items-center justify-between text-[11px] text-[#94A3B8] pt-1">
                          <span className="flex items-center gap-1">
                            <Mountain className="w-3.5 h-3.5 text-[#64748B]" />
                            <span>Elevation (Open-Meteo):</span>
                          </span>
                          <span className="font-bold font-mono text-[#F8FAFC]">
                            +{cr.elevationGainM}m / -{cr.elevationLossM ?? 0}m
                          </span>
                        </div>
                      )}

                      {cr.aiRankingReason && (
                        <p className="text-[11px] text-[#94A3B8] leading-snug">{cr.aiRankingReason}</p>
                      )}
                    </div>

                    <div className="pt-4">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleSelectAlternative(idx);
                        }}
                        className={`w-full py-2 px-3 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                          isSelected
                            ? 'bg-[#2563EB] text-white'
                            : 'bg-[#0D1528] text-[#94A3B8] border border-[#233653] hover:text-[#F8FAFC]'
                        }`}
                      >
                        {isSelected ? '✓ Active Route Selected' : 'Choose This Route'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* JOURNEY ANALYSIS CARD */}
        <Card variant="solid" className="p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#233653] pb-3">
            <div className="flex items-center gap-2">
              <div className="p-2 bg-[#2563EB]/20 text-[#3B82F6] rounded-xl">
                <Compass className="w-5 h-5" />
              </div>
              <div>
                <span className="text-[10px] font-extrabold text-[#94A3B8] uppercase tracking-wider block">
                  AI ENERGY & {reservePercent}% RESERVE ANALYSIS
                </span>
                <h3 className="text-lg font-extrabold text-[#F8FAFC]">Journey Analysis & Charging Decision</h3>
              </div>
            </div>
            <Badge variant={isChargingRequired ? 'warning' : 'success'}>
              {decisionTitle || (isChargingRequired ? 'CHARGING REQUIRED' : 'NO CHARGING REQUIRED')}
            </Badge>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
            <div className="bg-[#0D1528] p-3.5 rounded-xl border border-[#233653] space-y-1">
              <span className="text-[10px] text-[#94A3B8] font-bold block uppercase">User-Entered SOC</span>
              <div className="text-2xl font-black text-[#F8FAFC] font-mono">{startingSOC}%</div>
              <span className="text-[10px] text-[#64748B] font-mono font-bold">{availableEnergyKwh} kWh</span>
            </div>

            <div className="bg-[#0D1528] p-3.5 rounded-xl border border-[#233653] space-y-1">
              <span className="text-[10px] text-[#94A3B8] font-bold block uppercase">Road Distance</span>
              <div className="text-2xl font-black text-[#F8FAFC] font-mono">{route.distanceKm} km</div>
              <span className="text-[10px] text-[#64748B] font-semibold">{route.travelTimeText}</span>
            </div>

            <div className="bg-[#0D1528] p-3.5 rounded-xl border border-[#233653] space-y-1">
              <span className="text-[10px] text-[#94A3B8] font-bold block uppercase">AI Realistic Range</span>
              <div className="text-2xl font-black text-[#22D3EE] font-mono">{realisticRangeKm} km</div>
              <span className="text-[10px] text-[#64748B] font-semibold">Adjusted Model</span>
            </div>

            <div className="bg-[#0D1528] p-3.5 rounded-xl border border-[#233653] space-y-1">
              <span className="text-[10px] text-[#94A3B8] font-bold block uppercase">Safety Reserve</span>
              <div className="text-2xl font-black text-amber-400 font-mono">{reservePercent}%</div>
              <span className="text-[10px] text-[#64748B] font-semibold">Protected Buffer</span>
            </div>

            <div className="bg-[#0D1528] p-3.5 rounded-xl border border-[#233653] space-y-1">
              <span className="text-[10px] text-[#94A3B8] font-bold block uppercase">Safe Reachable Range</span>
              <div className="text-2xl font-black text-emerald-400 font-mono">{safeReachableRangeKm} km</div>
              <span className="text-[10px] text-[#64748B] font-semibold">After Reserve</span>
            </div>
          </div>

          <div
            className={`p-4 rounded-xl border space-y-2.5 ${
              !isChargingRequired
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
                : decision === 'UNSAFE_ACTION_REQUIRED'
                  ? 'bg-red-500/10 border-red-500/30 text-red-200'
                  : 'bg-amber-500/10 border-amber-500/30 text-amber-200'
            }`}
          >
            <div className="flex items-center gap-2 font-extrabold text-base">
              {!isChargingRequired ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-400" />
              ) : (
                <AlertTriangle className="w-5 h-5 text-amber-400" />
              )}
              <span>{decisionTitle}</span>
            </div>
            <p className="text-xs sm:text-sm font-medium leading-relaxed">"{decisionText}"</p>
            <div className="text-[11px] text-[#94A3B8] pt-2 border-t border-white/10 flex flex-wrap gap-x-4 gap-y-1">
              <span>• {reserveReason}</span>
              {isChargingRequired && (
                <span className="text-red-300 font-bold">
                  • Shortfall: {shortfallKm} km (~{kwhNeeded} kWh top-up required)
                </span>
              )}
            </div>
          </div>
        </Card>

        {/* REAL CORRIDOR CHARGER DISCOVERY */}
        <Card variant="solid" className="p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#233653] pb-3">
            <div className="flex items-center gap-2">
              <Zap className="w-5 h-5 text-[#22D3EE]" />
              <h3 className="text-sm font-bold text-[#F8FAFC] uppercase tracking-wider">
                Discovered Corridor Charging Stations
              </h3>
            </div>
            <div className="flex items-center gap-2">
              {chargerProvider && <DataSourceBadge category="live_provider_data" provider={chargerProvider} compact />}
              <Badge variant={isChargingRequired ? 'warning' : 'success'}>
                {isChargingRequired ? 'Charging Recommended' : 'Direct Route Feasible'}
              </Badge>
            </div>
          </div>

          {primaryCharger ? (
            <div className="space-y-3">
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 bg-[#0D1528] p-4 rounded-2xl border border-[#233653]">
                <div className="space-y-1">
                  <span className="text-[10px] font-bold text-[#22D3EE] uppercase tracking-wider block">
                    Nearest Discovered Corridor Station
                  </span>
                  <h4 className="text-base font-extrabold text-[#F8FAFC]">{primaryCharger.name}</h4>
                  <p className="text-xs text-[#94A3B8] font-medium">
                    {primaryCharger.locationName} •{' '}
                    {primaryCharger.chargingSpeed ? `${primaryCharger.chargingSpeed} kW` : 'Power Unknown'} (
                    {primaryCharger.connector}) •{' '}
                    {primaryCharger.isAvailabilityVerified && primaryCharger.freePorts !== null
                      ? `${primaryCharger.freePorts}/${primaryCharger.ports} Free`
                      : 'Availability Unknown'}
                  </p>
                </div>

                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => navigate('/backup-charger')}
                  rightIcon={<ChevronRight className="w-4 h-4" />}
                >
                  Backup Failover Plan
                </Button>
              </div>

              {backupAnalysis && backupCharger && (
                <div className="flex flex-wrap items-center justify-between text-xs text-[#94A3B8] bg-[#0D1528] p-3 rounded-xl border border-[#233653] gap-2">
                  <span className="flex items-center gap-1.5 text-[#F8FAFC] font-semibold">
                    <ShieldCheck className="w-4 h-4 text-emerald-400" />
                    <span>Backup ({backupCharger.name}) Failover Reachability:</span>
                  </span>
                  <span className={`font-black font-mono ${backupAnalysis.isBackupReachable ? 'text-emerald-400' : 'text-red-400'}`}>
                    {backupAnalysis.statusText} ({backupAnalysis.backupArrivalSOCIfPrimaryFails}% Failover SOC)
                  </span>
                </div>
              )}
            </div>
          ) : (
            <div className="p-4 bg-[#0D1528] border border-[#233653] rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <p className="text-xs text-[#94A3B8] font-medium">
                {corridorChargers.length === 0
                  ? 'No corridor chargers loaded yet for this route midpoint — browse nearby charging stations to search manually.'
                  : 'Chargers loaded.'}
              </p>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => navigate('/chargers')}
                leftIcon={<Sparkles className="w-4 h-4 text-[#22D3EE]" />}
              >
                Open Charger Discovery
              </Button>
            </div>
          )}
        </Card>

        {/* INTERACTIVE MAP & SUMMARY */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 space-y-6">
            <RouteMap
              origin={
                route.originCoords
                  ? { lat: route.originCoords.lat, lng: route.originCoords.lng, label: route.origin }
                  : null
              }
              destination={
                route.destinationCoords
                  ? { lat: route.destinationCoords.lat, lng: route.destinationCoords.lng, label: route.destination }
                  : null
              }
              gpsPosition={reading ? { lat: reading.lat, lng: reading.lng, accuracyMeters: reading.accuracyMeters } : null}
              routes={alternativeRoutes}
              activeRouteId={activeAltRoute?.id}
              routePath={route.path}
              chargers={corridorChargers}
              primaryChargerId={primaryCharger?.id}
              backupChargerId={backupCharger?.id}
              distanceKm={route.distanceKm}
              travelTimeText={route.travelTimeText}
              hasTrafficData={route.hasTrafficData}
              routeProvider={route.routeProvider}
              heightClassName="h-80"
            />

            <Card variant="solid" className="space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#94A3B8] flex items-center gap-2 border-b border-[#233653] pb-2.5">
                <Activity className="w-4 h-4 text-[#3B82F6]" />
                <span>Environmental Condition Impact Breakdown</span>
              </h3>

              <div className="grid grid-cols-3 gap-3">
                <div className="bg-[#0D1528] p-3 rounded-xl border border-[#233653] space-y-1">
                  <span className="text-[10px] text-[#64748B] font-bold uppercase block">Traffic Impact</span>
                  <div className="text-sm font-black text-amber-400 font-mono">
                    {trafficImpactPercent > 0 ? `+${trafficImpactPercent}%` : '0% (Baseline)'}
                  </div>
                  <span className="text-[10px] text-[#94A3B8] capitalize font-medium">{conditions.traffic}</span>
                </div>

                <div className="bg-[#0D1528] p-3 rounded-xl border border-[#233653] space-y-1">
                  <span className="text-[10px] text-[#64748B] font-bold uppercase block">Weather Impact</span>
                  <div className="text-sm font-black text-[#3B82F6] font-mono">
                    {weatherImpactPercent > 0 ? `+${weatherImpactPercent}%` : '0% (Baseline)'}
                  </div>
                  <span className="text-[10px] text-[#94A3B8] capitalize font-medium">{conditions.weather}</span>
                </div>

                <div className="bg-[#0D1528] p-3 rounded-xl border border-[#233653] space-y-1">
                  <span className="text-[10px] text-[#64748B] font-bold uppercase block">Terrain Impact</span>
                  <div className="text-sm font-black text-red-400 font-mono">
                    {roadImpactPercent > 0 ? `+${roadImpactPercent}%` : '0% (Baseline)'}
                  </div>
                  <span className="text-[10px] text-[#94A3B8] capitalize font-medium">{conditions.road}</span>
                </div>
              </div>
            </Card>

            <Card variant="solid" className="space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#94A3B8] flex items-center gap-2 border-b border-[#233653] pb-2.5">
                <Sliders className="w-4 h-4 text-[#22D3EE]" />
                <span>AI Range Uncertainty Model</span>
              </h3>

              <div className="grid grid-cols-3 gap-3">
                <div className="bg-emerald-500/10 p-3 rounded-xl border border-emerald-500/30 text-center space-y-1">
                  <span className="text-[10px] text-emerald-300 font-bold uppercase block">Best Case</span>
                  <div className="text-xl font-black text-[#F8FAFC] font-mono">{rangeUncertainty.bestCaseKm} km</div>
                </div>
                <div className="bg-[#2563EB]/15 p-3 rounded-xl border border-[#3B82F6]/30 text-center space-y-1">
                  <span className="text-[10px] text-[#60A5FA] font-bold uppercase block">Expected</span>
                  <div className="text-xl font-black text-[#F8FAFC] font-mono">{rangeUncertainty.expectedKm} km</div>
                </div>
                <div className="bg-amber-500/10 p-3 rounded-xl border border-amber-500/30 text-center space-y-1">
                  <span className="text-[10px] text-amber-300 font-bold uppercase block">Conservative</span>
                  <div className="text-xl font-black text-[#F8FAFC] font-mono">{rangeUncertainty.conservativeKm} km</div>
                </div>
              </div>
            </Card>
          </div>

          <div className="lg:col-span-5 space-y-6">
            <Card variant="solid" className="space-y-4">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#94A3B8] flex items-center gap-2 border-b border-[#233653] pb-3">
                <Zap className="w-4 h-4 text-[#22D3EE]" />
                <span>Metrics Summary</span>
              </h3>

              <div className="space-y-2.5 text-xs">
                <div className="flex items-center justify-between bg-[#0D1528] p-3 rounded-xl border border-[#233653]">
                  <span className="text-[#94A3B8] font-medium">Real Road Distance</span>
                  <span className="font-bold text-[#F8FAFC] font-mono">{route.distanceKm} km</span>
                </div>
                <div className="flex items-center justify-between bg-[#0D1528] p-3 rounded-xl border border-[#233653]">
                  <span className="text-[#94A3B8] font-medium">Base Energy Required</span>
                  <span className="font-bold text-[#3B82F6] font-mono">{baseEnergyRequiredKwh} kWh</span>
                </div>
                <div className="flex items-center justify-between bg-[#0D1528] p-3 rounded-xl border border-[#233653]">
                  <span className="text-[#94A3B8] font-medium">Adjusted Energy Required</span>
                  <span className="font-bold text-amber-400 font-mono">{adjustedEnergyRequiredKwh} kWh</span>
                </div>
                <div className="flex items-center justify-between bg-[#0D1528] p-3 rounded-xl border border-[#233653]">
                  <span className="text-[#94A3B8] font-medium">User-Entered SOC</span>
                  <span className="font-bold text-[#F8FAFC] font-mono">
                    {startingSOC}% ({availableEnergyKwh} kWh)
                  </span>
                </div>
                <div className="flex items-center justify-between bg-[#0D1528] p-3 rounded-xl border border-[#233653]">
                  <span className="text-[#94A3B8] font-medium">AI Expected Arrival SOC</span>
                  <span className={`font-black font-mono ${arrivalSOC > reservePercent ? 'text-emerald-400' : 'text-red-400'}`}>
                    {arrivalSOC}%
                  </span>
                </div>
                <div className="flex items-center justify-between bg-[#0D1528] p-3 rounded-xl border border-[#233653]">
                  <span className="text-[#94A3B8] font-medium">Required Safety Reserve</span>
                  <span className="font-bold text-emerald-400 font-mono">
                    {reservePercent}% ({reserveEnergyKwh} kWh)
                  </span>
                </div>
              </div>

              <div className="bg-[#0D1528] p-3 rounded-xl border border-[#233653] flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Car className="w-4 h-4 text-[#3B82F6]" />
                  <div>
                    <span className="text-xs font-bold text-[#F8FAFC] block">
                      {vehicleSnapshot.brand} {vehicleSnapshot.model}
                    </span>
                    <span className="text-[10px] text-[#94A3B8] font-mono">
                      {vehicleSnapshot.batteryCapacity} kWh • {vehicleSnapshot.efficiency} Wh/km
                    </span>
                  </div>
                </div>
                <Badge variant={activeVehicle ? 'success' : 'neutral'}>
                  {activeVehicle ? 'Saved EV' : 'Manual Spec'}
                </Badge>
              </div>

              <div className="space-y-2 pt-2">
                <Button
                  variant="primary"
                  fullWidth
                  size="lg"
                  onClick={() => navigate('/live-journey')}
                  rightIcon={<Navigation className="w-4 h-4" />}
                >
                  Start Live Turn-by-Turn Navigation
                </Button>

                <Button
                  variant="secondary"
                  fullWidth
                  size="md"
                  onClick={() => navigate('/plan-trip')}
                  leftIcon={<ArrowLeft className="w-4 h-4" />}
                >
                  Modify Parameters
                </Button>
              </div>
            </Card>
          </div>
        </div>
      </div>
    </AppLayout>
  );
};

export default RouteResultPage;

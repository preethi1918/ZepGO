import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  MapPin,
  Navigation,
  Battery,
  Car,
  Zap,
  Compass,
  ShieldAlert,
  RefreshCw,
  Sliders,
  CheckCircle2,
  AlertTriangle,
  Flame,
  CloudRain,
  Mountain,
  History,
  BarChart3,
  LifeBuoy,
  Sparkles,
  ExternalLink,
  Plus,
} from 'lucide-react';
import { AppLayout } from '../layouts/AppLayout';
import { RouteMap } from '../components/dashboard/RouteMap';
import { FeatureCard } from '../components/dashboard/FeatureCard';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Badge } from '../components/ui/Badge';
import { DataSourceBadge } from '../components/ui/DataSourceBadge';
import { LocationInput } from '../components/LocationInput';
import { storage, EV_PRESET_TEMPLATES } from '../utils/storage';
import { calculateDynamicJourneyDecision, calculateTripPlan } from '../utils/batteryEngine';
import { findRoute } from '../data/mockRoutes';
import { useAuth } from '../context/AuthContext';
import { useLocationContext } from '../context/LocationContext';
import {
  fetchLiveWeatherForPoint,
  useEvChargerDiscovery,
  useGeocodingService,
  useRouteCalculationService,
} from '../services/mapsService';
import type { DynamicDecisionResult } from '../utils/batteryEngine';
import type {
  Charger,
  GeoLocationPoint,
  LiveRouteOption,
  RoadCondition,
  TrafficCondition,
  TripCalculationResult,
  WeatherCondition,
} from '../types';

export const HomePage: React.FC = () => {
  const navigate = useNavigate();
  const { activeVehicle, safetyReserve } = useAuth();
  const {
    reading,
    gpsStatus,
    gpsError,
    isLowAccuracy,
    requestCurrentPosition,
    originPoint,
    setOriginPoint,
    destinationPoint,
    setDestinationPoint,
  } = useLocationContext();

  const { geocodeAddress, reverseGeocode } = useGeocodingService();
  const { computeRealRoutes } = useRouteCalculationService();
  const { discoverChargers } = useEvChargerDiscovery();

  const [hasPlannedJourney, setHasPlannedJourney] = useState<boolean>(false);
  const [isAnalyzing, setIsAnalyzing] = useState<boolean>(false);
  const [gpsLoading, setGpsLoading] = useState<boolean>(false);
  const [pickTarget, setPickTarget] = useState<'origin' | 'destination' | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [liveWeatherSummary, setLiveWeatherSummary] = useState<string | null>(null);

  const [origin, setOrigin] = useState<string>(() => originPoint?.address || originPoint?.label || '');
  const [destination, setDestination] = useState<string>(() => destinationPoint?.address || destinationPoint?.label || '');
  const [viaStop, setViaStop] = useState<string>('');
  const [stopPoint, setStopPoint] = useState<GeoLocationPoint | null>(null);

  // Synced from user's isolated activeVehicle when present, otherwise manual custom calculation inputs
  const [batterySoc, setBatterySoc] = useState<number>(() => activeVehicle?.soc ?? 70);
  const [socIsSimulatedPreset, setSocIsSimulatedPreset] = useState<boolean>(false);
  const [vehicleModel, setVehicleModel] = useState<string>(() =>
    activeVehicle ? `${activeVehicle.brand} ${activeVehicle.model}`.trim() : 'Custom EV Spec'
  );
  const [batteryCapacity, setBatteryCapacity] = useState<number>(() => activeVehicle?.batteryCapacity ?? 40.5);
  const [baseEfficiency, setBaseEfficiency] = useState<number>(() => activeVehicle?.efficiency ?? 150);
  const [connectorType, setConnectorType] = useState<string>(() => activeVehicle?.connectorType ?? 'CCS2');

  const [trafficCondition, setTrafficCondition] = useState<TrafficCondition>('normal');
  const [weatherCondition, setWeatherCondition] = useState<WeatherCondition>('clear');
  const [roadCondition, setRoadCondition] = useState<RoadCondition>('good');

  const [plannedResult, setPlannedResult] = useState<TripCalculationResult | null>(null);
  const [computedRoutes, setComputedRoutes] = useState<LiveRouteOption[]>([]);
  const [discoveredChargers, setDiscoveredChargers] = useState<Charger[]>([]);
  const [chargerProvider, setChargerProvider] = useState<string>('');
  const [isSimulatedFallbackRun, setIsSimulatedFallbackRun] = useState<boolean>(false);

  useEffect(() => {
    if (activeVehicle) {
      setVehicleModel(`${activeVehicle.brand} ${activeVehicle.model}`.trim());
      setBatteryCapacity(activeVehicle.batteryCapacity);
      setBatterySoc(activeVehicle.soc);
      setConnectorType(activeVehicle.connectorType);
      setBaseEfficiency(activeVehicle.efficiency);
    }
  }, [activeVehicle]);

  const activeDistanceKm = plannedResult?.route.distanceKm ?? 0;

  const dynamicResult: DynamicDecisionResult = calculateDynamicJourneyDecision(
    batteryCapacity,
    batterySoc,
    activeDistanceKm > 0 ? activeDistanceKm : 100,
    baseEfficiency,
    trafficCondition,
    weatherCondition,
    roadCondition,
    safetyReserve
  );

  const handleUseCurrentLocation = async () => {
    setGpsLoading(true);
    setErrorMsg(null);
    const fix = await requestCurrentPosition();
    if (fix) {
      const resolved = await reverseGeocode(fix.lat, fix.lng);
      const point: GeoLocationPoint = {
        ...resolved,
        source: 'gps',
        accuracyMeters: fix.accuracyMeters,
      };
      setOriginPoint(point);
      setOrigin(point.address || point.label);

      const wx = await fetchLiveWeatherForPoint(fix.lat, fix.lng);
      if (wx) {
        if (wx.rainfall_mm_hr >= 7.5) setWeatherCondition('rain');
        else if (wx.temperature_c >= 38 || wx.temperature_c <= 5) setWeatherCondition('extreme');
        else setWeatherCondition('clear');
        setLiveWeatherSummary(
          `${wx.condition_label}, ${wx.temperature_c}°C, Wind ${wx.wind_speed_kmh} km/h (Open-Meteo)`
        );
      }
    }
    setGpsLoading(false);
  };

  const handleMapClick = async (coords: { lat: number; lng: number }) => {
    if (!pickTarget) return;
    const resolved = await reverseGeocode(coords.lat, coords.lng);
    const pt: GeoLocationPoint = {
      ...resolved,
      source: 'manual_coords',
    };
    if (pickTarget === 'origin') {
      setOriginPoint(pt);
      setOrigin(pt.address || pt.label);
    } else {
      setDestinationPoint(pt);
      setDestination(pt.address || pt.label);
    }
    setPickTarget(null);
  };

  const handlePlanJourney = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!origin.trim() || !destination.trim()) {
      setErrorMsg('Please enter or select both an Origin and Destination.');
      return;
    }

    setIsAnalyzing(true);
    setErrorMsg(null);
    setIsSimulatedFallbackRun(false);

    try {
      const resolvedOrigin = originPoint || (await geocodeAddress(origin));
      const resolvedDest = destinationPoint || (await geocodeAddress(destination));

      if (!resolvedOrigin) {
        setErrorMsg(`Unable to find coordinates for "${origin}". Choose a place from suggestions or click "Use My GPS".`);
        setIsAnalyzing(false);
        return;
      }
      if (!resolvedDest) {
        setErrorMsg(`Unable to find coordinates for "${destination}". Choose a place from suggestions or Pick on Map.`);
        setIsAnalyzing(false);
        return;
      }

      setOriginPoint(resolvedOrigin);
      setDestinationPoint(resolvedDest);

      const resolvedStop = viaStop.trim() ? stopPoint || (await geocodeAddress(viaStop)) : null;

      const wx = await fetchLiveWeatherForPoint(resolvedOrigin.lat, resolvedOrigin.lng);
      let effectiveWeather = weatherCondition;
      if (wx) {
        if (wx.rainfall_mm_hr >= 7.5) effectiveWeather = 'rain';
        else if (wx.temperature_c >= 38 || wx.temperature_c <= 5) effectiveWeather = 'extreme';
        setWeatherCondition(effectiveWeather);
        setLiveWeatherSummary(
          `${wx.condition_label}, ${wx.temperature_c}°C, Wind ${wx.wind_speed_kmh} km/h (Open-Meteo)`
        );
      }

      const routeRes = await computeRealRoutes({
        origin: { lat: resolvedOrigin.lat, lng: resolvedOrigin.lng },
        destination: { lat: resolvedDest.lat, lng: resolvedDest.lng },
        intermediates: resolvedStop ? [{ lat: resolvedStop.lat, lng: resolvedStop.lng }] : undefined,
        batteryCapacityKwh: batteryCapacity,
        currentSocPercent: batterySoc,
        vehicleEfficiencyKmKwh: baseEfficiency > 0 ? 1000 / baseEfficiency : 6.7,
        temperatureC: wx?.temperature_c,
        trafficFactor:
          trafficCondition === 'congested'
            ? 1.2
            : trafficCondition === 'heavy'
              ? 1.12
              : trafficCondition === 'moderate'
                ? 1.05
                : 1.0,
      });

      if (routeRes.routes.length === 0) {
        setErrorMsg(routeRes.error || 'Google Routes API could not calculate a road route between those points.');
        setIsAnalyzing(false);
        return;
      }

      const primaryRoute = routeRes.routes[0];
      setComputedRoutes(routeRes.routes);

      const tripResult = calculateTripPlan(
        {
          origin: resolvedOrigin.address || resolvedOrigin.label,
          destination: resolvedDest.address || resolvedDest.label,
          distanceKm: primaryRoute.distanceKm,
          travelTimeText: primaryRoute.durationText,
          durationMinutes: primaryRoute.durationMinutes,
          stops: viaStop.trim() ? [viaStop.trim()] : undefined,
          originCoords: { lat: resolvedOrigin.lat, lng: resolvedOrigin.lng },
          destinationCoords: { lat: resolvedDest.lat, lng: resolvedDest.lng },
          path: primaryRoute.path,
          steps: primaryRoute.steps,
          elevationGainM: primaryRoute.elevationGainM,
          elevationLossM: primaryRoute.elevationLossM,
          routeProvider: primaryRoute.provider,
          isLiveRoute: true,
          hasTrafficData: primaryRoute.hasTrafficData,
        },
        'Fastest',
        { traffic: trafficCondition, weather: effectiveWeather, road: roadCondition },
        'Now',
        {
          id: activeVehicle?.id || 'manual_calc',
          brand: activeVehicle?.brand || vehicleModel.split(' ')[0] || 'EV',
          model: activeVehicle?.model || vehicleModel,
          soc: batterySoc,
          batteryCapacity,
          efficiency: baseEfficiency,
          connectorType,
          maxChargingSpeed: activeVehicle?.maxChargingSpeed || 120,
          status: 'Active',
          currentLocation: resolvedOrigin.label,
          vehicleStatus: 'Normal',
        },
        safetyReserve
      );

      tripResult.socSource = socIsSimulatedPreset ? 'simulated_fallback_data' : 'user_entered_data';
      tripResult.alternativeRoutes = routeRes.routes;
      setPlannedResult(tripResult);
      storage.setActiveTrip(tripResult);

      const midPt =
        primaryRoute.path.length > 0
          ? primaryRoute.path[Math.floor(primaryRoute.path.length / 2)]
          : { lat: resolvedDest.lat, lng: resolvedDest.lng };

      const chRes = await discoverChargers({
        center: midPt,
        radiusMeters: 30000,
        routePath: primaryRoute.path,
      });

      setDiscoveredChargers(chRes.chargers);
      setChargerProvider(chRes.provider);
      storage.setDiscoveredChargers(chRes.chargers);
      if (chRes.chargers[0]) storage.setPrimaryCharger(chRes.chargers[0]);
      if (chRes.chargers[1]) storage.setBackupCharger(chRes.chargers[1]);

      setHasPlannedJourney(true);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to calculate journey.');
    } finally {
      setIsAnalyzing(false);
    }
  };

  // Explicit Simulated Offline Scenario Runner (strictly isolated from garage vehicles & trip history)
  const runSimulatedScenario = (scenario: number) => {
    setErrorMsg(null);
    setSocIsSimulatedPreset(true);
    const simOrigin = 'Chennai';
    let simDest = 'Kanchipuram';
    let simDist = 100;
    let simSoc = 90;
    let simTraffic: TrafficCondition = 'normal';
    let simWeather: WeatherCondition = 'clear';

    if (scenario === 2) {
      simDest = 'Vellore';
      simDist = 180;
      simSoc = 55;
      simTraffic = 'heavy';
    } else if (scenario === 3) {
      simDest = 'Tirupati';
      simDist = 150;
      simSoc = 25;
      simTraffic = 'heavy';
      simWeather = 'rain';
    } else if (scenario === 4) {
      simDest = 'Tambaram';
      simDist = 25;
      simSoc = 30;
    }

    setOrigin(simOrigin);
    setDestination(simDest);
    setOriginPoint(null);
    setDestinationPoint(null);
    setBatterySoc(simSoc);
    setTrafficCondition(simTraffic);
    setWeatherCondition(simWeather);
    setRoadCondition('good');

    const fallbackRoute = { ...findRoute(simOrigin, simDest, viaStop), distanceKm: simDist, isLiveRoute: false };
    const simResult = calculateTripPlan(
      fallbackRoute,
      'Fastest',
      { traffic: simTraffic, weather: simWeather, road: 'good' },
      'Simulated Demo',
      {
        id: 'sim_veh',
        brand: activeVehicle?.brand || 'Simulated',
        model: activeVehicle?.model || vehicleModel,
        soc: simSoc,
        batteryCapacity,
        efficiency: baseEfficiency,
        connectorType,
        maxChargingSpeed: 120,
        status: 'Active',
        currentLocation: simOrigin,
        vehicleStatus: 'Normal',
      },
      safetyReserve
    );
    simResult.socSource = 'simulated_fallback_data';
    setPlannedResult(simResult);
    setComputedRoutes([]);
    setDiscoveredChargers([]);
    setChargerProvider('None (Offline Demo Preset)');
    setIsSimulatedFallbackRun(true);
    storage.setSimulatedTripPreview(simResult);
    storage.setActiveTrip(simResult);
    setHasPlannedJourney(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <AppLayout>
      <div className="space-y-6 max-w-7xl mx-auto py-2">
        {!hasPlannedJourney ? (
          <div className="space-y-6">
            {/* TOP VEHICLE & GPS TELEMETRY BANNER */}
            <div className="bg-[#111D33] border border-[#233653] rounded-2xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-3 text-[#F8FAFC]">
                <span className="p-2 rounded-xl bg-[#2563EB]/20 border border-[#3B82F6]/30 text-[#3B82F6] shrink-0">
                  <Zap className="w-4 h-4" />
                </span>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  {activeVehicle ? (
                    <span>
                      Saved EV: <strong className="text-[#F8FAFC]">{activeVehicle.brand} {activeVehicle.model}</strong>{' '}
                      <span className="text-[#94A3B8] font-mono">({activeVehicle.batteryCapacity} kWh)</span>
                    </span>
                  ) : (
                    <span className="text-amber-300 font-semibold">
                      No saved EV in your garage yet — using manual spec inputs below
                    </span>
                  )}
                  <span className="text-[#475569]">•</span>
                  <span className="text-[#94A3B8]">
                    User-Entered SOC: <strong className="text-[#22D3EE] font-mono">{batterySoc}%</strong>
                  </span>
                  <span className="text-[#475569]">•</span>
                  <span className="text-[#94A3B8]">
                    Safety Reserve: <strong className="text-emerald-400 font-mono">{safetyReserve}%</strong>
                  </span>
                  <span className="text-[#475569]">•</span>
                  <span className="text-[#94A3B8]">
                    GPS:{' '}
                    {reading ? (
                      <strong className="text-emerald-400 font-mono">
                        {reading.lat.toFixed(4)}, {reading.lng.toFixed(4)}
                      </strong>
                    ) : (
                      <strong className="text-[#F8FAFC]">{gpsStatus}</strong>
                    )}
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {!activeVehicle && (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => navigate('/garage')}
                    leftIcon={<Plus className="w-3.5 h-3.5" />}
                  >
                    Add My EV
                  </Button>
                )}
                <DataSourceBadge category="live_provider_data" provider="Google Maps + Open-Meteo" compact />
              </div>
            </div>

            {/* QUICK ACTIONS BAR */}
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
              {[
                { path: '/plan-trip', label: 'Plan Trip', icon: <MapPin className="w-5 h-5 text-[#3B82F6]" /> },
                { path: '/chargers', label: 'Find Chargers', icon: <Zap className="w-5 h-5 text-[#22D3EE]" /> },
                { path: '/live-journey', label: 'Live GPS Nav', icon: <Navigation className="w-5 h-5 text-emerald-400" /> },
                { path: '/charging-session', label: 'Charge Session', icon: <Battery className="w-5 h-5 text-amber-400" /> },
                { path: '/history', label: 'Trip History', icon: <History className="w-5 h-5 text-[#94A3B8]" /> },
                { path: '/analytics', label: 'Analytics', icon: <BarChart3 className="w-5 h-5 text-indigo-400" /> },
              ].map((item) => (
                <button
                  key={item.path}
                  type="button"
                  onClick={() => navigate(item.path)}
                  className="p-3 bg-[#111D33] hover:bg-[#172642] rounded-2xl border border-[#233653] hover:border-[#3B82F6]/60 text-center transition-all group cursor-pointer"
                >
                  <div className="mx-auto mb-1.5 flex justify-center group-hover:scale-110 transition-transform">
                    {item.icon}
                  </div>
                  <span className="text-xs font-bold text-[#F8FAFC] block">{item.label}</span>
                </button>
              ))}
              <button
                type="button"
                onClick={() => navigate('/assistance')}
                className="p-3 bg-red-500/10 hover:bg-red-500/20 rounded-2xl border border-red-500/30 text-center transition-all group cursor-pointer"
              >
                <LifeBuoy className="w-5 h-5 text-red-400 mx-auto mb-1.5 group-hover:scale-110 transition-transform" />
                <span className="text-xs font-bold text-red-300 block">SOS Help</span>
              </button>
            </div>

            {/* HERO HEADER */}
            <div className="text-center max-w-3xl mx-auto space-y-3 pt-1">
              <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-[#111D33] border border-[#233653] text-[#22D3EE] text-xs font-semibold">
                <Sparkles className="w-3.5 h-3.5" />
                <span>Real-World GPS, Google Routes & Open-Meteo EV Intelligence</span>
              </div>
              <h1 className="text-3xl sm:text-4xl font-extrabold text-[#F8FAFC] tracking-tight">
                Plan Your Real EV Journey
              </h1>
              <p className="text-sm sm:text-base text-[#94A3B8] leading-relaxed max-w-2xl mx-auto">
                Uses live browser GPS, Google Maps road networks, real elevation & weather, and your {safetyReserve}% safety reserve.
              </p>
            </div>

            {(gpsError || isLowAccuracy) && (
              <div
                role="status"
                className="max-w-4xl mx-auto p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200 flex items-start gap-2.5"
              >
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <div>
                  <strong className="block">
                    {gpsError ? `Location Access Issue (${gpsStatus})` : 'Low GPS Accuracy'}
                  </strong>
                  <span>
                    {gpsError ||
                      `GPS accuracy is ±${reading?.accuracyMeters}m. You can still type an address or click "Pick on Map".`}
                  </span>
                </div>
              </div>
            )}

            {/* MAIN TRIP FORM + INTERACTIVE MAP */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start max-w-6xl mx-auto">
              <Card variant="solid" className="lg:col-span-7 p-6 space-y-5">
                <form onSubmit={(e) => void handlePlanJourney(e)} className="space-y-5">
                  {errorMsg && (
                    <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs font-semibold text-red-200">
                      {errorMsg}
                    </div>
                  )}

                  <LocationInput
                    label="1. Starting Point (GPS, Search, or Map Pin)"
                    isOrigin
                    value={origin}
                    onChange={(e) => {
                      setOrigin(e.target.value);
                      setOriginPoint(null);
                    }}
                    onSelectLocation={(pt) => {
                      setOriginPoint(pt);
                      setSocIsSimulatedPreset(false);
                    }}
                    onUseGps={() => void handleUseCurrentLocation()}
                    gpsLoading={gpsLoading}
                    onPickOnMap={() => setPickTarget(pickTarget === 'origin' ? null : 'origin')}
                    activePoint={originPoint}
                    biasCenter={reading ? { lat: reading.lat, lng: reading.lng } : null}
                    placeholder="Search city/address, enter lat,lng, or click Use My GPS"
                    required
                  />

                  <LocationInput
                    label="2. Destination (Search or Map Pin)"
                    isOrigin={false}
                    value={destination}
                    onChange={(e) => {
                      setDestination(e.target.value);
                      setDestinationPoint(null);
                    }}
                    onSelectLocation={(pt) => setDestinationPoint(pt)}
                    onPickOnMap={() => setPickTarget(pickTarget === 'destination' ? null : 'destination')}
                    activePoint={destinationPoint}
                    biasCenter={originPoint ? { lat: originPoint.lat, lng: originPoint.lng } : null}
                    placeholder="Search destination city, highway plaza, or address"
                    required
                  />

                  <LocationInput
                    label="3. Optional Waypoint Stop"
                    isOrigin={false}
                    value={viaStop}
                    onChange={(e) => {
                      setViaStop(e.target.value);
                      setStopPoint(null);
                    }}
                    onSelectLocation={(pt) => setStopPoint(pt)}
                    activePoint={stopPoint}
                    biasCenter={originPoint ? { lat: originPoint.lat, lng: originPoint.lng } : null}
                    placeholder="Optional intermediate town or stop"
                  />

                  {/* BATTERY SOC (USER-ENTERED) */}
                  <div className="space-y-2.5 p-4 bg-[#0D1528] rounded-xl border border-[#233653]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label htmlFor="home-soc-slider" className="text-xs font-bold text-[#94A3B8] uppercase tracking-wider flex items-center gap-1.5">
                        <Battery className="w-4 h-4 text-[#22D3EE]" />
                        <span>4. Current Battery SOC</span>
                      </label>
                      <div className="flex items-center gap-2">
                        <DataSourceBadge
                          category={socIsSimulatedPreset ? 'simulated_fallback_data' : 'user_entered_data'}
                          provider={socIsSimulatedPreset ? 'Preset Demo' : 'Manual Input'}
                          compact
                        />
                        <span className="text-sm font-black text-[#22D3EE] font-mono bg-[#111D33] px-2.5 py-0.5 rounded-lg border border-[#233653]">
                          {batterySoc}% ({dynamicResult.batteryEnergyKwh} kWh)
                        </span>
                      </div>
                    </div>

                    <input
                      id="home-soc-slider"
                      type="range"
                      min="5"
                      max="100"
                      step="1"
                      value={batterySoc}
                      onChange={(e) => {
                        setBatterySoc(Number(e.target.value));
                        setSocIsSimulatedPreset(false);
                      }}
                      className="w-full accent-[#3B82F6] cursor-pointer h-2 bg-[#172642] rounded-lg"
                    />
                    <p className="text-[11px] text-[#64748B]">
                      No direct OBD/BMS hardware link is attached; enter your dashboard SOC manually.
                    </p>
                  </div>

                  {/* VEHICLE CALCULATION SPECS */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                    <div className="space-y-1">
                      <label htmlFor="home-veh-select" className="text-[11px] font-semibold text-[#94A3B8] flex items-center gap-1">
                        <Car className="w-3.5 h-3.5 text-[#3B82F6]" />
                        <span>Vehicle Preset / Profile</span>
                      </label>
                      <select
                        id="home-veh-select"
                        value={vehicleModel}
                        onChange={(e) => {
                          const val = e.target.value;
                          setVehicleModel(val);
                          const matched = EV_PRESET_TEMPLATES.find((p) => `${p.brand} ${p.model}` === val);
                          if (matched) {
                            setBatteryCapacity(matched.batteryCapacity);
                            setBaseEfficiency(matched.efficiency);
                            setConnectorType(matched.connectorType);
                          }
                        }}
                        className="w-full bg-[#0D1528] p-2.5 rounded-xl border border-[#233653] font-semibold text-[#F8FAFC] outline-none focus:border-[#3B82F6]"
                      >
                        {activeVehicle && (
                          <option value={`${activeVehicle.brand} ${activeVehicle.model}`.trim()}>
                            Saved: {activeVehicle.brand} {activeVehicle.model} ({activeVehicle.batteryCapacity} kWh)
                          </option>
                        )}
                        <option value="Custom EV Spec">Custom EV Spec</option>
                        {EV_PRESET_TEMPLATES.map((p) => (
                          <option key={`${p.brand}-${p.model}`} value={`${p.brand} ${p.model}`}>
                            Preset: {p.brand} {p.model} ({p.batteryCapacity} kWh)
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label htmlFor="home-cap-input" className="text-[11px] font-semibold text-[#94A3B8] block">
                        Usable Pack (kWh)
                      </label>
                      <input
                        id="home-cap-input"
                        type="number"
                        step="0.1"
                        min="10"
                        max="200"
                        value={batteryCapacity}
                        onChange={(e) => setBatteryCapacity(Number(e.target.value))}
                        className="w-full bg-[#0D1528] p-2.5 rounded-xl border border-[#233653] font-bold font-mono text-[#22D3EE] outline-none focus:border-[#3B82F6]"
                      />
                    </div>

                    <div className="space-y-1">
                      <label htmlFor="home-conn-select" className="text-[11px] font-semibold text-[#94A3B8] block">
                        Connector Type
                      </label>
                      <select
                        id="home-conn-select"
                        value={connectorType}
                        onChange={(e) => setConnectorType(e.target.value)}
                        className="w-full bg-[#0D1528] p-2.5 rounded-xl border border-[#233653] font-semibold text-[#F8FAFC] outline-none focus:border-[#3B82F6]"
                      >
                        <option value="CCS2">CCS2 Fast Charge</option>
                        <option value="Type 2">Type 2 AC</option>
                        <option value="GB/T">GB/T</option>
                        <option value="CHAdeMO">CHAdeMO</option>
                      </select>
                    </div>
                  </div>

                  {/* CONDITIONS */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3 bg-[#0D1528] rounded-xl border border-[#233653] text-xs">
                    <div className="space-y-1">
                      <label className="text-[11px] font-bold text-[#94A3B8] flex items-center gap-1">
                        <Flame className="w-3.5 h-3.5 text-amber-400" />
                        <span>Traffic Override</span>
                      </label>
                      <select
                        value={trafficCondition}
                        onChange={(e) => setTrafficCondition(e.target.value as TrafficCondition)}
                        className="w-full bg-[#111D33] p-2 rounded-lg border border-[#233653] font-semibold text-[#F8FAFC]"
                      >
                        <option value="normal">Live Google Traffic Baseline</option>
                        <option value="moderate">Moderate (+5%)</option>
                        <option value="heavy">Heavy (+10%)</option>
                        <option value="congested">Congested (+15%)</option>
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label className="text-[11px] font-bold text-[#94A3B8] flex items-center gap-1">
                        <CloudRain className="w-3.5 h-3.5 text-[#3B82F6]" />
                        <span>Weather</span>
                      </label>
                      <select
                        value={weatherCondition}
                        onChange={(e) => setWeatherCondition(e.target.value as WeatherCondition)}
                        className="w-full bg-[#111D33] p-2 rounded-lg border border-[#233653] font-semibold text-[#F8FAFC]"
                      >
                        <option value="clear">Auto-Sync Live Weather / Clear</option>
                        <option value="rain">Rain (+8%)</option>
                        <option value="extreme">Extreme (+15%)</option>
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label className="text-[11px] font-bold text-[#94A3B8] flex items-center gap-1">
                        <Mountain className="w-3.5 h-3.5 text-emerald-400" />
                        <span>Surface</span>
                      </label>
                      <select
                        value={roadCondition}
                        onChange={(e) => setRoadCondition(e.target.value as RoadCondition)}
                        className="w-full bg-[#111D33] p-2 rounded-lg border border-[#233653] font-semibold text-[#F8FAFC]"
                      >
                        <option value="good">Paved Highway</option>
                        <option value="congested">Slow Urban Road</option>
                        <option value="poor">Rough / Steep (+6%)</option>
                      </select>
                    </div>
                  </div>

                  {liveWeatherSummary && (
                    <div className="text-[11px] font-semibold text-emerald-200 bg-emerald-500/10 border border-emerald-500/30 px-3 py-2 rounded-xl flex items-center justify-between">
                      <span>{liveWeatherSummary}</span>
                      <DataSourceBadge category="live_provider_data" provider="Open-Meteo" compact />
                    </div>
                  )}

                  <Button
                    type="submit"
                    variant="primary"
                    fullWidth
                    size="lg"
                    disabled={isAnalyzing}
                    leftIcon={isAnalyzing ? <RefreshCw className="w-5 h-5 animate-spin" /> : <Zap className="w-5 h-5 fill-white" />}
                  >
                    {isAnalyzing ? 'Computing Real Road Route & Range...' : 'Calculate Real Route & EV Range'}
                  </Button>
                </form>
              </Card>

              {/* RIGHT: INTERACTIVE GOOGLE MAP + SIMULATED DEMO PRESETS */}
              <div className="lg:col-span-5 space-y-4">
                <RouteMap
                  origin={originPoint}
                  destination={destinationPoint}
                  gpsPosition={reading ? { lat: reading.lat, lng: reading.lng, accuracyMeters: reading.accuracyMeters } : null}
                  routes={computedRoutes}
                  chargers={discoveredChargers}
                  onMapClick={(c) => void handleMapClick(c)}
                  pickModeLabel={
                    pickTarget === 'origin'
                      ? 'Click map to set Starting Point'
                      : pickTarget === 'destination'
                        ? 'Click map to set Destination'
                        : null
                  }
                  heightClassName="h-80"
                />

                <Card variant="solid" className="p-4 border-amber-500/30 bg-amber-500/5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-extrabold uppercase tracking-wider text-amber-300">
                      Offline Demo Scenarios (Simulated Only)
                    </span>
                    <DataSourceBadge category="simulated_fallback_data" provider="Isolated Test Matrix" compact />
                  </div>
                  <p className="text-[11px] text-[#94A3B8]">
                    Strictly simulated fallback values to preview reserve thresholds without modifying your saved garage.
                  </p>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <button
                      type="button"
                      onClick={() => runSimulatedScenario(1)}
                      className="p-2.5 rounded-xl bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/30 text-left font-bold cursor-pointer"
                    >
                      <span className="block text-emerald-300">90% SOC • 100 km</span>
                      <span className="text-[10px] text-[#94A3B8] font-medium">Simulated No-Charge Test</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => runSimulatedScenario(2)}
                      className="p-2.5 rounded-xl bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/30 text-left font-bold cursor-pointer"
                    >
                      <span className="block text-amber-300">55% SOC • 180 km</span>
                      <span className="text-[10px] text-[#94A3B8] font-medium">Simulated Stop Required</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => runSimulatedScenario(3)}
                      className="p-2.5 rounded-xl bg-red-500/10 hover:bg-red-500/20 border border-red-500/30 text-left font-bold cursor-pointer"
                    >
                      <span className="block text-red-300">25% SOC • 150 km</span>
                      <span className="text-[10px] text-[#94A3B8] font-medium">Simulated Critical Reserve</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => runSimulatedScenario(4)}
                      className="p-2.5 rounded-xl bg-[#0D1528] hover:bg-[#172642] border border-[#233653] text-left font-bold cursor-pointer"
                    >
                      <span className="block text-[#F8FAFC]">30% SOC • 25 km</span>
                      <span className="text-[10px] text-[#94A3B8] font-medium">Simulated Short City Trip</span>
                    </button>
                  </div>
                </Card>
              </div>
            </div>
          </div>
        ) : (
          /* PLANNED JOURNEY RESULTS VIEW */
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-2xl bg-[#111D33] border border-[#233653]">
              <div className="flex items-center gap-3">
                <div className="p-2.5 bg-[#2563EB]/20 rounded-xl border border-[#3B82F6]/30 text-[#3B82F6]">
                  <Navigation className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2 mb-0.5">
                    <Badge variant={plannedResult?.decision === 'NO_CHARGING_REQUIRED' ? 'success' : 'warning'}>
                      {plannedResult?.decisionTitle || dynamicResult.decisionTitle}
                    </Badge>
                    <DataSourceBadge
                      category={isSimulatedFallbackRun ? 'simulated_fallback_data' : 'live_provider_data'}
                      provider={isSimulatedFallbackRun ? 'Offline Simulation' : plannedResult?.route.routeProvider || 'Google Routes API'}
                      compact
                    />
                    <DataSourceBadge category="ai_predicted_data" provider="ZepGO Range Engine" compact />
                  </div>
                  <h2 className="text-lg font-extrabold text-[#F8FAFC]">
                    {plannedResult?.route.origin || origin} → {plannedResult?.route.destination || destination}
                  </h2>
                  <p className="text-xs text-[#94A3B8] font-medium">
                    {vehicleModel} ({batteryCapacity} kWh) • {isSimulatedFallbackRun ? 'Simulated Starting SOC' : 'User-Entered Starting SOC'}: {batterySoc}% •{' '}
                    Road Distance: {plannedResult?.route.distanceKm ?? activeDistanceKm} km ({plannedResult?.route.travelTimeText})
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => navigate('/live-journey')}
                  leftIcon={<Navigation className="w-4 h-4" />}
                >
                  Start Live GPS Navigation
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setHasPlannedJourney(false)}
                  leftIcon={<Sliders className="w-4 h-4" />}
                >
                  Edit Trip
                </Button>
              </div>
            </div>

            <Card variant="solid" className="p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#233653] pb-3">
                <div className="flex items-center gap-2">
                  <div className="p-2 bg-[#2563EB]/20 text-[#3B82F6] rounded-xl">
                    <Compass className="w-5 h-5" />
                  </div>
                  <div>
                    <span className="text-[10px] font-extrabold text-[#94A3B8] uppercase tracking-wider block">
                      AI ENERGY & RANGE ASSESSMENT ({plannedResult?.reservePercent ?? safetyReserve}% RESERVE PROTECTED)
                    </span>
                    <h3 className="text-lg font-extrabold text-[#F8FAFC]">Journey Analysis</h3>
                  </div>
                </div>
                <Button size="sm" variant="outline" onClick={() => navigate('/route-result')}>
                  Compare Alternative Routes ({computedRoutes.length || 1})
                </Button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
                <div className="bg-[#0D1528] p-3.5 rounded-xl border border-[#233653] space-y-1">
                  <span className="text-[10px] text-[#94A3B8] font-bold block uppercase">Starting Battery</span>
                  <div className="text-2xl font-black text-[#F8FAFC] font-mono">{batterySoc}%</div>
                  <span className="text-[10px] text-[#64748B] font-mono">
                    {isSimulatedFallbackRun ? 'Simulated Preset' : 'User-Entered SOC'}
                  </span>
                </div>

                <div className="bg-[#0D1528] p-3.5 rounded-xl border border-[#233653] space-y-1">
                  <span className="text-[10px] text-[#94A3B8] font-bold block uppercase">Road Distance</span>
                  <div className="text-2xl font-black text-[#F8FAFC] font-mono">
                    {plannedResult?.route.distanceKm ?? activeDistanceKm} km
                  </div>
                  <span className="text-[10px] text-[#64748B] font-semibold">
                    {plannedResult?.route.travelTimeText || 'Estimated'}
                  </span>
                </div>

                <div className="bg-[#0D1528] p-3.5 rounded-xl border border-[#233653] space-y-1">
                  <span className="text-[10px] text-[#94A3B8] font-bold block uppercase">Predicted Arrival SOC</span>
                  <div className="text-2xl font-black text-[#22D3EE] font-mono">{plannedResult?.arrivalSOC ?? '--'}%</div>
                  <span className="text-[10px] text-[#64748B] font-semibold">
                    {plannedResult?.adjustedEnergyRequiredKwh ?? '--'} kWh needed
                  </span>
                </div>

                <div className="bg-[#0D1528] p-3.5 rounded-xl border border-[#233653] space-y-1">
                  <span className="text-[10px] text-[#94A3B8] font-bold block uppercase">Safety Reserve</span>
                  <div className="text-2xl font-black text-amber-400 font-mono">
                    {plannedResult?.reservePercent ?? safetyReserve}%
                  </div>
                  <span className="text-[10px] text-[#64748B] font-semibold">Minimum Buffer</span>
                </div>

                <div className="bg-[#0D1528] p-3.5 rounded-xl border border-[#233653] space-y-1">
                  <span className="text-[10px] text-[#94A3B8] font-bold block uppercase">Safe Reachable</span>
                  <div className="text-2xl font-black text-emerald-400 font-mono">
                    {plannedResult?.safeReachableRangeKm ?? dynamicResult.safeReachableRangeKm} km
                  </div>
                  <span className="text-[10px] text-[#64748B] font-semibold">After Reserve</span>
                </div>
              </div>

              <div
                className={`p-4 rounded-xl border space-y-2 ${
                  plannedResult?.decision === 'NO_CHARGING_REQUIRED'
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
                    : plannedResult?.decision === 'UNSAFE_ACTION_REQUIRED'
                      ? 'bg-red-500/10 border-red-500/30 text-red-200'
                      : 'bg-amber-500/10 border-amber-500/30 text-amber-200'
                }`}
              >
                <div className="flex items-center gap-2 font-extrabold text-base">
                  {plannedResult?.decision === 'NO_CHARGING_REQUIRED' ? (
                    <CheckCircle2 className="w-5 h-5 text-emerald-400" />
                  ) : (
                    <AlertTriangle className="w-5 h-5 text-amber-400" />
                  )}
                  <span>{plannedResult?.decisionTitle}</span>
                </div>
                <p className="text-xs sm:text-sm font-medium leading-relaxed">
                  {plannedResult?.decisionText}
                </p>
              </div>
            </Card>

            {!isSimulatedFallbackRun ? (
              <RouteMap
                origin={originPoint}
                destination={destinationPoint}
                gpsPosition={reading ? { lat: reading.lat, lng: reading.lng, accuracyMeters: reading.accuracyMeters } : null}
                routes={computedRoutes}
                chargers={discoveredChargers}
                primaryChargerId={discoveredChargers[0]?.id}
                backupChargerId={discoveredChargers[1]?.id}
                distanceKm={plannedResult?.route.distanceKm}
                travelTimeText={plannedResult?.route.travelTimeText}
                hasTrafficData={plannedResult?.route.hasTrafficData}
                routeProvider={plannedResult?.route.routeProvider}
              />
            ) : (
              <Card variant="solid" className="p-5 bg-amber-500/10 border-amber-500/30 text-xs text-amber-200">
                <strong>Offline Simulated Demo Mode:</strong> Map routing and live charger queries were skipped because this scenario uses preset simulated distance & battery inputs. Enter real Origin & Destination above to render live Google Maps geometry and EV stations.
              </Card>
            )}

            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-base font-extrabold text-[#F8FAFC] flex items-center gap-2">
                  <Zap className="w-5 h-5 text-[#22D3EE]" />
                  <span>Corridor EV Charging Stations ({discoveredChargers.length})</span>
                </h3>
                <div className="flex items-center gap-2">
                  <DataSourceBadge category="live_provider_data" provider={chargerProvider || 'Places API'} compact />
                  <Button size="sm" variant="outline" onClick={() => navigate('/chargers')}>
                    Explore All Stations
                  </Button>
                </div>
              </div>

              {discoveredChargers.length === 0 ? (
                <Card variant="solid" className="p-5 text-xs text-[#94A3B8] flex items-center justify-between gap-3">
                  <span>
                    {isSimulatedFallbackRun
                      ? 'Offline demo presets do not display simulated charger stalls. Run a real route or visit Find Chargers to query live stations.'
                      : 'No EV charging stations were returned near the midpoint of this corridor by the provider.'}
                  </span>
                  <Button size="sm" variant="secondary" onClick={() => navigate('/chargers')}>
                    Search Chargers
                  </Button>
                </Card>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {discoveredChargers.slice(0, 4).map((ch, idx) => (
                    <Card key={ch.id} variant="solid" className="p-5 space-y-3">
                      <div className="flex items-start justify-between gap-2 border-b border-[#233653] pb-3">
                        <div className="flex items-start gap-2.5">
                          <div className={`p-2 rounded-xl ${idx === 0 ? 'bg-emerald-500/15 text-emerald-400' : 'bg-[#2563EB]/20 text-[#3B82F6]'}`}>
                            {idx === 0 ? <Zap className="w-4 h-4" /> : <ShieldAlert className="w-4 h-4" />}
                          </div>
                          <div>
                            <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#64748B] block">
                              {idx === 0 ? 'NEAREST CORRIDOR OPTION' : idx === 1 ? 'BACKUP OPTION' : 'ALTERNATIVE STATION'}
                            </span>
                            <h4 className="text-sm font-bold text-[#F8FAFC]">{ch.name}</h4>
                            <p className="text-[11px] text-[#94A3B8]">{ch.locationName}</p>
                          </div>
                        </div>
                        <Badge variant={ch.isAvailabilityVerified && ch.availability === 'Available' ? 'success' : 'neutral'}>
                          {ch.isAvailabilityVerified ? `${ch.freePorts}/${ch.ports} Free` : 'Availability Unknown'}
                        </Badge>
                      </div>

                      <div className="grid grid-cols-3 gap-2 text-xs">
                        <div className="bg-[#0D1528] p-2 rounded-xl border border-[#233653]">
                          <span className="text-[10px] text-[#64748B] font-semibold block uppercase">Detour</span>
                          <span className="font-bold text-[#F8FAFC] font-mono">
                            {ch.detourKm !== null && ch.detourKm !== undefined ? `${ch.detourKm} km` : `${ch.distanceKm} km`}
                          </span>
                        </div>
                        <div className="bg-[#0D1528] p-2 rounded-xl border border-[#233653]">
                          <span className="text-[10px] text-[#64748B] font-semibold block uppercase">Power</span>
                          <span className="font-bold text-[#22D3EE] font-mono">
                            {ch.chargingSpeed ? `${ch.chargingSpeed} kW` : 'Unknown'}
                          </span>
                        </div>
                        <div className="bg-[#0D1528] p-2 rounded-xl border border-[#233653]">
                          <span className="text-[10px] text-[#64748B] font-semibold block uppercase">Connectors</span>
                          <span className="font-bold text-[#F8FAFC] truncate block">{ch.connector}</span>
                        </div>
                      </div>

                      <div className="flex items-center justify-between text-[11px] text-[#94A3B8] pt-1">
                        <span>Provider: {ch.provider}</span>
                        <div className="flex items-center gap-3">
                          <button
                            type="button"
                            onClick={() => navigate(`/chargers/${encodeURIComponent(ch.id)}`)}
                            className="font-bold text-[#22D3EE] hover:underline cursor-pointer"
                          >
                            Details
                          </button>
                          {ch.googleMapsUri && (
                            <a
                              href={ch.googleMapsUri}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 font-bold text-[#3B82F6] hover:underline"
                            >
                              Maps <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                        </div>
                      </div>
                    </Card>
                  ))}
                </div>
              )}
            </div>

            <FeatureCard />
          </div>
        )}
      </div>
    </AppLayout>
  );
};

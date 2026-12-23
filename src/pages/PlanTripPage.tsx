import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  MapPin,
  Plus,
  Compass,
  Clock,
  Zap,
  Sliders,
  CloudSun,
  Car,
  ShieldCheck,
  ArrowRight,
  Sparkles,
  Info,
  AlertTriangle,
  Loader2,
} from 'lucide-react';
import { AppLayout } from '../layouts/AppLayout';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Badge } from '../components/ui/Badge';
import { PageTitle, PageSubtitle } from '../components/ui/PageTitle';
import { DataSourceBadge } from '../components/ui/DataSourceBadge';
import { LocationInput } from '../components/LocationInput';
import { RouteMap } from '../components/dashboard/RouteMap';
import { storage } from '../utils/storage';
import { calculateTripPlan } from '../utils/batteryEngine';
import { useAuth } from '../context/AuthContext';
import { useLocationContext } from '../context/LocationContext';
import {
  fetchLiveWeatherForPoint,
  useGeocodingService,
  useRouteCalculationService,
} from '../services/mapsService';
import type {
  TripPreference,
  TrafficCondition,
  WeatherCondition,
  RoadCondition,
  Vehicle,
  GeoLocationPoint,
  LiveRouteOption,
} from '../types';

const FALLBACK_CALC_EV: Vehicle = {
  id: 'manual_calc',
  brand: 'Custom',
  model: 'EV Profile',
  soc: 70,
  batteryCapacity: 40.5,
  efficiency: 150,
  connectorType: 'CCS2',
  maxChargingSpeed: 120,
  status: 'Active',
  currentLocation: 'Manual Input',
  vehicleStatus: 'Normal',
};

export const PlanTripPage: React.FC = () => {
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

  const effectiveVehicle = activeVehicle ?? FALLBACK_CALC_EV;

  const [from, setFrom] = useState(() => originPoint?.address || originPoint?.label || '');
  const [to, setTo] = useState(() => destinationPoint?.address || destinationPoint?.label || '');
  const [batterySoc, setBatterySoc] = useState<number>(() => effectiveVehicle.soc ?? 70);
  const [manualCapKwh, setManualCapKwh] = useState<number>(() => effectiveVehicle.batteryCapacity ?? 40.5);
  const [manualEffWhKm, setManualEffWhKm] = useState<number>(() => effectiveVehicle.efficiency ?? 150);
  const [optionalStop, setOptionalStop] = useState('');
  const [stopPoint, setStopPoint] = useState<GeoLocationPoint | null>(null);
  const [showStopInput, setShowStopInput] = useState(false);
  const [departureTime, setDepartureTime] = useState('Now');

  const [preference, setPreference] = useState<TripPreference>('Fastest');
  const [traffic, setTraffic] = useState<TrafficCondition>('normal');
  const [weather, setWeather] = useState<WeatherCondition>('clear');
  const [liveWeatherNote, setLiveWeatherNote] = useState<string | null>(null);
  const road: RoadCondition = 'good';
  const [cabinAc, setCabinAc] = useState<'active' | 'off' | 'auto'>('auto');

  const [pickTarget, setPickTarget] = useState<'origin' | 'destination' | null>(null);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [isComputing, setIsComputing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [computedRoutes, setComputedRoutes] = useState<LiveRouteOption[]>([]);

  useEffect(() => {
    if (activeVehicle) {
      setBatterySoc(activeVehicle.soc);
      setManualCapKwh(activeVehicle.batteryCapacity);
      setManualEffWhKm(activeVehicle.efficiency);
    }
  }, [activeVehicle]);

  const handleUseGpsOrigin = async () => {
    setGpsLoading(true);
    setError(null);
    const fix = await requestCurrentPosition();
    if (fix) {
      const resolved = await reverseGeocode(fix.lat, fix.lng);
      const pt: GeoLocationPoint = {
        ...resolved,
        source: 'gps',
        accuracyMeters: fix.accuracyMeters,
      };
      setOriginPoint(pt);
      setFrom(pt.address || pt.label);
      const wx = await fetchLiveWeatherForPoint(fix.lat, fix.lng);
      if (wx) {
        if (wx.rainfall_mm_hr >= 7.5) setWeather('rain');
        else if (wx.temperature_c >= 38 || wx.temperature_c <= 5) setWeather('extreme');
        else setWeather('clear');
        setLiveWeatherNote(
          `Open-Meteo Live Weather: ${wx.condition_label}, ${wx.temperature_c}°C, Wind ${wx.wind_speed_kmh} km/h`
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
      setFrom(pt.address || pt.label);
    } else {
      setDestinationPoint(pt);
      setTo(pt.address || pt.label);
    }
    setPickTarget(null);
  };

  const calcVehicle: Vehicle = {
    ...effectiveVehicle,
    batteryCapacity: manualCapKwh,
    efficiency: manualEffWhKm,
    soc: batterySoc,
  };

  const activePreviewRoute = computedRoutes[0];
  const previewDistanceKm = activePreviewRoute?.distanceKm ?? 0;
  const livePlan =
    previewDistanceKm > 0
      ? calculateTripPlan(
          {
            origin: from,
            destination: to,
            distanceKm: previewDistanceKm,
            travelTimeText: activePreviewRoute.durationText,
            durationMinutes: activePreviewRoute.durationMinutes,
            stops: optionalStop ? [optionalStop] : undefined,
            elevationGainM: activePreviewRoute.elevationGainM,
            elevationLossM: activePreviewRoute.elevationLossM,
            routeProvider: activePreviewRoute.provider,
            isLiveRoute: true,
            hasTrafficData: activePreviewRoute.hasTrafficData,
          },
          preference,
          { traffic, weather, road },
          departureTime,
          calcVehicle,
          safetyReserve
        )
      : null;

  const preferencesList: { label: TripPreference; desc: string; icon: React.ReactNode }[] = [
    { label: 'Fastest', desc: 'Prioritizes shortest traffic-aware travel time', icon: <Zap className="w-4 h-4 text-[#22D3EE]" /> },
    { label: 'Energy Efficient', desc: 'Minimizes Wh/km consumption across elevation', icon: <Sparkles className="w-4 h-4 text-[#3B82F6]" /> },
    { label: 'Avoid Tolls', desc: 'Requests non-toll roads where supported', icon: <Car className="w-4 h-4 text-amber-400" /> },
    { label: 'Maximum Safety Margin', desc: `Prioritizes arrival reserve above ${safetyReserve}%`, icon: <ShieldCheck className="w-4 h-4 text-emerald-400" /> },
  ];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!from.trim() || !to.trim()) {
      setError('Please specify both origin and destination using search, GPS, or map pin.');
      return;
    }

    setError(null);
    setIsComputing(true);

    try {
      const resolvedOrigin = originPoint || (await geocodeAddress(from));
      const resolvedDest = destinationPoint || (await geocodeAddress(to));

      if (!resolvedOrigin) {
        setError(`Could not resolve origin location "${from}". Select a suggested place or use GPS.`);
        setIsComputing(false);
        return;
      }
      if (!resolvedDest) {
        setError(`Could not resolve destination location "${to}". Select a suggested place.`);
        setIsComputing(false);
        return;
      }

      setOriginPoint(resolvedOrigin);
      setDestinationPoint(resolvedDest);

      const resolvedStop =
        optionalStop.trim().length > 0 ? stopPoint || (await geocodeAddress(optionalStop)) : null;

      const wx = await fetchLiveWeatherForPoint(resolvedOrigin.lat, resolvedOrigin.lng);
      let effectiveWeather = weather;
      if (wx) {
        if (wx.rainfall_mm_hr >= 7.5) effectiveWeather = 'rain';
        else if (wx.temperature_c >= 38 || wx.temperature_c <= 5) effectiveWeather = 'extreme';
        setWeather(effectiveWeather);
        setLiveWeatherNote(
          `Open-Meteo Live: ${wx.condition_label}, ${wx.temperature_c}°C, Rain ${wx.rainfall_mm_hr} mm/h`
        );
      }

      const routeRes = await computeRealRoutes({
        origin: { lat: resolvedOrigin.lat, lng: resolvedOrigin.lng },
        destination: { lat: resolvedDest.lat, lng: resolvedDest.lng },
        intermediates: resolvedStop ? [{ lat: resolvedStop.lat, lng: resolvedStop.lng }] : undefined,
        avoidTolls: preference === 'Avoid Tolls',
        batteryCapacityKwh: manualCapKwh,
        currentSocPercent: batterySoc,
        vehicleEfficiencyKmKwh: manualEffWhKm > 0 ? 1000 / manualEffWhKm : 6.7,
        temperatureC: wx?.temperature_c,
        trafficFactor: traffic === 'heavy' ? 1.15 : traffic === 'moderate' ? 1.08 : 1.0,
      });

      if (routeRes.routes.length === 0) {
        setError(routeRes.error || 'No drivable road route could be calculated between these points.');
        setIsComputing(false);
        return;
      }

      setComputedRoutes(routeRes.routes);

      const chosen =
        preference === 'Energy Efficient'
          ? routeRes.routes.find((r) => r.category === 'ENERGY_EFFICIENT') || routeRes.routes[0]
          : preference === 'Maximum Safety Margin'
            ? routeRes.routes.find((r) => r.category === 'SAFEST') || routeRes.routes[0]
            : routeRes.routes[0];

      const calculatedResult = calculateTripPlan(
        {
          origin: resolvedOrigin.address || resolvedOrigin.label,
          destination: resolvedDest.address || resolvedDest.label,
          distanceKm: chosen.distanceKm,
          travelTimeText: chosen.durationText,
          durationMinutes: chosen.durationMinutes,
          stops: optionalStop.trim() ? [optionalStop.trim()] : undefined,
          originCoords: { lat: resolvedOrigin.lat, lng: resolvedOrigin.lng },
          destinationCoords: { lat: resolvedDest.lat, lng: resolvedDest.lng },
          path: chosen.path,
          steps: chosen.steps,
          elevationGainM: chosen.elevationGainM,
          elevationLossM: chosen.elevationLossM,
          routeProvider: chosen.provider,
          isLiveRoute: true,
          hasTrafficData: chosen.hasTrafficData,
        },
        preference,
        { traffic, weather: effectiveWeather, road },
        departureTime,
        calcVehicle,
        safetyReserve
      );

      calculatedResult.socSource = 'user_entered_data';
      calculatedResult.alternativeRoutes = routeRes.routes;

      storage.setActiveTrip(calculatedResult);
      navigate('/route-result');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Route planning failed.');
    } finally {
      setIsComputing(false);
    }
  };

  return (
    <AppLayout>
      <div className="space-y-6 max-w-6xl mx-auto py-2">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#233653] pb-4">
          <div>
            <div className="flex flex-wrap items-center gap-2 mb-1">
              <Badge variant="info" icon={<Compass className="w-3.5 h-3.5" />}>
                Real-World EV Journey Planner
              </Badge>
              <DataSourceBadge category="live_provider_data" provider="Google Routes + Open-Meteo" compact />
            </div>
            <PageTitle gradient>Plan Intelligent EV Journey</PageTitle>
            <PageSubtitle>
              Real road networks, live traffic-aware routing, Open-Meteo terrain/weather, and user-entered SOC safety analysis.
            </PageSubtitle>
          </div>

          <div className="flex items-center gap-3 bg-[#111D33] p-3 rounded-2xl border border-[#233653]">
            <Car className="w-4 h-4 text-[#3B82F6] shrink-0" />
            <div className="flex flex-col text-right">
              <span className="text-[11px] font-bold text-[#F8FAFC]">
                {activeVehicle ? `${activeVehicle.brand} ${activeVehicle.model}` : 'Manual Calculation Mode'}
              </span>
              <span className="text-[10px] text-[#22D3EE] font-mono font-bold">
                User SOC: {batterySoc}% ({manualCapKwh} kWh)
              </span>
            </div>
          </div>
        </div>

        {!activeVehicle && (
          <div className="p-3.5 rounded-2xl bg-[#111D33] border border-[#3B82F6]/30 text-xs text-[#94A3B8] flex flex-wrap items-center justify-between gap-3">
            <span>
              You have not saved an EV in your Garage yet. Adjust manual pack capacity below or add your EV to persist defaults across trips.
            </span>
            <Button size="sm" variant="secondary" onClick={() => navigate('/garage')}>
              Open Garage
            </Button>
          </div>
        )}

        {(gpsError || isLowAccuracy) && (
          <div
            role="status"
            className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200 flex items-start gap-2.5"
          >
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <div>
              <strong className="block">
                {gpsError ? `GPS Status (${gpsStatus})` : 'Low GPS Accuracy Detected'}
              </strong>
              <span>
                {gpsError ||
                  `Browser reported ±${reading?.accuracyMeters}m GPS accuracy. You can refine your starting pin using "Pick on Map" or Places search.`}
              </span>
            </div>
          </div>
        )}

        <form onSubmit={(e) => void handleSubmit(e)} className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 space-y-6">
            <Card variant="solid" className="space-y-4">
              <div className="flex items-center justify-between border-b border-[#233653] pb-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#94A3B8] flex items-center gap-2">
                  <MapPin className="w-4 h-4 text-[#22D3EE]" />
                  <span>1. Route & User-Entered Battery SOC</span>
                </h3>
                <DataSourceBadge category="user_entered_data" provider="Manual SOC" compact />
              </div>

              {error && (
                <div className="bg-red-500/10 border border-red-500/30 p-3 rounded-xl text-xs text-red-200 font-semibold">
                  {error}
                </div>
              )}

              <div className="space-y-4">
                <div className="space-y-2 p-3.5 rounded-xl bg-[#0D1528] border border-[#233653]">
                  <div className="flex items-center justify-between text-xs">
                    <label htmlFor="battery-soc-slider" className="font-bold text-[#F8FAFC]">
                      Current Battery SOC (User-Provided — No Direct BMS Link)
                    </label>
                    <span className="font-extrabold text-[#22D3EE] text-sm font-mono">{batterySoc}%</span>
                  </div>
                  <input
                    id="battery-soc-slider"
                    type="range"
                    min="5"
                    max="100"
                    value={batterySoc}
                    onChange={(e) => setBatterySoc(Number(e.target.value))}
                    className="w-full accent-[#3B82F6] cursor-pointer"
                  />
                  <div className="flex justify-between text-[10px] text-[#64748B] font-mono">
                    <span>5% Critical</span>
                    <span>50% Mid</span>
                    <span>100% Full</span>
                  </div>
                  {!activeVehicle && (
                    <div className="grid grid-cols-2 gap-3 pt-2 border-t border-[#233653] text-xs">
                      <div>
                        <label className="text-[10px] text-[#94A3B8] font-semibold block mb-1">Battery Pack (kWh)</label>
                        <input
                          type="number"
                          step="0.1"
                          min="10"
                          max="200"
                          value={manualCapKwh}
                          onChange={(e) => setManualCapKwh(Number(e.target.value))}
                          className="w-full bg-[#111D33] border border-[#233653] rounded-lg px-2.5 py-1.5 text-[#F8FAFC] font-mono"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] text-[#94A3B8] font-semibold block mb-1">Consumption (Wh/km)</label>
                        <input
                          type="number"
                          min="80"
                          max="350"
                          value={manualEffWhKm}
                          onChange={(e) => setManualEffWhKm(Number(e.target.value))}
                          className="w-full bg-[#111D33] border border-[#233653] rounded-lg px-2.5 py-1.5 text-[#F8FAFC] font-mono"
                        />
                      </div>
                    </div>
                  )}
                </div>

                <LocationInput
                  label="From (Origin)"
                  isOrigin
                  value={from}
                  onChange={(e) => {
                    setFrom(e.target.value);
                    setOriginPoint(null);
                  }}
                  onSelectLocation={(pt) => setOriginPoint(pt)}
                  onUseGps={() => void handleUseGpsOrigin()}
                  gpsLoading={gpsLoading}
                  onPickOnMap={() => setPickTarget(pickTarget === 'origin' ? null : 'origin')}
                  activePoint={originPoint}
                  biasCenter={reading ? { lat: reading.lat, lng: reading.lng } : null}
                  required
                />

                {showStopInput ? (
                  <LocationInput
                    label="Optional Intermediate Stop"
                    isOrigin={false}
                    value={optionalStop}
                    onChange={(e) => {
                      setOptionalStop(e.target.value);
                      setStopPoint(null);
                    }}
                    onSelectLocation={(pt) => setStopPoint(pt)}
                    activePoint={stopPoint}
                    biasCenter={originPoint ? { lat: originPoint.lat, lng: originPoint.lng } : null}
                  />
                ) : (
                  <button
                    type="button"
                    onClick={() => setShowStopInput(true)}
                    className="w-full py-2 px-3 rounded-xl border border-dashed border-[#233653] text-[#94A3B8] hover:text-[#F8FAFC] hover:border-[#3B82F6] text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    <Plus className="w-4 h-4 text-[#3B82F6]" />
                    <span>Add Optional Waypoint Stop</span>
                  </button>
                )}

                <LocationInput
                  label="To (Destination)"
                  isOrigin={false}
                  value={to}
                  onChange={(e) => {
                    setTo(e.target.value);
                    setDestinationPoint(null);
                  }}
                  onSelectLocation={(pt) => setDestinationPoint(pt)}
                  onPickOnMap={() => setPickTarget(pickTarget === 'destination' ? null : 'destination')}
                  activePoint={destinationPoint}
                  biasCenter={originPoint ? { lat: originPoint.lat, lng: originPoint.lng } : null}
                  required
                />

                <div className="space-y-1 pt-1">
                  <label htmlFor="time-input" className="text-xs font-bold text-[#94A3B8] block">
                    Departure Time
                  </label>
                  <div className="flex items-center gap-2 bg-[#0D1528] p-3 rounded-xl border border-[#233653]">
                    <Clock className="w-4 h-4 text-[#22D3EE] shrink-0" />
                    <input
                      id="time-input"
                      type="text"
                      value={departureTime}
                      onChange={(e) => setDepartureTime(e.target.value)}
                      className="bg-transparent text-sm font-bold text-[#F8FAFC] w-full outline-none"
                    />
                  </div>
                </div>
              </div>
            </Card>

            <Card variant="solid" className="space-y-4">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#94A3B8] flex items-center gap-2 border-b border-[#233653] pb-3">
                <Sliders className="w-4 h-4 text-[#3B82F6]" />
                <span>2. Route Ranking Preference</span>
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {preferencesList.map((pref) => {
                  const isSelected = preference === pref.label;
                  return (
                    <button
                      key={pref.label}
                      type="button"
                      onClick={() => setPreference(pref.label)}
                      className={`text-left p-3.5 rounded-2xl border transition-all cursor-pointer ${
                        isSelected
                          ? 'bg-[#2563EB]/20 border-[#3B82F6] text-[#F8FAFC]'
                          : 'bg-[#0D1528] border-[#233653] text-[#94A3B8] hover:border-[#3B82F6]/50'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-1">
                        <span className="text-xs font-bold text-[#F8FAFC]">{pref.label}</span>
                        {pref.icon}
                      </div>
                      <p className="text-[11px] text-[#94A3B8] font-medium leading-tight">{pref.desc}</p>
                    </button>
                  );
                })}
              </div>
            </Card>

            <Card variant="solid" className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#233653] pb-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#94A3B8] flex items-center gap-2">
                  <CloudSun className="w-4 h-4 text-amber-400" />
                  <span>3. Driving & Weather Assumptions</span>
                </h3>
                {liveWeatherNote && (
                  <span className="text-[11px] font-semibold text-emerald-300">{liveWeatherNote}</span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-[#94A3B8] block">Traffic Adjustment</label>
                  <select
                    value={traffic}
                    onChange={(e) => setTraffic(e.target.value as TrafficCondition)}
                    className="w-full bg-[#0D1528] text-xs font-semibold text-[#F8FAFC] p-2.5 rounded-xl border border-[#233653] outline-none focus:border-[#3B82F6]"
                  >
                    <option value="normal">Google Live Traffic Baseline</option>
                    <option value="moderate">Moderate Congestion (+5%)</option>
                    <option value="heavy">Heavy Congestion (+10%)</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-[#94A3B8] block">Weather Impact</label>
                  <select
                    value={weather}
                    onChange={(e) => setWeather(e.target.value as WeatherCondition)}
                    className="w-full bg-[#0D1528] text-xs font-semibold text-[#F8FAFC] p-2.5 rounded-xl border border-[#233653] outline-none focus:border-[#3B82F6]"
                  >
                    <option value="clear">Auto-Sync Open-Meteo / Clear</option>
                    <option value="rain">Wet Road / Rain (+8%)</option>
                    <option value="extreme">Extreme Heat / Cold (+15%)</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-[#94A3B8] block">Cabin Climate Control</label>
                  <select
                    value={cabinAc}
                    onChange={(e) => setCabinAc(e.target.value as 'active' | 'off' | 'auto')}
                    className="w-full bg-[#0D1528] text-xs font-semibold text-[#F8FAFC] p-2.5 rounded-xl border border-[#233653] outline-none focus:border-[#3B82F6]"
                  >
                    <option value="auto">Auto 22°C (Optimal)</option>
                    <option value="active">AC Active (Max Cool)</option>
                    <option value="off">AC Off (Eco Range)</option>
                  </select>
                </div>
              </div>
            </Card>
          </div>

          {/* Right Column: Interactive Map + Real Route Action */}
          <div className="lg:col-span-5 space-y-6">
            <RouteMap
              origin={originPoint}
              destination={destinationPoint}
              gpsPosition={reading ? { lat: reading.lat, lng: reading.lng, accuracyMeters: reading.accuracyMeters } : null}
              routes={computedRoutes}
              onMapClick={(c) => void handleMapClick(c)}
              pickModeLabel={
                pickTarget === 'origin'
                  ? 'Click anywhere on the map to set Origin'
                  : pickTarget === 'destination'
                    ? 'Click anywhere on the map to set Destination'
                    : null
              }
              heightClassName="h-72"
            />

            <Card variant="glow" className="space-y-4">
              <div className="flex items-center justify-between border-b border-[#233653] pb-3">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-[#22D3EE]" />
                  <span className="text-xs font-bold uppercase tracking-wider text-[#F8FAFC]">
                    EV Calculation Engine
                  </span>
                </div>
                <Badge variant="success">{safetyReserve}% Safety Reserve</Badge>
              </div>

              {livePlan ? (
                <div className="space-y-2.5 text-xs">
                  <div className="flex items-center justify-between bg-[#0D1528] p-3 rounded-xl border border-[#233653]">
                    <span className="text-[#94A3B8] font-bold">Road Distance</span>
                    <span className="font-black text-[#F8FAFC] font-mono">
                      {livePlan.route.distanceKm} km ({livePlan.route.travelTimeText})
                    </span>
                  </div>
                  <div className="flex items-center justify-between bg-[#0D1528] p-3 rounded-xl border border-[#233653]">
                    <span className="text-[#94A3B8] font-bold">Adjusted Energy</span>
                    <span className="font-black text-amber-400 font-mono">{livePlan.adjustedEnergyRequiredKwh} kWh</span>
                  </div>
                  <div className="flex items-center justify-between bg-[#0D1528] p-3 rounded-xl border border-[#233653]">
                    <span className="text-[#94A3B8] font-bold">Predicted Arrival SOC</span>
                    <span className="font-black text-emerald-400 font-mono">{livePlan.arrivalSOC}%</span>
                  </div>
                </div>
              ) : (
                <div className="text-xs text-[#94A3B8] flex items-start gap-2 bg-[#0D1528] p-3.5 rounded-xl border border-[#233653]">
                  <Info className="w-4 h-4 text-[#3B82F6] shrink-0 mt-0.5" />
                  <span>
                    Select your real origin and destination, then click <strong className="text-[#F8FAFC]">Calculate Real Route</strong> to query Google Maps Routes API, Open-Meteo Elevation/Weather, and ZepGO AI energy models.
                  </span>
                </div>
              )}

              <Button
                type="submit"
                variant="primary"
                fullWidth
                size="lg"
                disabled={isComputing}
                rightIcon={isComputing ? <Loader2 className="w-4 h-4 animate-spin" /> : <ArrowRight className="w-4 h-4" />}
              >
                {isComputing ? 'Computing Real Road Route...' : 'Calculate Real Route & EV Range'}
              </Button>
            </Card>
          </div>
        </form>
      </div>
    </AppLayout>
  );
};

export default PlanTripPage;

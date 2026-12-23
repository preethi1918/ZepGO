import React, { useState, useEffect, useCallback } from 'react';
import {
  CloudRain,
  AlertTriangle,
  Navigation,
  RefreshCw,
  Info,
  ShieldCheck,
  Wind,
  Eye,
  Droplets,
  Route,
} from 'lucide-react';
import { Card } from '../ui/Card';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { DataSourceBadge } from '../ui/DataSourceBadge';
import { PanelStateNotice } from './PanelStateNotice';
import {
  fetchHazardAnalysis,
  fetchRouteComparison,
  type HazardAnalyzeResponse,
  type RouteCompareResponse,
} from '../../services/intelligenceApi';
import { useAuth } from '../../context/AuthContext';
import { useLocationContext } from '../../context/LocationContext';
import type { TripCalculationResult } from '../../types';

export const WeatherHazardPanel: React.FC = () => {
  const { activeVehicle, safetyReserve } = useAuth();
  const { reading, originPoint } = useLocationContext();

  const activeTrip: TripCalculationResult | null = (() => {
    try {
      const raw = localStorage.getItem('zepgo_active_trip');
      return raw ? (JSON.parse(raw) as TripCalculationResult) : null;
    } catch {
      return null;
    }
  })();

  const originLabel =
    activeTrip?.route.origin ||
    originPoint?.label ||
    (reading ? `${reading.lat.toFixed(3)}, ${reading.lng.toFixed(3)}` : 'Origin');
  const destLabel = activeTrip?.route.destination || 'Destination';
  const activeLat = activeTrip?.route.originCoords?.lat ?? originPoint?.lat ?? reading?.lat;
  const activeLng = activeTrip?.route.originCoords?.lng ?? originPoint?.lng ?? reading?.lng;
  const currentSoc = activeTrip?.startingSOC ?? activeVehicle?.soc ?? 75;

  const [isManualSimulation, setIsManualSimulation] = useState(false);
  const [temperatureC, setTemperatureC] = useState(30);
  const [rainfallMmHr, setRainfallMmHr] = useState(0);
  const [rainDurationHrs, setRainDurationHrs] = useState(1.0);
  const [humidityPct, setHumidityPct] = useState(60);
  const [windSpeedKmh, setWindSpeedKmh] = useState(12);
  const [visibilityKm, setVisibilityKm] = useState(10);
  const [roadCondition, setRoadCondition] = useState<'good' | 'congested' | 'poor'>('good');
  const [floodReported, setFloodReported] = useState(false);

  const [data, setData] = useState<HazardAnalyzeResponse | null>(null);
  const [routeComp, setRouteComp] = useState<RouteCompareResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const performFetch = useCallback(async () => {
    const useLive = !isManualSimulation && activeLat !== undefined && activeLng !== undefined;

    const hazardReq = useLive
      ? {
          origin: originLabel,
          destination: destLabel,
          origin_lat: activeLat,
          origin_lng: activeLng,
          rain_duration_hours: rainDurationHrs,
          road_condition: roadCondition,
          flood_risk_reported: floodReported,
          base_energy_kwh: activeTrip?.adjustedEnergyRequiredKwh || 18,
          elevation_gain_m: activeTrip?.route.elevationGainM,
          elevation_loss_m: activeTrip?.route.elevationLossM,
          use_live_apis: true,
        }
      : {
          origin: originLabel,
          destination: destLabel,
          origin_lat: activeLat,
          origin_lng: activeLng,
          temperature_c: temperatureC,
          rainfall_mm_hr: rainfallMmHr,
          rain_duration_hours: rainDurationHrs,
          humidity_percent: humidityPct,
          wind_speed_kmh: windSpeedKmh,
          visibility_km: visibilityKm,
          road_condition: roadCondition,
          flood_risk_reported: floodReported,
          base_energy_kwh: activeTrip?.adjustedEnergyRequiredKwh || 18,
          use_live_apis: false,
        };

    const [hazardRes, compRes] = await Promise.all([
      fetchHazardAnalysis(hazardReq),
      fetchRouteComparison({
        origin: originLabel,
        destination: destLabel,
        current_soc_percent: currentSoc,
        safety_reserve_percent: safetyReserve,
        rainfall_mm_hr: rainfallMmHr,
        temperature_c: temperatureC,
        wind_speed_kmh: windSpeedKmh,
        visibility_km: visibilityKm,
        road_condition: roadCondition,
      }),
    ]);

    if (hazardRes.isLive && hazardRes.data) {
      setData(hazardRes.data);
      if (hazardRes.data.data_sources.is_live_weather && !isManualSimulation) {
        const snap = hazardRes.data.weather_snapshot;
        setTemperatureC(Math.round(snap.temperature_c));
        setRainfallMmHr(snap.rainfall_mm_hr);
        setWindSpeedKmh(Math.round(snap.wind_speed_kmh));
        setVisibilityKm(snap.visibility_km);
        if (snap.humidity_percent !== undefined) setHumidityPct(Math.round(snap.humidity_percent));
      }
      if (compRes.isLive && compRes.data) {
        setRouteComp(compRes.data);
      }
      setError(null);
    } else {
      setError(hazardRes.error || 'Could not reach weather & road hazard service');
    }
    setLoading(false);
  }, [
    isManualSimulation,
    activeLat,
    activeLng,
    originLabel,
    destLabel,
    currentSoc,
    rainDurationHrs,
    roadCondition,
    floodReported,
    temperatureC,
    rainfallMmHr,
    humidityPct,
    windSpeedKmh,
    visibilityKm,
    safetyReserve,
    activeTrip?.adjustedEnergyRequiredKwh,
    activeTrip?.route.elevationGainM,
    activeTrip?.route.elevationLossM,
  ]);

  const runHazardCheck = useCallback(async () => {
    setLoading(true);
    setError(null);
    await performFetch();
  }, [performFetch]);

  useEffect(() => {
    void performFetch();
  }, [performFetch]);

  return (
    <Card variant="solid" className="p-6 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#233653] pb-4">
        <div>
          <div className="flex flex-wrap items-center gap-2 mb-1">
            <CloudRain className="w-4 h-4 text-[#22D3EE]" />
            <h3 className="text-sm font-bold text-[#F8FAFC] uppercase tracking-wider">
              Weather & Road Hazard Intelligence
            </h3>
            <DataSourceBadge
              category={
                data?.data_sources.is_live_weather && !isManualSimulation
                  ? 'live_provider_data'
                  : 'simulated_fallback_data'
              }
              provider={
                data?.data_sources.is_live_weather && !isManualSimulation
                  ? 'Open-Meteo Live'
                  : 'What-If Stress Test'
              }
              compact
            />
          </div>
          <p className="text-xs text-[#94A3B8]">
            Fetches live Open-Meteo weather when GPS or route coordinates are active; sliders below allow running simulated storm stress tests.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {data && (
            <Badge variant={data.overall_hazard_level === 'LOW' ? 'success' : 'warning'}>
              Hazard: {data.overall_hazard_level}
            </Badge>
          )}
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              setIsManualSimulation(true);
              setRainfallMmHr(20);
              setRainDurationHrs(2.0);
              setHumidityPct(92);
              setTemperatureC(41);
              setWindSpeedKmh(48);
              setVisibilityKm(0.7);
              setRoadCondition('poor');
              setFloodReported(true);
            }}
          >
            Simulate Storm Test
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              setIsManualSimulation(false);
              setRoadCondition('good');
              setFloodReported(false);
            }}
          >
            Sync Live Weather
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={() => void runHazardCheck()}
            isLoading={loading}
            leftIcon={<RefreshCw className="w-3.5 h-3.5" />}
          >
            Refresh
          </Button>
        </div>
      </div>

      {/* Controls */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 p-4 rounded-2xl bg-[#0D1528] border border-[#233653] text-xs">
        <div className="space-y-1">
          <div className="flex justify-between font-semibold text-[#F8FAFC]">
            <span>Rainfall</span>
            <span className="font-mono text-[#22D3EE] tabular-nums">{rainfallMmHr} mm/h</span>
          </div>
          <input
            type="range"
            min="0"
            max="40"
            step="1"
            value={rainfallMmHr}
            onChange={(e) => {
              setIsManualSimulation(true);
              setRainfallMmHr(Number(e.target.value));
            }}
            className="w-full accent-[#22D3EE]"
          />
          <div className="flex justify-between text-[10px] text-[#94A3B8]">
            <span>Duration</span>
            <span className="font-mono tabular-nums">{rainDurationHrs}h</span>
          </div>
          <input
            type="range"
            min="0.5"
            max="6"
            step="0.5"
            value={rainDurationHrs}
            onChange={(e) => setRainDurationHrs(Number(e.target.value))}
            className="w-full accent-[#3B82F6]"
          />
        </div>

        <div className="space-y-1">
          <div className="flex justify-between font-semibold text-[#F8FAFC]">
            <span>Temperature</span>
            <span className="font-mono text-[#F59E0B] tabular-nums">{temperatureC}°C</span>
          </div>
          <input
            type="range"
            min="-5"
            max="48"
            value={temperatureC}
            onChange={(e) => {
              setIsManualSimulation(true);
              setTemperatureC(Number(e.target.value));
            }}
            className="w-full accent-[#F59E0B]"
          />
        </div>

        <div className="space-y-1">
          <div className="flex justify-between font-semibold text-[#F8FAFC]">
            <span>Humidity</span>
            <span className="font-mono text-[#22D3EE] tabular-nums">{humidityPct}%</span>
          </div>
          <input
            type="range"
            min="15"
            max="100"
            value={humidityPct}
            onChange={(e) => {
              setIsManualSimulation(true);
              setHumidityPct(Number(e.target.value));
            }}
            className="w-full accent-[#22D3EE]"
          />
        </div>

        <div className="space-y-1">
          <div className="flex justify-between font-semibold text-[#F8FAFC]">
            <span>Wind Speed</span>
            <span className="font-mono text-[#F8FAFC] tabular-nums">{windSpeedKmh} km/h</span>
          </div>
          <input
            type="range"
            min="0"
            max="80"
            value={windSpeedKmh}
            onChange={(e) => {
              setIsManualSimulation(true);
              setWindSpeedKmh(Number(e.target.value));
            }}
            className="w-full accent-[#3B82F6]"
          />
        </div>

        <div className="space-y-1">
          <div className="flex justify-between font-semibold text-[#F8FAFC]">
            <span>Visibility</span>
            <span className="font-mono text-[#22C55E] tabular-nums">{visibilityKm} km</span>
          </div>
          <input
            type="range"
            min="0.2"
            max="15"
            step="0.2"
            value={visibilityKm}
            onChange={(e) => {
              setIsManualSimulation(true);
              setVisibilityKm(Number(e.target.value));
            }}
            className="w-full accent-[#22C55E]"
          />
        </div>

        <div className="space-y-1">
          <label className="font-semibold text-[#F8FAFC] block">Road Surface</label>
          <select
            value={roadCondition}
            onChange={(e) => setRoadCondition(e.target.value as 'good' | 'congested' | 'poor')}
            className="w-full bg-[#111D33] p-2 rounded-lg border border-[#233653] font-semibold text-[#F8FAFC] outline-none focus:border-[#3B82F6]"
          >
            <option value="good">Good Asphalt</option>
            <option value="congested">Slow / Wet Traffic</option>
            <option value="poor">Poor / Waterlogged</option>
          </select>
        </div>
      </div>

      <PanelStateNotice loading={loading} error={error} isEmpty={!loading && !error && !data} onRetry={() => void runHazardCheck()} />

      {!loading && !error && data && (
        <div className="space-y-4">
          <div className="p-3 rounded-xl bg-[#0D1528] border border-[#233653] text-[11px] text-[#94A3B8] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <span className="flex items-start gap-2">
              <Info className="w-4 h-4 text-[#22D3EE] shrink-0 mt-0.5" />
              <span>
                {data.data_sources.notice}{' '}
                {data.data_sources.weather_timestamp && (
                  <strong className="text-[#F8FAFC]">
                    (Updated: {new Date(data.data_sources.weather_timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})
                  </strong>
                )}
              </span>
            </span>
            <Badge variant={data.data_sources.is_live_weather ? 'success' : 'warning'}>
              {data.data_sources.is_live_weather ? `Live (${data.data_sources.weather_source})` : 'Simulated Stress Parameters'}
            </Badge>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
            <div className="p-4 rounded-xl bg-[#172642] border border-[#3B82F6]/40 text-[#F8FAFC] space-y-1">
              <span className="text-[10px] font-bold uppercase text-[#22D3EE] block">Weather Risk Score</span>
              <div className="text-2xl font-extrabold font-mono tabular-nums">
                {data.weather_risk_score ?? 0} <span className="text-xs font-normal text-[#94A3B8]">/ 100</span>
              </div>
              <span className="text-[11px] text-[#94A3B8] block">
                Band: <strong className="text-[#F8FAFC]">{data.weather_risk_band || data.overall_hazard_level}</strong> • Road Safety:{' '}
                {data.overall_safety_score ?? 100}/100
              </span>
            </div>

            <div className="p-4 rounded-xl bg-[#0D1528] border border-[#233653] space-y-1">
              <span className="text-[10px] font-bold uppercase text-[#94A3B8] block">Weather Range Impact</span>
              <div className="text-2xl font-extrabold text-[#F59E0B] font-mono tabular-nums">
                {data.energy_adjustment.weather_range_impact_percent ? `-${data.energy_adjustment.weather_range_impact_percent}%` : '0%'}
              </div>
              <span className="text-[11px] text-[#94A3B8] block">
                {data.energy_adjustment.weather_energy_multiplier}x energy (+{data.energy_adjustment.energy_increase_percent}% kWh)
              </span>
            </div>

            <div className="p-4 rounded-xl bg-[#0D1528] border border-[#233653] space-y-1.5">
              <span className="text-[10px] font-bold uppercase text-[#94A3B8] block">Atmospheric Indicators</span>
              <div className="text-sm font-bold text-[#F8FAFC] tabular-nums">
                {data.weather_snapshot.temperature_c}°C • {data.weather_snapshot.rainfall_mm_hr} mm/h
              </div>
              <div className="flex flex-wrap gap-2 text-[10px] text-[#94A3B8] font-mono tabular-nums">
                <span className="flex items-center gap-0.5">
                  <Droplets className="w-3 h-3 text-[#22D3EE]" /> {data.weather_snapshot.humidity_percent ?? 58}%
                </span>
                <span className="flex items-center gap-0.5">
                  <Wind className="w-3 h-3 text-[#94A3B8]" /> {data.weather_snapshot.wind_speed_kmh} km/h
                </span>
                <span className="flex items-center gap-0.5">
                  <Eye className="w-3 h-3 text-[#22C55E]" /> {data.weather_snapshot.visibility_km} km
                </span>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-[#0D1528] border border-[#22C55E]/35 space-y-1">
              <span className="text-[10px] font-bold uppercase text-[#22C55E] block">Hazard Alerts</span>
              <span className="text-2xl font-extrabold text-[#F8FAFC] font-mono tabular-nums">{data.alerts.length}</span>
              <span className="text-[11px] text-[#94A3B8] block">
                {data.alerts.length === 0 ? 'Clear conditions' : 'Review advisories below'}
              </span>
            </div>
          </div>

          {data.alerts.length === 0 ? (
            <div className="p-4 rounded-xl bg-[#22C55E]/10 border border-[#22C55E]/35 text-xs text-[#86EFAC] flex items-center gap-2 font-semibold">
              <ShieldCheck className="w-4 h-4 text-[#22C55E]" />
              <span>
                No heavy rainfall, fog, crosswind, or road hazard alerts detected for {originLabel} → {destLabel}.
              </span>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {data.alerts.map((al) => (
                <div
                  key={al.type}
                  className={`p-4 rounded-2xl border text-xs space-y-1.5 ${
                    al.severity === 'HIGH'
                      ? 'bg-[#EF4444]/10 border-[#EF4444]/40'
                      : 'bg-[#F59E0B]/10 border-[#F59E0B]/40'
                  }`}
                >
                  <div className="flex items-center justify-between font-bold text-[#F8FAFC]">
                    <span className="flex items-center gap-1.5">
                      <AlertTriangle className={`w-4 h-4 ${al.severity === 'HIGH' ? 'text-[#EF4444]' : 'text-[#F59E0B]'}`} />
                      <span>{al.title}</span>
                    </span>
                    <Badge variant={al.severity === 'HIGH' ? 'error' : 'warning'}>{al.severity}</Badge>
                  </div>
                  <p className="text-[#94A3B8]">{al.message}</p>
                  <p className="text-[11px] font-semibold text-[#F8FAFC] bg-[#111D33] p-2 rounded-lg border border-[#233653]">
                    Action: {al.recommended_action}
                  </p>
                </div>
              ))}
            </div>
          )}

          {routeComp && routeComp.comparison_matrix.length > 0 && (
            <div className="p-4 rounded-2xl bg-[#0D1528] border border-[#233653] space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <h4 className="text-xs font-bold uppercase tracking-wider text-[#F8FAFC] flex items-center gap-1.5">
                  <Route className="w-4 h-4 text-[#22D3EE]" />
                  <span>Corridor Risk Tradeoff Reference</span>
                </h4>
                <span className="text-[10px] font-mono text-[#94A3B8] tabular-nums">
                  Safety Reserve: {routeComp.safety_reserve_percent}%
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                {routeComp.comparison_matrix.map((r) => {
                  const isSafest = r.id === routeComp.safest_route_id;
                  return (
                    <div
                      key={r.id}
                      className={`p-3.5 rounded-xl border bg-[#111D33] space-y-2 ${
                        isSafest ? 'border-[#22C55E]/60' : 'border-[#233653]'
                      }`}
                    >
                      <div className="flex flex-wrap items-center gap-1.5 justify-between">
                        <span className="font-bold text-[#F8FAFC] leading-tight">{r.name}</span>
                        {isSafest && <Badge variant="success">Safest</Badge>}
                      </div>
                      <p className="text-[11px] text-[#94A3B8] leading-snug">
                        {r.safety_rationale || r.tradeoff_explanation}
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {data.alternative_route_suggestion && (
            <div className="p-4 rounded-2xl bg-[#172642] border border-[#3B82F6]/40 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="font-bold text-[#F8FAFC] flex items-center gap-1.5">
                  <Navigation className="w-4 h-4 text-[#22D3EE]" />
                  <span>Advisory: {data.alternative_route_suggestion.recommended_strategy}</span>
                </div>
                <p className="text-[#94A3B8]">{data.alternative_route_suggestion.reason}</p>
              </div>
              <div className="shrink-0 bg-[#0D1528] px-3 py-2 rounded-xl border border-[#233653] font-mono text-center tabular-nums">
                <span className="text-[10px] text-[#94A3B8] block uppercase">Suggested Cap</span>
                <span className="font-bold text-[#22D3EE]">
                  {data.alternative_route_suggestion.suggested_speed_cap_kmh} km/h •{' '}
                  {data.alternative_route_suggestion.recommended_safety_reserve_percent}% Reserve
                </span>
              </div>
            </div>
          )}
        </div>
      )}
    </Card>
  );
};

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
  Route
} from 'lucide-react';
import { Card } from '../ui/Card';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { PanelStateNotice } from './PanelStateNotice';
import {
  fetchHazardAnalysis,
  fetchRouteComparison,
  type HazardAnalyzeResponse,
  type RouteCompareResponse
} from '../../services/intelligenceApi';
import { storage } from '../../utils/storage';

export const WeatherHazardPanel: React.FC = () => {
  const safetyReserve = storage.getSafetyReserve();
  const [origin] = useState('Salem');
  const [destination] = useState('Coimbatore');
  const [temperatureC, setTemperatureC] = useState(32);
  const [rainfallMmHr, setRainfallMmHr] = useState(0);
  const [rainDurationHrs, setRainDurationHrs] = useState(1.0);
  const [humidityPct, setHumidityPct] = useState(62);
  const [windSpeedKmh, setWindSpeedKmh] = useState(14);
  const [visibilityKm, setVisibilityKm] = useState(10);
  const [roadCondition, setRoadCondition] = useState<'good' | 'congested' | 'poor'>('good');
  const [floodReported, setFloodReported] = useState(false);

  const [data, setData] = useState<HazardAnalyzeResponse | null>(null);
  const [routeComp, setRouteComp] = useState<RouteCompareResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const performFetch = useCallback(async () => {
    const [hazardRes, compRes] = await Promise.all([
      fetchHazardAnalysis({
        origin,
        destination,
        temperature_c: temperatureC,
        rainfall_mm_hr: rainfallMmHr,
        rain_duration_hours: rainDurationHrs,
        humidity_percent: humidityPct,
        wind_speed_kmh: windSpeedKmh,
        visibility_km: visibilityKm,
        road_condition: roadCondition,
        flood_risk_reported: floodReported,
        base_energy_kwh: 20.8,
        use_live_apis: true,
      }),
      fetchRouteComparison({
        origin,
        destination,
        current_soc_percent: 62,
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
      if (compRes.isLive && compRes.data) {
        setRouteComp(compRes.data);
      }
      setError(null);
    } else {
      setError(hazardRes.error || 'Could not reach weather & road hazard service');
    }
    setLoading(false);
  }, [origin, destination, temperatureC, rainfallMmHr, rainDurationHrs, humidityPct, windSpeedKmh, visibilityKm, roadCondition, floodReported, safetyReserve]);

  const runHazardCheck = useCallback(async () => {
    setLoading(true);
    setError(null);
    await performFetch();
  }, [performFetch]);

  useEffect(() => {
    void performFetch();
  }, [performFetch]);

  return (
    <Card variant="solid" className="p-6 space-y-5 bg-white border-slate-200">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <CloudRain className="w-4 h-4 text-blue-600" />
            <h3 className="text-sm font-black text-slate-900 uppercase tracking-wider">
              Weather & Road Hazard Intelligence
            </h3>
          </div>
          <p className="text-xs text-slate-500">
            Scores rainfall, fog, crosswinds, extreme temperatures, corridor road risks, and safety-aware route options.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {data && (
            <Badge variant={data.overall_hazard_level === 'LOW' ? 'success' : 'warning'}>
              Hazard Level: {data.overall_hazard_level}
            </Badge>
          )}
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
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
            Test Storm Scenario
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              setRainfallMmHr(0);
              setRainDurationHrs(1.0);
              setHumidityPct(58);
              setTemperatureC(30);
              setWindSpeedKmh(12);
              setVisibilityKm(10);
              setRoadCondition('good');
              setFloodReported(false);
            }}
          >
            Reset Clear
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
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 p-4 rounded-2xl bg-slate-50 border border-slate-200 text-xs">
        <div className="space-y-1">
          <div className="flex justify-between font-bold text-slate-700">
            <span>Rainfall</span>
            <span className="font-mono text-blue-700">{rainfallMmHr} mm/h</span>
          </div>
          <input type="range" min="0" max="40" step="1" value={rainfallMmHr} onChange={(e) => setRainfallMmHr(Number(e.target.value))} className="w-full accent-blue-600" />
          <div className="flex justify-between text-[10px] text-slate-500">
            <span>Duration</span>
            <span className="font-mono">{rainDurationHrs}h</span>
          </div>
          <input type="range" min="0.5" max="6" step="0.5" value={rainDurationHrs} onChange={(e) => setRainDurationHrs(Number(e.target.value))} className="w-full accent-blue-500" />
        </div>

        <div className="space-y-1">
          <div className="flex justify-between font-bold text-slate-700">
            <span>Temperature</span>
            <span className="font-mono text-amber-700">{temperatureC}°C</span>
          </div>
          <input type="range" min="-5" max="48" value={temperatureC} onChange={(e) => setTemperatureC(Number(e.target.value))} className="w-full accent-amber-600" />
        </div>

        <div className="space-y-1">
          <div className="flex justify-between font-bold text-slate-700">
            <span>Humidity</span>
            <span className="font-mono text-cyan-700">{humidityPct}%</span>
          </div>
          <input type="range" min="15" max="100" value={humidityPct} onChange={(e) => setHumidityPct(Number(e.target.value))} className="w-full accent-cyan-600" />
        </div>

        <div className="space-y-1">
          <div className="flex justify-between font-bold text-slate-700">
            <span>Wind Speed</span>
            <span className="font-mono">{windSpeedKmh} km/h</span>
          </div>
          <input type="range" min="0" max="80" value={windSpeedKmh} onChange={(e) => setWindSpeedKmh(Number(e.target.value))} className="w-full accent-slate-600" />
        </div>

        <div className="space-y-1">
          <div className="flex justify-between font-bold text-slate-700">
            <span>Visibility</span>
            <span className="font-mono">{visibilityKm} km</span>
          </div>
          <input type="range" min="0.2" max="15" step="0.2" value={visibilityKm} onChange={(e) => setVisibilityKm(Number(e.target.value))} className="w-full accent-emerald-600" />
        </div>

        <div className="space-y-1">
          <label className="font-bold text-slate-700 block">Road Surface</label>
          <select
            value={roadCondition}
            onChange={(e) => setRoadCondition(e.target.value as 'good' | 'congested' | 'poor')}
            className="w-full bg-white p-2 rounded-lg border border-slate-200 font-bold text-slate-800"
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
          {/* Data Source, Confidence & Simulation Status */}
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-[11px] text-slate-600 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <span className="flex items-start gap-2">
              <Info className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
              <span>
                {data.data_sources.notice}{' '}
                {data.road_hazard_assessment && (
                  <strong>
                    (Confidence: {data.road_hazard_assessment.confidence_percent}% — {data.road_hazard_assessment.confidence_label})
                  </strong>
                )}
              </span>
            </span>
            <Badge variant={data.data_sources.is_live_weather ? 'success' : 'neutral'}>
              {data.data_sources.is_live_weather ? 'OpenWeather Live' : 'Manual / Baseline Simulation'}
            </Badge>
          </div>

          {/* 4 Key Hazard & Weather KPIs */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
            <div className="p-4 rounded-xl bg-slate-900 text-white space-y-1">
              <span className="text-[10px] font-bold uppercase text-emerald-400 block">Weather Risk Score</span>
              <div className="text-2xl font-black font-mono">
                {data.weather_risk_score ?? 0} <span className="text-xs font-normal text-slate-400">/ 100</span>
              </div>
              <span className="text-[11px] text-slate-300 block">
                Band: <strong>{data.weather_risk_band || data.overall_hazard_level}</strong> • Road Safety: {data.overall_safety_score ?? 100}/100
              </span>
            </div>

            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
              <span className="text-[10px] font-bold uppercase text-slate-500 block">Weather Range Impact</span>
              <div className="text-2xl font-black text-amber-700 font-mono">
                {data.energy_adjustment.weather_range_impact_percent ? `-${data.energy_adjustment.weather_range_impact_percent}%` : '0%'}
              </div>
              <span className="text-[11px] text-slate-600 block">
                {data.energy_adjustment.weather_energy_multiplier}x energy (+{data.energy_adjustment.energy_increase_percent}% kWh)
              </span>
            </div>

            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
              <span className="text-[10px] font-bold uppercase text-slate-500 block">Atmospheric Indicators</span>
              <div className="text-sm font-black text-slate-900">
                {data.weather_snapshot.temperature_c}°C • {data.weather_snapshot.rainfall_mm_hr} mm/h
              </div>
              <div className="flex flex-wrap gap-2 text-[10px] text-slate-600 font-mono">
                <span className="flex items-center gap-0.5"><Droplets className="w-3 h-3 text-blue-600" /> {data.weather_snapshot.humidity_percent ?? 58}%</span>
                <span className="flex items-center gap-0.5"><Wind className="w-3 h-3 text-slate-600" /> {data.weather_snapshot.wind_speed_kmh} km/h</span>
                <span className="flex items-center gap-0.5"><Eye className="w-3 h-3 text-emerald-600" /> {data.weather_snapshot.visibility_km} km</span>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 space-y-1">
              <span className="text-[10px] font-bold uppercase text-emerald-700 block">Route Hazard Alerts</span>
              <span className="text-2xl font-black text-emerald-800 font-mono">{data.alerts.length}</span>
              <span className="text-[11px] text-emerald-700 block">
                {data.alerts.length === 0 ? 'Clear corridor conditions' : 'Review hazard & safety advisories'}
              </span>
            </div>
          </div>

          {/* Alerts */}
          {data.alerts.length === 0 ? (
            <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center gap-2 font-semibold">
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
              <span>No heavy rainfall, fog, crosswind, flood, or road hazard alerts detected for {origin} → {destination}.</span>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {data.alerts.map((al) => (
                <div
                  key={al.type}
                  className={`p-4 rounded-2xl border text-xs space-y-1.5 ${
                    al.severity === 'HIGH' ? 'bg-rose-50 border-rose-300' : 'bg-amber-50 border-amber-300'
                  }`}
                >
                  <div className="flex items-center justify-between font-extrabold text-slate-900">
                    <span className="flex items-center gap-1.5">
                      <AlertTriangle className={`w-4 h-4 ${al.severity === 'HIGH' ? 'text-rose-600' : 'text-amber-600'}`} />
                      <span>{al.title}</span>
                    </span>
                    <Badge variant="warning">{al.severity}</Badge>
                  </div>
                  <p className="text-slate-700">{al.message}</p>
                  <p className="text-[11px] font-semibold text-slate-800 bg-white/80 p-2 rounded-lg border border-slate-200">
                    Action: {al.recommended_action}
                  </p>
                </div>
              ))}
            </div>
          )}

          {/* Safer Route Comparison Matrix (Safety vs Shortest vs Energy-Efficient) */}
          {routeComp && routeComp.comparison_matrix.length > 0 && (
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                  <Route className="w-4 h-4 text-emerald-600" />
                  <span>Safety vs Distance vs Energy Route Comparison ({origin} → {destination})</span>
                </h4>
                <span className="text-[10px] font-mono text-slate-500">
                  Safety Reserve: {routeComp.safety_reserve_percent}%
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                {routeComp.comparison_matrix.map((r) => {
                  const isSafest = r.id === routeComp.safest_route_id;
                  const isShortest = r.id === routeComp.shortest_route_id;
                  const isMostEff = r.id === routeComp.most_energy_efficient_route_id;
                  return (
                    <div
                      key={r.id}
                      className={`p-3.5 rounded-xl border bg-white space-y-2 ${
                        isSafest ? 'border-emerald-400 shadow-xs' : 'border-slate-200'
                      }`}
                    >
                      <div className="flex flex-wrap items-center gap-1.5 justify-between">
                        <span className="font-bold text-slate-900 leading-tight">{r.name}</span>
                        <div className="flex flex-wrap gap-1">
                          {isSafest && <Badge variant="success">Safest</Badge>}
                          {isShortest && <Badge variant="info">Shortest</Badge>}
                          {isMostEff && <Badge variant="neutral">Most Efficient</Badge>}
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2 text-[11px] font-mono">
                        <div className="bg-slate-50 p-2 rounded-lg">
                          <span className="text-[9px] text-slate-500 block uppercase">Safety Score</span>
                          <span className="font-black text-emerald-700">{r.safety_score ?? 90}/100 ({r.hazard_level || 'LOW'})</span>
                        </div>
                        <div className="bg-slate-50 p-2 rounded-lg">
                          <span className="text-[9px] text-slate-500 block uppercase">Dist & Time</span>
                          <span className="font-black text-slate-900">{r.distance_km} km • {r.duration}</span>
                        </div>
                      </div>

                      <p className="text-[11px] text-slate-600 leading-snug">{r.safety_rationale || r.tradeoff_explanation}</p>
                    </div>
                  );
                })}
              </div>

              {routeComp.safer_alternative_recommendation && (
                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-start gap-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <div>
                    <strong className="block">Safer Route Recommended: {routeComp.safer_alternative_recommendation.recommended_route_name}</strong>
                    <span className="text-[11px]">{routeComp.safer_alternative_recommendation.reason}</span>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Alternative Speed & Reserve Suggestion */}
          {data.alternative_route_suggestion && (
            <div className="p-4 rounded-2xl bg-blue-50 border border-blue-200 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="font-extrabold text-blue-900 flex items-center gap-1.5">
                  <Navigation className="w-4 h-4 text-blue-600" />
                  <span>Recommended Safe Corridor Advisory: {data.alternative_route_suggestion.recommended_strategy}</span>
                </div>
                <p className="text-blue-800">{data.alternative_route_suggestion.reason}</p>
              </div>
              <div className="shrink-0 bg-white px-3 py-2 rounded-xl border border-blue-200 font-mono text-center">
                <span className="text-[10px] text-slate-500 block uppercase">Suggested Cap</span>
                <span className="font-black text-blue-700">
                  {data.alternative_route_suggestion.suggested_speed_cap_kmh} km/h • {data.alternative_route_suggestion.recommended_safety_reserve_percent}% Reserve
                </span>
              </div>
            </div>
          )}
        </div>
      )}
    </Card>
  );
};

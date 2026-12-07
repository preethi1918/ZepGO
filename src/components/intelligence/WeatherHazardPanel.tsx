import React, { useState, useEffect, useCallback } from 'react';
import { CloudRain, AlertTriangle, Navigation, RefreshCw, Info, ShieldCheck } from 'lucide-react';
import { Card } from '../ui/Card';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { PanelStateNotice } from './PanelStateNotice';
import { fetchHazardAnalysis, type HazardAnalyzeResponse } from '../../services/intelligenceApi';

export const WeatherHazardPanel: React.FC = () => {
  const [origin] = useState('Salem');
  const [destination] = useState('Coimbatore');
  const [temperatureC, setTemperatureC] = useState(32);
  const [rainfallMmHr, setRainfallMmHr] = useState(0);
  const [windSpeedKmh, setWindSpeedKmh] = useState(14);
  const [visibilityKm, setVisibilityKm] = useState(10);
  const [roadCondition, setRoadCondition] = useState<'good' | 'congested' | 'poor'>('good');
  const [floodReported, setFloodReported] = useState(false);

  const [data, setData] = useState<HazardAnalyzeResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const performFetch = useCallback(async () => {
    const res = await fetchHazardAnalysis({
      origin,
      destination,
      temperature_c: temperatureC,
      rainfall_mm_hr: rainfallMmHr,
      wind_speed_kmh: windSpeedKmh,
      visibility_km: visibilityKm,
      road_condition: roadCondition,
      flood_risk_reported: floodReported,
      base_energy_kwh: 20.8,
      use_live_apis: true,
    });
    if (res.isLive && res.data) {
      setData(res.data);
      setError(null);
    } else {
      setError(res.error || 'Could not reach weather & road hazard service');
    }
    setLoading(false);
  }, [origin, destination, temperatureC, rainfallMmHr, windSpeedKmh, visibilityKm, roadCondition, floodReported]);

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
            Evaluates rainfall, extreme temperature, visibility, corridor flood advisories, and route energy multipliers.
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
              setTemperatureC(41);
              setWindSpeedKmh(48);
              setVisibilityKm(1.2);
              setRoadCondition('poor');
              setFloodReported(true);
            }}
          >
            Test Storm Scenario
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
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 p-4 rounded-2xl bg-slate-50 border border-slate-200 text-xs">
        <div className="space-y-1">
          <div className="flex justify-between font-bold text-slate-700">
            <span>Rainfall</span>
            <span className="font-mono text-blue-700">{rainfallMmHr} mm/h</span>
          </div>
          <input type="range" min="0" max="40" step="1" value={rainfallMmHr} onChange={(e) => setRainfallMmHr(Number(e.target.value))} className="w-full accent-blue-600" />
        </div>

        <div className="space-y-1">
          <div className="flex justify-between font-bold text-slate-700">
            <span>Temperature</span>
            <span className="font-mono text-amber-700">{temperatureC}°C</span>
          </div>
          <input type="range" min="0" max="48" value={temperatureC} onChange={(e) => setTemperatureC(Number(e.target.value))} className="w-full accent-amber-600" />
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
          <input type="range" min="0.4" max="15" step="0.2" value={visibilityKm} onChange={(e) => setVisibilityKm(Number(e.target.value))} className="w-full accent-emerald-600" />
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
          {/* Source Notice */}
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-[11px] text-slate-600 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <span className="flex items-start gap-2">
              <Info className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
              <span>{data.data_sources.notice}</span>
            </span>
            <Badge variant={data.data_sources.is_live_weather ? 'success' : 'neutral'}>
              {data.data_sources.is_live_weather ? 'OpenWeather Live' : 'Manual / Baseline Mode'}
            </Badge>
          </div>

          {/* Energy Impact & Summary */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
              <span className="text-[10px] font-bold uppercase text-slate-500 block">Weather Energy Multiplier</span>
              <span className="text-2xl font-black text-slate-900 font-mono">
                {data.energy_adjustment.weather_energy_multiplier}x
              </span>
              <span className="text-[11px] text-slate-600 block">
                +{data.energy_adjustment.energy_increase_percent}% route demand ({data.energy_adjustment.base_energy_kwh} → {data.energy_adjustment.adjusted_energy_kwh} kWh)
              </span>
            </div>

            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
              <span className="text-[10px] font-bold uppercase text-slate-500 block">Active Weather Snapshot</span>
              <span className="text-lg font-black text-slate-900 block mt-0.5">
                {data.weather_snapshot.temperature_c}°C • {data.weather_snapshot.rainfall_mm_hr} mm/h
              </span>
              <span className="text-[11px] text-slate-500">
                Wind {data.weather_snapshot.wind_speed_kmh} km/h • Visibility {data.weather_snapshot.visibility_km} km
              </span>
            </div>

            <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200">
              <span className="text-[10px] font-bold uppercase text-emerald-700 block">Active Hazard Alerts</span>
              <span className="text-2xl font-black text-emerald-800 font-mono">
                {data.alerts.length}
              </span>
              <span className="text-[11px] text-emerald-700 block">
                {data.alerts.length === 0 ? 'Clear corridor conditions' : 'Review route safety advisories below'}
              </span>
            </div>
          </div>

          {/* Alerts */}
          {data.alerts.length === 0 ? (
            <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center gap-2 font-semibold">
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
              <span>No heavy rainfall, extreme thermal, flood, or road hazard alerts detected for {origin} → {destination}.</span>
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

          {/* Alternative Route Suggestion */}
          {data.alternative_route_suggestion && (
            <div className="p-4 rounded-2xl bg-blue-50 border border-blue-200 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="font-extrabold text-blue-900 flex items-center gap-1.5">
                  <Navigation className="w-4 h-4 text-blue-600" />
                  <span>Recommended Safe Route Adjustment: {data.alternative_route_suggestion.recommended_strategy}</span>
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

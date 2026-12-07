import React, { useState, useEffect, useCallback } from 'react';
import { Gauge, Zap, Info, RefreshCw, Award, ShieldCheck, AlertTriangle } from 'lucide-react';
import { Card } from '../ui/Card';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { PanelStateNotice } from './PanelStateNotice';
import {
  fetchDrivingBehaviourAnalysis,
  type DrivingBehaviourResponse
} from '../../services/intelligenceApi';
import { storage } from '../../utils/storage';

export const DrivingBehaviourPanel: React.FC = () => {
  const vehicle = storage.getVehicleData();
  const safetyReserve = storage.getSafetyReserve(); // Preserved at 18%

  const [inputMode, setInputMode] = useState<'manual' | 'demo'>('manual');
  const [avgSpeed, setAvgSpeed] = useState(72);
  const [maxSpeed, setMaxSpeed] = useState(96);
  const [harshAccel, setHarshAccel] = useState(3);
  const [harshBraking, setHarshBraking] = useState(2);
  const [regenUtil, setRegenUtil] = useState(68);
  const [sohPercent, setSohPercent] = useState(96);
  const [temperatureC, setTemperatureC] = useState(30);
  const [roadCondition, setRoadCondition] = useState<'good' | 'congested' | 'poor'>('good');

  const [data, setData] = useState<DrivingBehaviourResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isOffline, setIsOffline] = useState(false);

  const performFetch = useCallback(async () => {
    const ratedEff = vehicle.efficiency ? Number((1000 / vehicle.efficiency).toFixed(2)) : 6.8;
    const res = await fetchDrivingBehaviourAnalysis({
      vehicle_id: vehicle.id || 'v-nexon-ev-max',
      battery_capacity_kwh: vehicle.batteryCapacity || 40.5,
      current_soc_percent: vehicle.soc || 62,
      rated_efficiency_km_kwh: ratedEff,
      input_mode: inputMode,
      avg_speed_kmh: avgSpeed,
      max_speed_kmh: Math.max(avgSpeed, maxSpeed),
      harsh_acceleration_events_per_100km: harshAccel,
      harsh_braking_events_per_100km: harshBraking,
      regen_utilization_percent: regenUtil,
      idle_time_percent: 8,
      safety_reserve_percent: safetyReserve,
      soh_percent: sohPercent,
      temperature_c: temperatureC,
      weather_factor: roadCondition === 'poor' ? 1.15 : 1.0,
      road_condition: roadCondition,
      planned_distance_km: 142,
    });
    if (res.isLive && res.data) {
      setData(res.data);
      setError(null);
      setIsOffline(false);
    } else {
      setError(res.error || 'Could not reach driving behaviour service');
      setIsOffline(true);
    }
    setLoading(false);
  }, [
    vehicle.id,
    vehicle.batteryCapacity,
    vehicle.soc,
    vehicle.efficiency,
    safetyReserve,
    inputMode,
    avgSpeed,
    maxSpeed,
    harshAccel,
    harshBraking,
    regenUtil,
    sohPercent,
    temperatureC,
    roadCondition,
  ]);

  const runAnalysis = useCallback(async () => {
    setLoading(true);
    setError(null);
    await performFetch();
  }, [performFetch]);

  useEffect(() => {
    void performFetch();
  }, [performFetch]);

  const applyDemoPreset = (preset: 'eco' | 'aggressive') => {
    setInputMode('demo');
    if (preset === 'eco') {
      setAvgSpeed(66);
      setMaxSpeed(80);
      setHarshAccel(1);
      setHarshBraking(1);
      setRegenUtil(84);
      setRoadCondition('good');
    } else {
      setAvgSpeed(108);
      setMaxSpeed(132);
      setHarshAccel(12);
      setHarshBraking(10);
      setRegenUtil(36);
      setRoadCondition('poor');
    }
  };

  return (
    <Card variant="solid" className="p-6 space-y-5 bg-white border-slate-200">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <Gauge className="w-4 h-4 text-blue-600" />
            <h3 className="text-sm font-black text-slate-900 uppercase tracking-wider">
              AI Driving Behaviour Analytics & Personalised Range
            </h3>
          </div>
          <p className="text-xs text-slate-500">
            Scores smoothness, braking recovery, and speed consistency while integrating battery SOH, weather, and your {safetyReserve}% safety reserve.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Badge variant={isOffline ? 'warning' : 'info'}>
            {isOffline ? 'Backend Offline' : inputMode === 'demo' ? 'Demo Telemetry Mode' : 'Manual Input Mode'}
          </Badge>
          <Button variant="secondary" size="sm" onClick={() => applyDemoPreset('eco')}>
            Eco Preset
          </Button>
          <Button variant="secondary" size="sm" onClick={() => applyDemoPreset('aggressive')}>
            Aggressive Preset
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={() => void runAnalysis()}
            isLoading={loading}
            leftIcon={<RefreshCw className="w-3.5 h-3.5" />}
          >
            Analyze
          </Button>
        </div>
      </div>

      {/* Driving & Environmental Controls */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 p-4 rounded-2xl bg-slate-50 border border-slate-200 text-xs">
        <div className="space-y-1">
          <div className="flex justify-between font-bold text-slate-700">
            <span>Avg Speed</span>
            <span className="font-mono text-slate-900">{avgSpeed} km/h</span>
          </div>
          <input
            type="range"
            min="30"
            max="130"
            value={avgSpeed}
            onChange={(e) => { setInputMode('manual'); setAvgSpeed(Number(e.target.value)); }}
            className="w-full accent-blue-600"
          />
        </div>

        <div className="space-y-1">
          <div className="flex justify-between font-bold text-slate-700">
            <span>Peak Speed</span>
            <span className="font-mono text-slate-900">{Math.max(avgSpeed, maxSpeed)} km/h</span>
          </div>
          <input
            type="range"
            min="45"
            max="160"
            value={Math.max(avgSpeed, maxSpeed)}
            onChange={(e) => { setInputMode('manual'); setMaxSpeed(Number(e.target.value)); }}
            className="w-full accent-blue-600"
          />
        </div>

        <div className="space-y-1">
          <div className="flex justify-between font-bold text-slate-700">
            <span>Harsh Accel /100km</span>
            <span className="font-mono text-amber-700">{harshAccel}</span>
          </div>
          <input
            type="range"
            min="0"
            max="20"
            value={harshAccel}
            onChange={(e) => { setInputMode('manual'); setHarshAccel(Number(e.target.value)); }}
            className="w-full accent-amber-600"
          />
        </div>

        <div className="space-y-1">
          <div className="flex justify-between font-bold text-slate-700">
            <span>Harsh Brake /100km</span>
            <span className="font-mono text-rose-700">{harshBraking}</span>
          </div>
          <input
            type="range"
            min="0"
            max="20"
            value={harshBraking}
            onChange={(e) => { setInputMode('manual'); setHarshBraking(Number(e.target.value)); }}
            className="w-full accent-rose-600"
          />
        </div>

        <div className="space-y-1">
          <div className="flex justify-between font-bold text-slate-700">
            <span>Regen Utilization</span>
            <span className="font-mono text-emerald-700">{regenUtil}%</span>
          </div>
          <input
            type="range"
            min="10"
            max="95"
            value={regenUtil}
            onChange={(e) => { setInputMode('manual'); setRegenUtil(Number(e.target.value)); }}
            className="w-full accent-emerald-600"
          />
        </div>

        <div className="space-y-1">
          <div className="flex justify-between font-bold text-slate-700">
            <span>Battery Health (SOH)</span>
            <span className="font-mono text-slate-900">{sohPercent}%</span>
          </div>
          <input
            type="range"
            min="70"
            max="100"
            value={sohPercent}
            onChange={(e) => setSohPercent(Number(e.target.value))}
            className="w-full accent-emerald-600"
          />
        </div>

        <div className="space-y-1">
          <div className="flex justify-between font-bold text-slate-700">
            <span>Ambient Temp</span>
            <span className="font-mono text-amber-700">{temperatureC}°C</span>
          </div>
          <input
            type="range"
            min="-5"
            max="46"
            value={temperatureC}
            onChange={(e) => setTemperatureC(Number(e.target.value))}
            className="w-full accent-amber-600"
          />
        </div>

        <div className="space-y-1">
          <div className="flex justify-between font-bold text-slate-700">
            <span>Road & Weather</span>
            <span className="font-mono text-slate-700 capitalize">{roadCondition}</span>
          </div>
          <select
            value={roadCondition}
            onChange={(e) => setRoadCondition(e.target.value as 'good' | 'congested' | 'poor')}
            className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-semibold text-slate-800"
          >
            <option value="good">Clear Highway (1.0x)</option>
            <option value="congested">Heavy Traffic</option>
            <option value="poor">Severe Weather / Rough</option>
          </select>
        </div>
      </div>

      <PanelStateNotice
        loading={loading}
        error={error}
        isEmpty={!loading && !error && !data}
        emptyLabel="Adjust driving parameters or click Analyze to compute your personalised efficiency profile."
        onRetry={() => void runAnalysis()}
      />

      {!loading && !error && data && (
        <div className="space-y-5">
          {/* Data Provenance & Simulation Notice */}
          <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200 text-[11px] text-amber-900 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-start gap-2">
              <Info className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <span>{data.telemetry_notice}</span>
            </div>
            <div className="flex flex-wrap gap-1.5 shrink-0">
              <Badge variant={data.is_telemetry_simulated ? 'warning' : 'success'}>
                {data.personalized_range.data_mode === 'historical_calibrated' ? 'Historical Calibrated' : 'Baseline Simulation'}
              </Badge>
              {data.telemetry_completeness && (
                <Badge variant="info">{data.telemetry_completeness.replace('_', ' ')}</Badge>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
            {/* Score Hero & Range Delta */}
            <div className="lg:col-span-4 p-5 rounded-2xl bg-slate-900 text-white flex flex-col justify-between space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-400">
                  Driver Efficiency Score
                </span>
                <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 font-black text-xs border border-emerald-500/40">
                  Grade {data.efficiency_grade}
                </span>
              </div>
              <div>
                <div className="text-4xl font-black font-mono">
                  {data.efficiency_score}
                  <span className="text-base text-slate-400 font-normal"> / 100</span>
                </div>
                <div className="text-xs font-bold text-emerald-300 mt-1 flex items-center gap-1.5">
                  <Award className="w-4 h-4" />
                  <span>Classification: {data.driving_style}</span>
                </div>
              </div>
              <div className="pt-3 border-t border-slate-700 text-xs space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-slate-300">Baseline vs Personalised:</span>
                  <span className="font-mono font-bold text-white">
                    {data.personalized_range.baseline_realistic_range_km} →{' '}
                    <span className={data.personalized_range.range_delta_km >= 0 ? 'text-emerald-400' : 'text-amber-400'}>
                      {data.personalized_range.personalized_range_km} km
                    </span>
                  </span>
                </div>
                {data.energy_consumption_metrics && (
                  <div className="flex items-center justify-between text-[11px] text-slate-300">
                    <span>Consumption Rate:</span>
                    <span className="font-mono font-bold">
                      {data.energy_consumption_metrics.driving_consumption_wh_km} Wh/km
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* 3 Behaviour Sub-Scores */}
            <div className="lg:col-span-8 grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
                <span className="text-[10px] font-bold uppercase text-slate-500 block">Acceleration</span>
                <div className="text-2xl font-black text-slate-900 font-mono">{data.acceleration_analysis.score}/100</div>
                <div className="flex flex-wrap gap-1.5">
                  <Badge variant={data.acceleration_analysis.score >= 80 ? 'success' : 'warning'}>
                    {data.acceleration_analysis.rating}
                  </Badge>
                  {typeof data.acceleration_analysis.smoothness_percent === 'number' && (
                    <Badge variant="info">Smoothness {data.acceleration_analysis.smoothness_percent}%</Badge>
                  )}
                </div>
                <p className="text-[11px] text-slate-600">{data.acceleration_analysis.insight}</p>
              </div>

              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
                <span className="text-[10px] font-bold uppercase text-slate-500 block">Braking & Regen</span>
                <div className="text-2xl font-black text-slate-900 font-mono">{data.braking_analysis.score}/100</div>
                <div className="flex flex-wrap gap-1.5">
                  <Badge variant={data.braking_analysis.score >= 80 ? 'success' : 'warning'}>
                    {data.braking_analysis.rating}
                  </Badge>
                  {data.braking_analysis.regen_efficiency_label && (
                    <Badge variant="info">{data.braking_analysis.regen_efficiency_label}</Badge>
                  )}
                </div>
                <p className="text-[11px] text-slate-600">{data.braking_analysis.insight}</p>
              </div>

              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
                <span className="text-[10px] font-bold uppercase text-slate-500 block">Speed Pattern</span>
                <div className="text-2xl font-black text-slate-900 font-mono">{data.speed_pattern_analysis.score}/100</div>
                <div className="flex flex-wrap gap-1.5">
                  <Badge variant={data.speed_pattern_analysis.score >= 80 ? 'success' : 'warning'}>
                    Aero +{data.speed_pattern_analysis.aero_drag_penalty_percent}%
                  </Badge>
                  {typeof data.speed_pattern_analysis.speed_consistency_percent === 'number' && (
                    <Badge variant="info">Consistency {data.speed_pattern_analysis.speed_consistency_percent}%</Badge>
                  )}
                </div>
                <p className="text-[11px] text-slate-600">{data.speed_pattern_analysis.insight}</p>
              </div>
            </div>
          </div>

          {/* Personalised Range & Safety Reserve Summary */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
              <span className="text-[10px] uppercase font-bold text-slate-500 block">Baseline Range</span>
              <div className="text-lg font-black text-slate-900 font-mono">
                {data.personalized_range.baseline_realistic_range_km} km
              </div>
              <span className="text-[10px] text-slate-500">At {sohPercent}% pack SOH</span>
            </div>

            <div className="p-3.5 rounded-xl bg-blue-50 border border-blue-200">
              <span className="text-[10px] uppercase font-bold text-blue-700 block">Personalised Range</span>
              <div className="text-lg font-black text-blue-900 font-mono">
                {data.personalized_range.personalized_range_km} km{' '}
                <span className="text-xs font-bold">
                  ({data.personalized_range.range_delta_km >= 0 ? '+' : ''}{data.personalized_range.range_delta_km} km)
                </span>
              </div>
              <span className="text-[10px] text-blue-700">
                Proj Eff: {data.personalized_range.projected_efficiency_km_kwh} km/kWh
              </span>
            </div>

            <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200">
              <span className="text-[10px] uppercase font-bold text-emerald-700 flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Safe Range ({safetyReserve}% Reserve)</span>
              </span>
              <div className="text-lg font-black text-emerald-800 font-mono">
                {data.personalized_range.safe_reachable_range_km ?? '--'} km
              </div>
              <span className="text-[10px] text-emerald-700">Protects mandatory {safetyReserve}% emergency margin</span>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
              <span className="text-[10px] uppercase font-bold text-slate-500 block">
                Arrival SOC ({data.personalized_range.evaluated_distance_km ?? 142} km)
              </span>
              <div className={`text-lg font-black font-mono ${
                (data.personalized_range.predicted_arrival_soc_percent ?? 0) < safetyReserve
                  ? 'text-rose-700'
                  : 'text-emerald-700'
              }`}>
                {data.personalized_range.predicted_arrival_soc_percent ?? '--'}%
              </div>
              <span className="text-[10px] text-slate-500">
                Confidence: {data.personalized_range.range_confidence_percent ?? 75}%
              </span>
            </div>
          </div>

          {/* Identified Inefficient Patterns */}
          {data.identified_inefficient_patterns && data.identified_inefficient_patterns.length > 0 && (
            <div className="p-3.5 rounded-2xl bg-rose-50/60 border border-rose-200 text-xs space-y-2">
              <div className="font-bold text-rose-900 flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 text-rose-600" />
                <span>Detected Inefficient Driving Patterns</span>
              </div>
              <ul className="list-disc pl-5 space-y-1 text-rose-900">
                {data.identified_inefficient_patterns.map((pattern) => (
                  <li key={pattern}>{pattern}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Explainable AI Recommendations */}
          <div className="p-4 rounded-2xl bg-emerald-50/50 border border-emerald-200 text-xs space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
              <div className="font-extrabold text-emerald-900 flex items-center gap-1.5">
                <Zap className="w-4 h-4 text-emerald-600" />
                <span>Explainable Driving & Route Recommendations</span>
              </div>
              {data.personalized_range.range_confidence_label && (
                <span className="text-[11px] font-semibold text-emerald-800">
                  {data.personalized_range.range_confidence_label}
                </span>
              )}
            </div>

            {data.recommendations && data.recommendations.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {data.recommendations.map((rec) => (
                  <div key={rec.id} className="p-3 rounded-xl bg-white border border-emerald-200 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-extrabold text-slate-900">{rec.title}</span>
                      <Badge
                        variant={rec.priority === 'LOW' ? 'success' : 'warning'}
                        className={rec.priority === 'HIGH' ? 'bg-rose-50 text-rose-700 border-rose-200' : undefined}
                      >
                        {rec.priority} Priority
                      </Badge>
                    </div>
                    <p className="text-[11px] text-slate-700">
                      <strong className="text-slate-900">Reason:</strong> {rec.reason}
                    </p>
                    <p className="text-[11px] text-emerald-800">
                      <strong className="text-emerald-900">Benefit:</strong> {rec.expected_benefit}
                    </p>
                    <div className="text-[10px] text-slate-500 font-mono pt-1 border-t border-slate-100 flex flex-wrap justify-between gap-1">
                      <span>Input: {rec.supporting_input}</span>
                      <span>Source: {rec.data_source}</span>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <ul className="list-disc pl-5 space-y-1 text-slate-700">
                {data.insights.map((tip) => (
                  <li key={tip}>{tip}</li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </Card>
  );
};

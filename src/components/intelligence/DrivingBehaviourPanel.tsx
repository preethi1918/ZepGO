import React, { useState, useEffect, useCallback } from 'react';
import { Gauge, Zap, Info, RefreshCw, Award, ShieldCheck, AlertTriangle } from 'lucide-react';
import { Card } from '../ui/Card';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { PanelStateNotice } from './PanelStateNotice';
import {
  fetchDrivingBehaviourAnalysis,
  type DrivingBehaviourResponse,
} from '../../services/intelligenceApi';
import { useAuth } from '../../context/AuthContext';

export const DrivingBehaviourPanel: React.FC = () => {
  const { activeVehicle, safetyReserve } = useAuth();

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

  const vehicleId = activeVehicle?.id || 'baseline-ev';
  const batteryCap = activeVehicle?.batteryCapacity || 40.5;
  const currentSoc = activeVehicle?.soc ?? 75;
  const ratedEff = activeVehicle?.efficiency ? Number((1000 / activeVehicle.efficiency).toFixed(2)) : 6.8;

  const performFetch = useCallback(async () => {
    const res = await fetchDrivingBehaviourAnalysis({
      vehicle_id: vehicleId,
      battery_capacity_kwh: batteryCap,
      current_soc_percent: currentSoc,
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
    vehicleId,
    batteryCap,
    currentSoc,
    ratedEff,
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
    <Card variant="solid" className="p-6 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#233653] pb-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <Gauge className="w-4 h-4 text-[#3B82F6]" />
            <h3 className="text-sm font-bold text-[#F8FAFC] uppercase tracking-wider">
              AI Driving Behaviour Analytics & Personalised Range
            </h3>
          </div>
          <p className="text-xs text-[#94A3B8]">
            Scores smoothness, braking recovery, and speed consistency while integrating battery SOH, weather, and your {safetyReserve}% safety reserve.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Badge variant={isOffline ? 'warning' : 'info'}>
            {isOffline ? 'Backend Offline' : inputMode === 'demo' ? 'Preset Stress Test' : 'User Input Mode'}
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

      {/* Controls */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 p-4 rounded-2xl bg-[#0D1528] border border-[#233653] text-xs">
        <div className="space-y-1">
          <div className="flex justify-between font-semibold text-[#F8FAFC]">
            <span>Avg Speed</span>
            <span className="font-mono text-[#22D3EE] tabular-nums">{avgSpeed} km/h</span>
          </div>
          <input
            type="range"
            min="30"
            max="130"
            value={avgSpeed}
            onChange={(e) => {
              setInputMode('manual');
              setAvgSpeed(Number(e.target.value));
            }}
            className="w-full accent-[#3B82F6]"
          />
        </div>

        <div className="space-y-1">
          <div className="flex justify-between font-semibold text-[#F8FAFC]">
            <span>Peak Speed</span>
            <span className="font-mono text-[#3B82F6] tabular-nums">{Math.max(avgSpeed, maxSpeed)} km/h</span>
          </div>
          <input
            type="range"
            min="45"
            max="160"
            value={Math.max(avgSpeed, maxSpeed)}
            onChange={(e) => {
              setInputMode('manual');
              setMaxSpeed(Number(e.target.value));
            }}
            className="w-full accent-[#3B82F6]"
          />
        </div>

        <div className="space-y-1">
          <div className="flex justify-between font-semibold text-[#F8FAFC]">
            <span>Harsh Accel /100km</span>
            <span className="font-mono text-[#F59E0B] tabular-nums">{harshAccel}</span>
          </div>
          <input
            type="range"
            min="0"
            max="20"
            value={harshAccel}
            onChange={(e) => {
              setInputMode('manual');
              setHarshAccel(Number(e.target.value));
            }}
            className="w-full accent-[#F59E0B]"
          />
        </div>

        <div className="space-y-1">
          <div className="flex justify-between font-semibold text-[#F8FAFC]">
            <span>Harsh Brake /100km</span>
            <span className="font-mono text-[#EF4444] tabular-nums">{harshBraking}</span>
          </div>
          <input
            type="range"
            min="0"
            max="20"
            value={harshBraking}
            onChange={(e) => {
              setInputMode('manual');
              setHarshBraking(Number(e.target.value));
            }}
            className="w-full accent-[#EF4444]"
          />
        </div>

        <div className="space-y-1">
          <div className="flex justify-between font-semibold text-[#F8FAFC]">
            <span>Regen Utilization</span>
            <span className="font-mono text-[#22C55E] tabular-nums">{regenUtil}%</span>
          </div>
          <input
            type="range"
            min="10"
            max="95"
            value={regenUtil}
            onChange={(e) => {
              setInputMode('manual');
              setRegenUtil(Number(e.target.value));
            }}
            className="w-full accent-[#22C55E]"
          />
        </div>

        <div className="space-y-1">
          <div className="flex justify-between font-semibold text-[#F8FAFC]">
            <span>Battery Health (SOH)</span>
            <span className="font-mono text-[#F8FAFC] tabular-nums">{sohPercent}%</span>
          </div>
          <input
            type="range"
            min="70"
            max="100"
            value={sohPercent}
            onChange={(e) => setSohPercent(Number(e.target.value))}
            className="w-full accent-[#22C55E]"
          />
        </div>

        <div className="space-y-1">
          <div className="flex justify-between font-semibold text-[#F8FAFC]">
            <span>Ambient Temp</span>
            <span className="font-mono text-[#F59E0B] tabular-nums">{temperatureC}°C</span>
          </div>
          <input
            type="range"
            min="-5"
            max="46"
            value={temperatureC}
            onChange={(e) => setTemperatureC(Number(e.target.value))}
            className="w-full accent-[#F59E0B]"
          />
        </div>

        <div className="space-y-1">
          <div className="flex justify-between font-semibold text-[#F8FAFC]">
            <span>Road & Weather</span>
            <span className="font-mono text-[#94A3B8] capitalize">{roadCondition}</span>
          </div>
          <select
            value={roadCondition}
            onChange={(e) => setRoadCondition(e.target.value as 'good' | 'congested' | 'poor')}
            className="w-full rounded-lg border border-[#233653] bg-[#111D33] px-2 py-1.5 text-xs font-semibold text-[#F8FAFC] outline-none focus:border-[#3B82F6]"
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
          <div className="p-3 rounded-xl bg-[#F59E0B]/10 border border-[#F59E0B]/35 text-[11px] text-[#FCD34D] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-start gap-2">
              <Info className="w-4 h-4 text-[#F59E0B] shrink-0 mt-0.5" />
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
            <div className="lg:col-span-4 p-5 rounded-2xl bg-[#172642] border border-[#3B82F6]/40 text-[#F8FAFC] flex flex-col justify-between space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#22D3EE]">
                  Driver Efficiency Score
                </span>
                <Badge variant="success">Grade {data.efficiency_grade}</Badge>
              </div>
              <div>
                <div className="text-4xl font-extrabold font-mono tabular-nums">
                  {data.efficiency_score}
                  <span className="text-base text-[#94A3B8] font-normal"> / 100</span>
                </div>
                <div className="text-xs font-semibold text-[#22D3EE] mt-1 flex items-center gap-1.5">
                  <Award className="w-4 h-4" />
                  <span>Classification: {data.driving_style}</span>
                </div>
              </div>
              <div className="pt-3 border-t border-[#233653] text-xs space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[#94A3B8]">Baseline vs Personalised:</span>
                  <span className="font-mono font-bold text-[#F8FAFC] tabular-nums">
                    {data.personalized_range.baseline_realistic_range_km} →{' '}
                    <span className={data.personalized_range.range_delta_km >= 0 ? 'text-[#22C55E]' : 'text-[#F59E0B]'}>
                      {data.personalized_range.personalized_range_km} km
                    </span>
                  </span>
                </div>
                {data.energy_consumption_metrics && (
                  <div className="flex items-center justify-between text-[11px] text-[#94A3B8]">
                    <span>Consumption Rate:</span>
                    <span className="font-mono font-bold text-[#F8FAFC] tabular-nums">
                      {data.energy_consumption_metrics.driving_consumption_wh_km} Wh/km
                    </span>
                  </div>
                )}
              </div>
            </div>

            <div className="lg:col-span-8 grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="p-4 rounded-2xl bg-[#0D1528] border border-[#233653] space-y-2">
                <span className="text-[10px] font-bold uppercase text-[#94A3B8] block">Acceleration</span>
                <div className="text-2xl font-extrabold text-[#F8FAFC] font-mono tabular-nums">
                  {data.acceleration_analysis.score}/100
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <Badge variant={data.acceleration_analysis.score >= 80 ? 'success' : 'warning'}>
                    {data.acceleration_analysis.rating}
                  </Badge>
                  {typeof data.acceleration_analysis.smoothness_percent === 'number' && (
                    <Badge variant="info">Smoothness {data.acceleration_analysis.smoothness_percent}%</Badge>
                  )}
                </div>
                <p className="text-[11px] text-[#94A3B8]">{data.acceleration_analysis.insight}</p>
              </div>

              <div className="p-4 rounded-2xl bg-[#0D1528] border border-[#233653] space-y-2">
                <span className="text-[10px] font-bold uppercase text-[#94A3B8] block">Braking & Regen</span>
                <div className="text-2xl font-extrabold text-[#F8FAFC] font-mono tabular-nums">
                  {data.braking_analysis.score}/100
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <Badge variant={data.braking_analysis.score >= 80 ? 'success' : 'warning'}>
                    {data.braking_analysis.rating}
                  </Badge>
                  {data.braking_analysis.regen_efficiency_label && (
                    <Badge variant="info">{data.braking_analysis.regen_efficiency_label}</Badge>
                  )}
                </div>
                <p className="text-[11px] text-[#94A3B8]">{data.braking_analysis.insight}</p>
              </div>

              <div className="p-4 rounded-2xl bg-[#0D1528] border border-[#233653] space-y-2">
                <span className="text-[10px] font-bold uppercase text-[#94A3B8] block">Speed Pattern</span>
                <div className="text-2xl font-extrabold text-[#F8FAFC] font-mono tabular-nums">
                  {data.speed_pattern_analysis.score}/100
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <Badge variant={data.speed_pattern_analysis.score >= 80 ? 'success' : 'warning'}>
                    Aero +{data.speed_pattern_analysis.aero_drag_penalty_percent}%
                  </Badge>
                  {typeof data.speed_pattern_analysis.speed_consistency_percent === 'number' && (
                    <Badge variant="info">Consistency {data.speed_pattern_analysis.speed_consistency_percent}%</Badge>
                  )}
                </div>
                <p className="text-[11px] text-[#94A3B8]">{data.speed_pattern_analysis.insight}</p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="p-3.5 rounded-xl bg-[#0D1528] border border-[#233653]">
              <span className="text-[10px] uppercase font-bold text-[#94A3B8] block">Baseline Range</span>
              <div className="text-lg font-extrabold text-[#F8FAFC] font-mono tabular-nums">
                {data.personalized_range.baseline_realistic_range_km} km
              </div>
              <span className="text-[10px] text-[#94A3B8]">At {sohPercent}% pack SOH</span>
            </div>

            <div className="p-3.5 rounded-xl bg-[#0D1528] border border-[#3B82F6]/35">
              <span className="text-[10px] uppercase font-bold text-[#3B82F6] block">Personalised Range</span>
              <div className="text-lg font-extrabold text-[#F8FAFC] font-mono tabular-nums">
                {data.personalized_range.personalized_range_km} km{' '}
                <span className="text-xs font-bold text-[#22D3EE]">
                  ({data.personalized_range.range_delta_km >= 0 ? '+' : ''}
                  {data.personalized_range.range_delta_km} km)
                </span>
              </div>
              <span className="text-[10px] text-[#94A3B8]">
                Proj Eff: {data.personalized_range.projected_efficiency_km_kwh} km/kWh
              </span>
            </div>

            <div className="p-3.5 rounded-xl bg-[#0D1528] border border-[#22C55E]/35">
              <span className="text-[10px] uppercase font-bold text-[#22C55E] flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Safe Range ({safetyReserve}% Reserve)</span>
              </span>
              <div className="text-lg font-extrabold text-[#F8FAFC] font-mono tabular-nums">
                {data.personalized_range.safe_reachable_range_km ?? '--'} km
              </div>
              <span className="text-[10px] text-[#94A3B8]">Protects {safetyReserve}% safety reserve</span>
            </div>

            <div className="p-3.5 rounded-xl bg-[#0D1528] border border-[#233653]">
              <span className="text-[10px] uppercase font-bold text-[#94A3B8] block">
                Arrival SOC ({data.personalized_range.evaluated_distance_km ?? 142} km)
              </span>
              <div
                className={`text-lg font-extrabold font-mono tabular-nums ${
                  (data.personalized_range.predicted_arrival_soc_percent ?? 0) < safetyReserve
                    ? 'text-[#EF4444]'
                    : 'text-[#22C55E]'
                }`}
              >
                {data.personalized_range.predicted_arrival_soc_percent ?? '--'}%
              </div>
              <span className="text-[10px] text-[#94A3B8]">
                Confidence: {data.personalized_range.range_confidence_percent ?? 75}%
              </span>
            </div>
          </div>

          {data.identified_inefficient_patterns && data.identified_inefficient_patterns.length > 0 && (
            <div className="p-3.5 rounded-2xl bg-[#EF4444]/10 border border-[#EF4444]/35 text-xs space-y-2">
              <div className="font-bold text-[#F8FAFC] flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 text-[#EF4444]" />
                <span>Detected Inefficient Driving Patterns</span>
              </div>
              <ul className="list-disc pl-5 space-y-1 text-[#FCA5A5]">
                {data.identified_inefficient_patterns.map((pattern) => (
                  <li key={pattern}>{pattern}</li>
                ))}
              </ul>
            </div>
          )}

          <div className="p-4 rounded-2xl bg-[#0D1528] border border-[#233653] text-xs space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
              <div className="font-bold text-[#F8FAFC] flex items-center gap-1.5">
                <Zap className="w-4 h-4 text-[#22D3EE]" />
                <span>Explainable Driving & Route Recommendations</span>
              </div>
              {data.personalized_range.range_confidence_label && (
                <span className="text-[11px] font-semibold text-[#22D3EE]">
                  {data.personalized_range.range_confidence_label}
                </span>
              )}
            </div>

            {data.recommendations && data.recommendations.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {data.recommendations.map((rec) => (
                  <div key={rec.id} className="p-3 rounded-xl bg-[#111D33] border border-[#233653] space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-[#F8FAFC]">{rec.title}</span>
                      <Badge variant={rec.priority === 'LOW' ? 'success' : rec.priority === 'HIGH' ? 'error' : 'warning'}>
                        {rec.priority} Priority
                      </Badge>
                    </div>
                    <p className="text-[11px] text-[#94A3B8]">
                      <strong className="text-[#F8FAFC]">Reason:</strong> {rec.reason}
                    </p>
                    <p className="text-[11px] text-[#22C55E]">
                      <strong>Benefit:</strong> {rec.expected_benefit}
                    </p>
                    <div className="text-[10px] text-[#64748B] font-mono pt-1 border-t border-[#233653] flex flex-wrap justify-between gap-1">
                      <span>Input: {rec.supporting_input}</span>
                      <span>Source: {rec.data_source}</span>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <ul className="list-disc pl-5 space-y-1 text-[#94A3B8]">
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

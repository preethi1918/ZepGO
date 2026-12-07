import React, { useState, useEffect, useCallback } from 'react';
import { Gauge, Zap, Info, RefreshCw, Award } from 'lucide-react';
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
  const safetyReserve = storage.getSafetyReserve();

  const [inputMode, setInputMode] = useState<'manual' | 'demo'>('manual');
  const [avgSpeed, setAvgSpeed] = useState(72);
  const [maxSpeed, setMaxSpeed] = useState(96);
  const [harshAccel, setHarshAccel] = useState(3);
  const [harshBraking, setHarshBraking] = useState(2);
  const [regenUtil, setRegenUtil] = useState(68);

  const [data, setData] = useState<DrivingBehaviourResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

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
    });
    if (res.isLive && res.data) {
      setData(res.data);
      setError(null);
    } else {
      setError(res.error || 'Could not reach driving behaviour service');
    }
    setLoading(false);
  }, [vehicle.id, vehicle.batteryCapacity, vehicle.soc, vehicle.efficiency, safetyReserve, inputMode, avgSpeed, maxSpeed, harshAccel, harshBraking, regenUtil]);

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
    } else {
      setAvgSpeed(108);
      setMaxSpeed(132);
      setHarshAccel(12);
      setHarshBraking(10);
      setRegenUtil(36);
    }
  };

  return (
    <Card variant="solid" className="p-6 space-y-5 bg-white border-slate-200">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <Gauge className="w-4 h-4 text-blue-600" />
            <h3 className="text-sm font-black text-slate-900 uppercase tracking-wider">
              AI Driving Behaviour Analytics & Personalized Range
            </h3>
          </div>
          <p className="text-xs text-slate-500">
            Scores acceleration smoothness, braking recovery, and speed patterns to personalize EV range forecasts.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="info">{inputMode === 'demo' ? 'Demo Telemetry Mode' : 'Manual Input Mode'}</Badge>
          <Button variant="secondary" size="sm" onClick={() => applyDemoPreset('eco')}>
            Eco Preset
          </Button>
          <Button variant="secondary" size="sm" onClick={() => applyDemoPreset('aggressive')}>
            Spirited Preset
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
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 p-4 rounded-2xl bg-slate-50 border border-slate-200 text-xs">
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
      </div>

      <PanelStateNotice loading={loading} error={error} isEmpty={!loading && !error && !data} onRetry={() => void runAnalysis()} />

      {!loading && !error && data && (
        <div className="space-y-5">
          <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200 text-[11px] text-amber-900 flex items-start gap-2">
            <Info className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <span>{data.telemetry_notice}</span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
            {/* Score Hero */}
            <div className="lg:col-span-4 p-5 rounded-2xl bg-slate-900 text-white flex flex-col justify-between space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-400">
                  Energy Efficiency Score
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
                  <span>Style: {data.driving_style}</span>
                </div>
              </div>
              <div className="pt-3 border-t border-slate-700 text-xs flex items-center justify-between">
                <span className="text-slate-300">Personalized Range:</span>
                <span className="font-mono font-black text-emerald-400">
                  {data.personalized_range.personalized_range_km} km ({data.personalized_range.range_delta_km >= 0 ? '+' : ''}
                  {data.personalized_range.range_delta_km} km)
                </span>
              </div>
            </div>

            {/* 3 Behaviour Sub-Scores */}
            <div className="lg:col-span-8 grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
                <span className="text-[10px] font-bold uppercase text-slate-500 block">Acceleration</span>
                <div className="text-2xl font-black text-slate-900 font-mono">{data.acceleration_analysis.score}/100</div>
                <Badge variant={data.acceleration_analysis.score >= 80 ? 'success' : 'warning'}>
                  {data.acceleration_analysis.rating}
                </Badge>
                <p className="text-[11px] text-slate-600">{data.acceleration_analysis.insight}</p>
              </div>

              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
                <span className="text-[10px] font-bold uppercase text-slate-500 block">Braking & Regen</span>
                <div className="text-2xl font-black text-slate-900 font-mono">{data.braking_analysis.score}/100</div>
                <Badge variant={data.braking_analysis.score >= 80 ? 'success' : 'warning'}>
                  {data.braking_analysis.rating}
                </Badge>
                <p className="text-[11px] text-slate-600">{data.braking_analysis.insight}</p>
              </div>

              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
                <span className="text-[10px] font-bold uppercase text-slate-500 block">Speed Pattern</span>
                <div className="text-2xl font-black text-slate-900 font-mono">{data.speed_pattern_analysis.score}/100</div>
                <Badge variant={data.speed_pattern_analysis.score >= 80 ? 'success' : 'warning'}>
                  Aero +{data.speed_pattern_analysis.aero_drag_penalty_percent}%
                </Badge>
                <p className="text-[11px] text-slate-600">{data.speed_pattern_analysis.insight}</p>
              </div>
            </div>
          </div>

          {/* Coaching Insights */}
          <div className="p-4 rounded-2xl bg-emerald-50/50 border border-emerald-200 text-xs space-y-1.5">
            <div className="font-extrabold text-emerald-900 flex items-center gap-1.5">
              <Zap className="w-4 h-4 text-emerald-600" />
              <span>Personalized Driving Insights (Projected Eff: {data.personalized_range.projected_efficiency_km_kwh} km/kWh)</span>
            </div>
            <ul className="list-disc pl-5 space-y-1 text-slate-700">
              {data.insights.map((tip) => (
                <li key={tip}>{tip}</li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </Card>
  );
};

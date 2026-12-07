import React, { useState, useEffect, useCallback } from 'react';
import {
  ArrowDownRight,
  BatteryCharging,
  RefreshCw,
  CheckCircle2,
  ShieldAlert,
  Route,
  Info
} from 'lucide-react';
import { Card } from '../ui/Card';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { PanelStateNotice } from './PanelStateNotice';
import {
  fetchRegenAnalysis,
  fetchRouteComparison,
  type RegenAnalyzeResponse,
  type RouteCompareResponse
} from '../../services/intelligenceApi';
import { storage } from '../../utils/storage';

interface RegenEnergyPanelProps {
  distanceKm: number;
  currentSoc: number;
  batteryCapacityKwh: number;
  vehicleEfficiencyKmKwh: number;
  avgSpeedKmh: number;
  trafficFactor: number;
  tempCelsius: number;
  elevationGainM: number;
  acActive: boolean;
}

export const RegenEnergyPanel: React.FC<RegenEnergyPanelProps> = ({
  distanceKm,
  currentSoc,
  batteryCapacityKwh,
  vehicleEfficiencyKmKwh,
  avgSpeedKmh,
  trafficFactor,
  tempCelsius,
  elevationGainM,
  acActive,
}) => {
  const safetyReserve = storage.getSafetyReserve();
  const [elevationLossM, setElevationLossM] = useState(140);
  const [numStops, setNumStops] = useState(3);
  const [regenLevel, setRegenLevel] = useState<'off' | 'low' | 'standard' | 'high'>('standard');
  const [roadCondition, setRoadCondition] = useState<'good' | 'congested' | 'poor'>('good');

  const [data, setData] = useState<RegenAnalyzeResponse | null>(null);
  const [routeComp, setRouteComp] = useState<RouteCompareResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const performFetch = useCallback(async () => {
    const [regenRes, compRes] = await Promise.all([
      fetchRegenAnalysis({
        distance_km: distanceKm,
        current_soc_percent: currentSoc,
        battery_capacity_kwh: batteryCapacityKwh,
        vehicle_efficiency_km_kwh: vehicleEfficiencyKmKwh,
        elevation_gain_m: elevationGainM,
        elevation_loss_m: elevationLossM,
        avg_speed_kmh: avgSpeedKmh,
        traffic_factor: trafficFactor,
        num_stops: numStops,
        road_condition: roadCondition,
        regen_level: regenLevel,
        temperature_c: tempCelsius,
        ac_enabled: acActive,
      }),
      fetchRouteComparison({
        origin: 'Salem',
        destination: 'Coimbatore',
        current_soc_percent: currentSoc,
        safety_reserve_percent: safetyReserve,
        traffic_factor: trafficFactor,
        ac_enabled: acActive,
        regen_level: regenLevel,
      }),
    ]);

    if (regenRes.isLive && regenRes.data) {
      setData(regenRes.data);
      if (compRes.isLive && compRes.data) {
        setRouteComp(compRes.data);
      }
      setError(null);
    } else {
      setError(regenRes.error || 'Could not reach regenerative braking API');
    }
    setLoading(false);
  }, [distanceKm, currentSoc, batteryCapacityKwh, vehicleEfficiencyKmKwh, elevationGainM, elevationLossM, avgSpeedKmh, trafficFactor, numStops, roadCondition, regenLevel, tempCelsius, acActive, safetyReserve]);

  const runRegen = useCallback(async () => {
    setLoading(true);
    setError(null);
    await performFetch();
  }, [performFetch]);

  useEffect(() => {
    void performFetch();
  }, [performFetch]);

  const regen = data?.regen_intelligence;

  return (
    <Card variant="solid" className="p-6 space-y-5 bg-white border-slate-200">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <ArrowDownRight className="w-4 h-4 text-emerald-600" />
            <h3 className="text-sm font-black text-slate-900 uppercase tracking-wider">
              Regenerative Braking Intelligence
            </h3>
          </div>
          <p className="text-xs text-slate-500">
            Models downhill gravitational recovery, deceleration capture, SOC/thermal/traction limits, and route-wise recovery comparisons.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {regen?.double_counting_prevented && (
            <Badge variant="success" icon={<CheckCircle2 className="w-3 h-3" />}>
              Single-Pass Net Energy
            </Badge>
          )}
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void runRegen()}
            isLoading={loading}
            leftIcon={<RefreshCw className="w-3.5 h-3.5" />}
          >
            Update
          </Button>
        </div>
      </div>

      {/* Regen Controls */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 p-4 rounded-2xl bg-slate-50 border border-slate-200 text-xs">
        <div className="space-y-1">
          <div className="flex justify-between font-bold text-slate-700">
            <span>Downhill Descent (m)</span>
            <span className="font-mono text-emerald-700">-{elevationLossM} m</span>
          </div>
          <input
            type="range"
            min="0"
            max="1200"
            step="20"
            value={elevationLossM}
            onChange={(e) => setElevationLossM(Number(e.target.value))}
            className="w-full accent-emerald-600"
          />
        </div>

        <div className="space-y-1">
          <div className="flex justify-between font-bold text-slate-700">
            <span>Route Deceleration Stops</span>
            <span className="font-mono text-blue-700">{numStops} stops</span>
          </div>
          <input
            type="range"
            min="0"
            max="20"
            value={numStops}
            onChange={(e) => setNumStops(Number(e.target.value))}
            className="w-full accent-blue-600"
          />
        </div>

        <div className="space-y-1">
          <label className="font-bold text-slate-700 block">Regen Strength Mode</label>
          <select
            value={regenLevel}
            onChange={(e) => setRegenLevel(e.target.value as 'off' | 'low' | 'standard' | 'high')}
            className="w-full bg-white p-2 rounded-lg border border-slate-200 font-bold text-slate-800"
          >
            <option value="high">High (One-Pedal Capture)</option>
            <option value="standard">Standard (Balanced)</option>
            <option value="low">Low (Coasting Bias)</option>
            <option value="off">Off (0% Recovery)</option>
          </select>
        </div>

        <div className="space-y-1">
          <label className="font-bold text-slate-700 block">Road Traction Condition</label>
          <select
            value={roadCondition}
            onChange={(e) => setRoadCondition(e.target.value as 'good' | 'congested' | 'poor')}
            className="w-full bg-white p-2 rounded-lg border border-slate-200 font-bold text-slate-800"
          >
            <option value="good">Good Dry Asphalt (100%)</option>
            <option value="congested">Slow / Wet Traffic (86%)</option>
            <option value="poor">Poor / Slick Surface (72%)</option>
          </select>
        </div>
      </div>

      <PanelStateNotice loading={loading} error={error} isEmpty={!loading && !error && !data} onRetry={() => void runRegen()} />

      {!loading && !error && data && regen && (
        <div className="space-y-5">
          {/* 5 Recovery KPIs */}
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
              <span className="text-[10px] font-bold uppercase text-slate-500 block">Downhill Recovery</span>
              <span className="text-xl font-black text-emerald-700 font-mono">
                +{regen.downhill_recovery_kwh} kWh
              </span>
              <span className="text-[10px] text-slate-500 block">Grade: {regen.grade_percent ?? 0}%</span>
            </div>

            <div className="p-3.5 rounded-xl bg-blue-50 border border-blue-200">
              <span className="text-[10px] font-bold uppercase text-blue-700 block">Braking Recovery</span>
              <span className="text-xl font-black text-blue-700 font-mono">
                +{regen.braking_recovery_kwh} kWh
              </span>
              <span className="text-[10px] text-blue-600 block">{numStops} deceleration cycles</span>
            </div>

            <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200">
              <span className="text-[10px] font-bold uppercase text-emerald-800 block">Total Recovered</span>
              <span className="text-xl font-black text-emerald-800 font-mono">
                {regen.total_recovered_kwh} kWh
              </span>
              <span className="text-[10px] text-emerald-700 font-bold block">
                {regen.recovery_share_percent}% of gross demand
              </span>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-900 text-white">
              <span className="text-[10px] font-bold uppercase text-emerald-400 block">Net Energy Used</span>
              <span className="text-xl font-black font-mono">{data.net_energy_kwh} kWh</span>
              <span className="text-[10px] text-slate-300 block">Gross: {data.gross_energy_kwh} kWh</span>
            </div>

            <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-300">
              <span className="text-[10px] font-bold uppercase text-emerald-800 block">Arrival SOC Impact</span>
              <span className="text-xl font-black text-emerald-800 font-mono">
                {regen.arrival_soc_with_regen_percent}%
              </span>
              <span className="text-[10px] text-emerald-700 block font-semibold">
                +{regen.recovered_range_km} km ({regen.arrival_soc_without_regen_percent}% → {regen.arrival_soc_with_regen_percent}%)
              </span>
            </div>
          </div>

          {/* SOC, Thermal & Vehicle Limits Strip */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div className={`p-4 rounded-2xl border space-y-1.5 ${
              regen.soc_acceptance_factor < 1.0 ? 'bg-amber-50 border-amber-200 text-amber-950' : 'bg-slate-50 border-slate-200 text-slate-700'
            }`}>
              <div className="font-extrabold flex items-center justify-between">
                <span className="flex items-center gap-1.5">
                  <ShieldAlert className="w-4 h-4 text-amber-600" />
                  <span>Battery SOC & Acceptance Limits</span>
                </span>
                <span className="font-mono font-black">
                  {Math.round(regen.soc_acceptance_factor * 100)}% SOC Cap
                </span>
              </div>
              <p className="text-[11px]">{regen.soc_limitation_reason}</p>
              <div className="flex flex-wrap gap-2 pt-1 text-[10px] font-mono">
                <span className="px-2 py-0.5 rounded bg-white border border-slate-200">
                  Thermal Acceptance: {Math.round((regen.temperature_acceptance_factor ?? 1) * 100)}%
                </span>
                <span className="px-2 py-0.5 rounded bg-white border border-slate-200">
                  Traction Factor: {Math.round(regen.road_traction_factor * 100)}%
                </span>
                {regen.vehicle_limits_applied && (
                  <span className="px-2 py-0.5 rounded bg-white border border-slate-200">
                    Headroom: {regen.vehicle_limits_applied.pack_headroom_kwh} kWh • Cap: {regen.vehicle_limits_applied.max_regen_power_kw} kW
                  </span>
                )}
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-emerald-50/70 border border-emerald-200 space-y-2">
              <div className="font-extrabold text-emerald-900 flex items-center gap-1.5">
                <Info className="w-4 h-4 text-emerald-600" />
                <span>Energy Savings Explanation</span>
              </div>
              <p className="text-[11px] text-slate-700 leading-relaxed">
                {regen.recovery_explanation || regen.notes[0]}
              </p>
              <div className="w-full h-3 bg-slate-200 rounded-full overflow-hidden flex">
                <div
                  className="bg-slate-800 h-full"
                  style={{ width: `${Math.max(0, 100 - regen.recovery_share_percent)}%` }}
                  title="Net Propulsion Energy"
                />
                <div
                  className="bg-emerald-500 h-full"
                  style={{ width: `${regen.recovery_share_percent}%` }}
                  title="Regenerative Energy Recovered"
                />
              </div>
            </div>
          </div>

          {/* Route-Wise Recovery Comparison */}
          {routeComp && routeComp.comparison_matrix.length > 0 && (
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                  <Route className="w-4 h-4 text-emerald-600" />
                  <span>Route-Wise Recovery Comparison ({routeComp.origin} → {routeComp.destination})</span>
                </h4>
                <span className="text-[10px] font-mono text-slate-500">
                  Safety Reserve: {routeComp.safety_reserve_percent}%
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                {routeComp.comparison_matrix.map((r) => {
                  const isBestEff = r.id === routeComp.most_energy_efficient_route_id;
                  return (
                    <div
                      key={r.id}
                      className={`p-3.5 rounded-xl border space-y-2 bg-white ${
                        isBestEff ? 'border-emerald-400 shadow-xs' : 'border-slate-200'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-bold text-slate-900 leading-tight">{r.name}</span>
                        {isBestEff && <Badge variant="success">Best Net Eff</Badge>}
                      </div>
                      <div className="grid grid-cols-2 gap-2 text-[11px] font-mono">
                        <div className="bg-slate-50 p-2 rounded-lg">
                          <span className="text-[9px] text-slate-500 block uppercase">Recovered</span>
                          <span className="font-black text-emerald-700">+{r.regen_recovered_kwh} kWh ({r.recovery_share_percent}%)</span>
                        </div>
                        <div className="bg-slate-50 p-2 rounded-lg">
                          <span className="text-[9px] text-slate-500 block uppercase">Net Energy</span>
                          <span className="font-black text-slate-900">{r.energy_consumption_kwh} kWh</span>
                        </div>
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-slate-600 pt-1 border-t border-slate-100">
                        <span>Eff: <strong>{r.net_efficiency_km_kwh} km/kWh</strong></span>
                        <span>Arrival: <strong className={r.expected_arrival_soc < safetyReserve ? 'text-rose-600' : 'text-emerald-700'}>{r.expected_arrival_soc}%</strong></span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div className="flex flex-wrap gap-4 text-[11px] text-slate-600">
            {regen.notes.map((n) => (
              <span key={n} className="flex items-center gap-1">
                <BatteryCharging className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span>{n}</span>
              </span>
            ))}
          </div>
        </div>
      )}
    </Card>
  );
};

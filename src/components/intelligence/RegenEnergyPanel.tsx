import React, { useState, useEffect, useCallback } from 'react';
import {
  ArrowDownRight,
  BatteryCharging,
  RefreshCw,
  CheckCircle2,
  ShieldAlert,
  Route,
  Info,
} from 'lucide-react';
import { Card } from '../ui/Card';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { PanelStateNotice } from './PanelStateNotice';
import {
  fetchRegenAnalysis,
  fetchRouteComparison,
  type RegenAnalyzeResponse,
  type RouteCompareResponse,
} from '../../services/intelligenceApi';
import { useAuth } from '../../context/AuthContext';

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
  const { safetyReserve } = useAuth();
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
        origin: 'Origin',
        destination: 'Destination',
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
  }, [
    distanceKm,
    currentSoc,
    batteryCapacityKwh,
    vehicleEfficiencyKmKwh,
    elevationGainM,
    elevationLossM,
    avgSpeedKmh,
    trafficFactor,
    numStops,
    roadCondition,
    regenLevel,
    tempCelsius,
    acActive,
    safetyReserve,
  ]);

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
    <Card variant="solid" className="p-6 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#233653] pb-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <ArrowDownRight className="w-4 h-4 text-[#22D3EE]" />
            <h3 className="text-sm font-bold text-[#F8FAFC] uppercase tracking-wider">
              Regenerative Braking Intelligence
            </h3>
          </div>
          <p className="text-xs text-[#94A3B8]">
            Models downhill gravitational recovery, deceleration capture, SOC/thermal/traction limits, and net energy recovery.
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

      {/* Controls */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 p-4 rounded-2xl bg-[#0D1528] border border-[#233653] text-xs">
        <div className="space-y-1">
          <div className="flex justify-between font-semibold text-[#F8FAFC]">
            <span>Downhill Descent (m)</span>
            <span className="font-mono text-[#22C55E] tabular-nums">-{elevationLossM} m</span>
          </div>
          <input
            type="range"
            min="0"
            max="1200"
            step="20"
            value={elevationLossM}
            onChange={(e) => setElevationLossM(Number(e.target.value))}
            className="w-full accent-[#22C55E]"
          />
        </div>

        <div className="space-y-1">
          <div className="flex justify-between font-semibold text-[#F8FAFC]">
            <span>Deceleration Stops</span>
            <span className="font-mono text-[#3B82F6] tabular-nums">{numStops} stops</span>
          </div>
          <input
            type="range"
            min="0"
            max="20"
            value={numStops}
            onChange={(e) => setNumStops(Number(e.target.value))}
            className="w-full accent-[#3B82F6]"
          />
        </div>

        <div className="space-y-1">
          <label className="font-semibold text-[#F8FAFC] block">Regen Strength Mode</label>
          <select
            value={regenLevel}
            onChange={(e) => setRegenLevel(e.target.value as 'off' | 'low' | 'standard' | 'high')}
            className="w-full bg-[#111D33] p-2 rounded-lg border border-[#233653] font-semibold text-[#F8FAFC] outline-none focus:border-[#3B82F6]"
          >
            <option value="high">High (One-Pedal Capture)</option>
            <option value="standard">Standard (Balanced)</option>
            <option value="low">Low (Coasting Bias)</option>
            <option value="off">Off (0% Recovery)</option>
          </select>
        </div>

        <div className="space-y-1">
          <label className="font-semibold text-[#F8FAFC] block">Road Traction Condition</label>
          <select
            value={roadCondition}
            onChange={(e) => setRoadCondition(e.target.value as 'good' | 'congested' | 'poor')}
            className="w-full bg-[#111D33] p-2 rounded-lg border border-[#233653] font-semibold text-[#F8FAFC] outline-none focus:border-[#3B82F6]"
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
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
            <div className="p-3.5 rounded-xl bg-[#0D1528] border border-[#233653]">
              <span className="text-[10px] font-bold uppercase text-[#94A3B8] block">Downhill Recovery</span>
              <span className="text-xl font-extrabold text-[#22C55E] font-mono tabular-nums">
                +{regen.downhill_recovery_kwh} kWh
              </span>
              <span className="text-[10px] text-[#94A3B8] block">Grade: {regen.grade_percent ?? 0}%</span>
            </div>

            <div className="p-3.5 rounded-xl bg-[#0D1528] border border-[#3B82F6]/35">
              <span className="text-[10px] font-bold uppercase text-[#3B82F6] block">Braking Recovery</span>
              <span className="text-xl font-extrabold text-[#22D3EE] font-mono tabular-nums">
                +{regen.braking_recovery_kwh} kWh
              </span>
              <span className="text-[10px] text-[#94A3B8] block">{numStops} deceleration cycles</span>
            </div>

            <div className="p-3.5 rounded-xl bg-[#0D1528] border border-[#22C55E]/35">
              <span className="text-[10px] font-bold uppercase text-[#22C55E] block">Total Recovered</span>
              <span className="text-xl font-extrabold text-[#22C55E] font-mono tabular-nums">
                {regen.total_recovered_kwh} kWh
              </span>
              <span className="text-[10px] text-[#94A3B8] font-semibold block">
                {regen.recovery_share_percent}% of gross demand
              </span>
            </div>

            <div className="p-3.5 rounded-xl bg-[#172642] border border-[#3B82F6]/40 text-[#F8FAFC]">
              <span className="text-[10px] font-bold uppercase text-[#22D3EE] block">Net Energy Used</span>
              <span className="text-xl font-extrabold font-mono tabular-nums">{data.net_energy_kwh} kWh</span>
              <span className="text-[10px] text-[#94A3B8] block">Gross: {data.gross_energy_kwh} kWh</span>
            </div>

            <div className="p-3.5 rounded-xl bg-[#0D1528] border border-[#22C55E]/35">
              <span className="text-[10px] font-bold uppercase text-[#22C55E] block">Arrival SOC Impact</span>
              <span className="text-xl font-extrabold text-[#F8FAFC] font-mono tabular-nums">
                {regen.arrival_soc_with_regen_percent}%
              </span>
              <span className="text-[10px] text-[#22C55E] block font-semibold tabular-nums">
                +{regen.recovered_range_km} km ({regen.arrival_soc_without_regen_percent}% → {regen.arrival_soc_with_regen_percent}%)
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div
              className={`p-4 rounded-2xl border space-y-1.5 ${
                regen.soc_acceptance_factor < 1.0
                  ? 'bg-[#F59E0B]/10 border-[#F59E0B]/40 text-[#FCD34D]'
                  : 'bg-[#0D1528] border-[#233653] text-[#94A3B8]'
              }`}
            >
              <div className="font-bold text-[#F8FAFC] flex items-center justify-between">
                <span className="flex items-center gap-1.5">
                  <ShieldAlert className="w-4 h-4 text-[#F59E0B]" />
                  <span>Battery SOC & Acceptance Limits</span>
                </span>
                <span className="font-mono font-bold tabular-nums">
                  {Math.round(regen.soc_acceptance_factor * 100)}% SOC Cap
                </span>
              </div>
              <p className="text-[11px]">{regen.soc_limitation_reason}</p>
              <div className="flex flex-wrap gap-2 pt-1 text-[10px] font-mono">
                <span className="px-2 py-0.5 rounded bg-[#111D33] border border-[#233653] text-[#F8FAFC]">
                  Thermal Acceptance: {Math.round((regen.temperature_acceptance_factor ?? 1) * 100)}%
                </span>
                <span className="px-2 py-0.5 rounded bg-[#111D33] border border-[#233653] text-[#F8FAFC]">
                  Traction Factor: {Math.round(regen.road_traction_factor * 100)}%
                </span>
                {regen.vehicle_limits_applied && (
                  <span className="px-2 py-0.5 rounded bg-[#111D33] border border-[#233653] text-[#F8FAFC]">
                    Headroom: {regen.vehicle_limits_applied.pack_headroom_kwh} kWh • Cap: {regen.vehicle_limits_applied.max_regen_power_kw} kW
                  </span>
                )}
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-[#0D1528] border border-[#233653] space-y-2">
              <div className="font-bold text-[#F8FAFC] flex items-center gap-1.5">
                <Info className="w-4 h-4 text-[#22D3EE]" />
                <span>Energy Savings Explanation</span>
              </div>
              <p className="text-[11px] text-[#94A3B8] leading-relaxed">
                {regen.recovery_explanation || regen.notes[0]}
              </p>
              <div className="w-full h-3 bg-[#172642] rounded-full overflow-hidden flex">
                <div
                  className="bg-[#3B82F6] h-full"
                  style={{ width: `${Math.max(0, 100 - regen.recovery_share_percent)}%` }}
                  title="Net Propulsion Energy"
                />
                <div
                  className="bg-[#22C55E] h-full"
                  style={{ width: `${regen.recovery_share_percent}%` }}
                  title="Regenerative Energy Recovered"
                />
              </div>
            </div>
          </div>

          {routeComp && routeComp.comparison_matrix.length > 0 && (
            <div className="p-4 rounded-2xl bg-[#0D1528] border border-[#233653] space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold uppercase tracking-wider text-[#F8FAFC] flex items-center gap-1.5">
                  <Route className="w-4 h-4 text-[#22D3EE]" />
                  <span>Route-Wise Recovery Model Comparison</span>
                </h4>
                <span className="text-[10px] font-mono text-[#94A3B8] tabular-nums">
                  Safety Reserve: {routeComp.safety_reserve_percent}%
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                {routeComp.comparison_matrix.map((r) => {
                  const isBestEff = r.id === routeComp.most_energy_efficient_route_id;
                  return (
                    <div
                      key={r.id}
                      className={`p-3.5 rounded-xl border space-y-2 bg-[#111D33] ${
                        isBestEff ? 'border-[#22C55E]/60' : 'border-[#233653]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-bold text-[#F8FAFC] leading-tight">{r.name}</span>
                        {isBestEff && <Badge variant="success">Best Net Eff</Badge>}
                      </div>
                      <div className="grid grid-cols-2 gap-2 text-[11px] font-mono tabular-nums">
                        <div className="bg-[#0D1528] p-2 rounded-lg border border-[#233653]">
                          <span className="text-[9px] text-[#94A3B8] block uppercase">Recovered</span>
                          <span className="font-bold text-[#22C55E]">
                            +{r.regen_recovered_kwh} kWh ({r.recovery_share_percent}%)
                          </span>
                        </div>
                        <div className="bg-[#0D1528] p-2 rounded-lg border border-[#233653]">
                          <span className="text-[9px] text-[#94A3B8] block uppercase">Net Energy</span>
                          <span className="font-bold text-[#F8FAFC]">{r.energy_consumption_kwh} kWh</span>
                        </div>
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-[#94A3B8] pt-1 border-t border-[#233653] tabular-nums">
                        <span>
                          Eff: <strong className="text-[#F8FAFC]">{r.net_efficiency_km_kwh} km/kWh</strong>
                        </span>
                        <span>
                          Arrival:{' '}
                          <strong className={r.expected_arrival_soc < safetyReserve ? 'text-[#EF4444]' : 'text-[#22C55E]'}>
                            {r.expected_arrival_soc}%
                          </strong>
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div className="flex flex-wrap gap-4 text-[11px] text-[#94A3B8]">
            {regen.notes.map((n) => (
              <span key={n} className="flex items-center gap-1">
                <BatteryCharging className="w-3.5 h-3.5 text-[#22D3EE] shrink-0" />
                <span>{n}</span>
              </span>
            ))}
          </div>
        </div>
      )}
    </Card>
  );
};

import React, { useState, useEffect, useCallback } from 'react';
import { ArrowDownRight, BatteryCharging, RefreshCw, CheckCircle2 } from 'lucide-react';
import { Card } from '../ui/Card';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { PanelStateNotice } from './PanelStateNotice';
import { fetchRegenAnalysis, type RegenAnalyzeResponse } from '../../services/intelligenceApi';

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
  const [elevationLossM, setElevationLossM] = useState(140);
  const [numStops, setNumStops] = useState(3);
  const [regenLevel, setRegenLevel] = useState<'off' | 'low' | 'standard' | 'high'>('standard');

  const [data, setData] = useState<RegenAnalyzeResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const performFetch = useCallback(async () => {
    const res = await fetchRegenAnalysis({
      distance_km: distanceKm,
      current_soc_percent: currentSoc,
      battery_capacity_kwh: batteryCapacityKwh,
      vehicle_efficiency_km_kwh: vehicleEfficiencyKmKwh,
      elevation_gain_m: elevationGainM,
      elevation_loss_m: elevationLossM,
      avg_speed_kmh: avgSpeedKmh,
      traffic_factor: trafficFactor,
      num_stops: numStops,
      regen_level: regenLevel,
      temperature_c: tempCelsius,
      ac_enabled: acActive,
    });
    if (res.isLive && res.data) {
      setData(res.data);
      setError(null);
    } else {
      setError(res.error || 'Could not reach regenerative braking API');
    }
    setLoading(false);
  }, [distanceKm, currentSoc, batteryCapacityKwh, vehicleEfficiencyKmKwh, elevationGainM, elevationLossM, avgSpeedKmh, trafficFactor, numStops, regenLevel, tempCelsius, acActive]);

  const runRegen = useCallback(async () => {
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
            <ArrowDownRight className="w-4 h-4 text-emerald-600" />
            <h3 className="text-sm font-black text-slate-900 uppercase tracking-wider">
              Regenerative Braking Intelligence
            </h3>
          </div>
          <p className="text-xs text-slate-500">
            Models downhill gravitational recovery and deceleration capture, applied once to gross XGBoost trip demand.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {data?.regen_intelligence.double_counting_prevented && (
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
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 p-4 rounded-2xl bg-slate-50 border border-slate-200 text-xs">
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
      </div>

      <PanelStateNotice loading={loading} error={error} isEmpty={!loading && !error && !data} onRetry={() => void runRegen()} />

      {!loading && !error && data && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
              <span className="text-[10px] font-bold uppercase text-slate-500 block">Gross Demand</span>
              <span className="text-xl font-black text-slate-900 font-mono">{data.gross_energy_kwh} kWh</span>
            </div>

            <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200">
              <span className="text-[10px] font-bold uppercase text-emerald-700 block">Downhill Regen</span>
              <span className="text-xl font-black text-emerald-700 font-mono">
                +{data.regen_intelligence.downhill_recovery_kwh} kWh
              </span>
            </div>

            <div className="p-3.5 rounded-xl bg-blue-50 border border-blue-200">
              <span className="text-[10px] font-bold uppercase text-blue-700 block">Braking Regen</span>
              <span className="text-xl font-black text-blue-700 font-mono">
                +{data.regen_intelligence.braking_recovery_kwh} kWh
              </span>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-900 text-white">
              <span className="text-[10px] font-bold uppercase text-emerald-400 block">Net Energy Used</span>
              <span className="text-xl font-black font-mono">{data.net_energy_kwh} kWh</span>
            </div>

            <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-300">
              <span className="text-[10px] font-bold uppercase text-emerald-800 block">Arrival SOC Impact</span>
              <span className="text-xl font-black text-emerald-800 font-mono">
                {data.regen_intelligence.arrival_soc_with_regen_percent}%
              </span>
              <span className="text-[10px] text-emerald-700 block font-semibold">
                +{data.regen_intelligence.recovered_range_km} km ({data.regen_intelligence.arrival_soc_without_regen_percent}% → {data.regen_intelligence.arrival_soc_with_regen_percent}%)
              </span>
            </div>
          </div>

          {/* Visual Energy Recovery Bar */}
          <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2 text-xs">
            <div className="flex justify-between font-bold text-slate-700">
              <span>Net Propulsion vs Recovered Energy Share ({data.regen_intelligence.recovery_share_percent}% recovered)</span>
              <span className="font-mono text-emerald-700">
                Total Recovered: {data.regen_intelligence.total_recovered_kwh} kWh
              </span>
            </div>
            <div className="w-full h-3.5 bg-slate-200 rounded-full overflow-hidden flex">
              <div
                className="bg-slate-800 h-full"
                style={{ width: `${Math.max(0, 100 - data.regen_intelligence.recovery_share_percent)}%` }}
                title="Net Energy Consumed"
              />
              <div
                className="bg-emerald-500 h-full"
                style={{ width: `${data.regen_intelligence.recovery_share_percent}%` }}
                title="Regenerative Energy Recovered"
              />
            </div>
            <div className="flex flex-wrap gap-4 text-[11px] text-slate-600 pt-1">
              {data.regen_intelligence.notes.map((n) => (
                <span key={n} className="flex items-center gap-1">
                  <BatteryCharging className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <span>{n}</span>
                </span>
              ))}
            </div>
          </div>
        </div>
      )}
    </Card>
  );
};

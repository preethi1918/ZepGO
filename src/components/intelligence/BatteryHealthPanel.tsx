import React, { useState, useEffect, useCallback } from 'react';
import {
  BatteryCharging,
  Thermometer,
  RefreshCw,
  Info,
  ShieldCheck,
  TrendingDown,
  Activity,
  AlertTriangle,
  Zap
} from 'lucide-react';
import { Card } from '../ui/Card';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { PanelStateNotice } from './PanelStateNotice';
import {
  fetchBatteryHealthAnalysis,
  type BatteryHealthResponse
} from '../../services/intelligenceApi';
import { storage } from '../../utils/storage';

export const BatteryHealthPanel: React.FC = () => {
  const vehicle = storage.getVehicleData();
  const [ageMonths, setAgeMonths] = useState(14);
  const [odometerKm, setOdometerKm] = useState(18500);
  const [fastChargeRatio, setFastChargeRatio] = useState(28);
  const [avgTempC, setAvgTempC] = useState(30);
  const [chemistry, setChemistry] = useState<'NMC' | 'LFP' | 'NCA'>('NMC');

  const [data, setData] = useState<BatteryHealthResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const performFetch = useCallback(async () => {
    const res = await fetchBatteryHealthAnalysis({
      vehicle_id: vehicle.id || 'v-nexon-ev-max',
      battery_capacity_kwh: vehicle.batteryCapacity || 40.5,
      efficiency_km_kwh: vehicle.efficiency ? Number((1000 / vehicle.efficiency).toFixed(2)) : 6.8,
      vehicle_age_months: ageMonths,
      odometer_km: odometerKm,
      fast_charge_ratio_percent: fastChargeRatio,
      avg_ambient_temp_c: avgTempC,
      avg_depth_of_discharge_percent: 55,
      high_soc_storage_percent: 15,
      battery_chemistry: chemistry,
    });
    if (res.isLive && res.data) {
      setData(res.data);
      setError(null);
    } else {
      setError(res.error || 'Could not reach battery health service');
    }
    setLoading(false);
  }, [vehicle.id, vehicle.batteryCapacity, vehicle.efficiency, ageMonths, odometerKm, fastChargeRatio, avgTempC, chemistry]);

  const runAnalysis = useCallback(async () => {
    setLoading(true);
    setError(null);
    await performFetch();
  }, [performFetch]);

  useEffect(() => {
    void performFetch();
  }, [performFetch]);

  return (
    <Card variant="solid" className="p-6 space-y-5 bg-white border-slate-200">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <BatteryCharging className="w-4 h-4 text-emerald-600" />
            <h3 className="text-sm font-black text-slate-900 uppercase tracking-wider">
              AI Battery Health Prediction & Degradation Engine
            </h3>
          </div>
          <p className="text-xs text-slate-500">
            Estimates State of Health (SOH), cycle wear, thermal stress, and 5-year capacity trajectory.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {data && (
            <Badge variant={data.is_simulated ? 'info' : 'success'}>
              {data.is_simulated ? 'Illustrative Model Estimate' : 'BMS Calibrated'}
            </Badge>
          )}
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void runAnalysis()}
            isLoading={loading}
            leftIcon={<RefreshCw className="w-3.5 h-3.5" />}
          >
            Recalculate
          </Button>
        </div>
      </div>

      {/* Interactive Inputs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 p-4 rounded-2xl bg-slate-50 border border-slate-200 text-xs">
        <div className="space-y-1">
          <div className="flex justify-between font-bold text-slate-700">
            <span>Age (Months)</span>
            <span className="font-mono text-emerald-700">{ageMonths} mo</span>
          </div>
          <input
            type="range"
            min="1"
            max="96"
            value={ageMonths}
            onChange={(e) => setAgeMonths(Number(e.target.value))}
            className="w-full accent-emerald-600"
          />
        </div>

        <div className="space-y-1">
          <div className="flex justify-between font-bold text-slate-700">
            <span>Odometer</span>
            <span className="font-mono text-blue-700">{odometerKm.toLocaleString()} km</span>
          </div>
          <input
            type="range"
            min="500"
            max="160000"
            step="500"
            value={odometerKm}
            onChange={(e) => setOdometerKm(Number(e.target.value))}
            className="w-full accent-blue-600"
          />
        </div>

        <div className="space-y-1">
          <div className="flex justify-between font-bold text-slate-700">
            <span>DC Fast Charge %</span>
            <span className="font-mono text-amber-700">{fastChargeRatio}%</span>
          </div>
          <input
            type="range"
            min="0"
            max="100"
            value={fastChargeRatio}
            onChange={(e) => setFastChargeRatio(Number(e.target.value))}
            className="w-full accent-amber-600"
          />
        </div>

        <div className="space-y-1">
          <div className="flex justify-between font-bold text-slate-700">
            <span>Avg Climate Temp</span>
            <span className="font-mono text-rose-700">{avgTempC}°C</span>
          </div>
          <input
            type="range"
            min="0"
            max="46"
            value={avgTempC}
            onChange={(e) => setAvgTempC(Number(e.target.value))}
            className="w-full accent-rose-600"
          />
        </div>

        <div className="space-y-1">
          <label className="font-bold text-slate-700 block">Cell Chemistry</label>
          <select
            value={chemistry}
            onChange={(e) => setChemistry(e.target.value as 'NMC' | 'LFP' | 'NCA')}
            className="w-full bg-white p-2 rounded-lg border border-slate-200 font-bold text-slate-800"
          >
            <option value="NMC">NMC (High Energy)</option>
            <option value="LFP">LFP (Long Cycle Life)</option>
            <option value="NCA">NCA (Performance)</option>
          </select>
        </div>
      </div>

      <PanelStateNotice loading={loading} error={error} isEmpty={!loading && !error && !data} onRetry={() => void runAnalysis()} />

      {!loading && !error && data && (
        <div className="space-y-5">
          {/* Simulation Notice */}
          <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 text-[11px] text-blue-900 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <span className="flex items-start gap-2">
              <Info className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
              <span>{data.data_lineage_notice}</span>
            </span>
            <span className="font-mono font-bold text-[10px] px-2 py-0.5 rounded-full bg-white border border-blue-200 shrink-0">
              {data.chemistry_label || data.battery_chemistry}
            </span>
          </div>

          {/* Temperature Warning Banner (when elevated heat or cold soak) */}
          {(data.temperature_impact.thermal_risk_band === 'Severe Heat Stress' ||
            data.temperature_impact.thermal_risk_band === 'Cold Soak Risk') && (
            <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-300 text-xs text-amber-950 flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <span className="font-extrabold block">
                  Battery Thermal Warning: {data.temperature_impact.thermal_risk_band} ({data.temperature_impact.avg_ambient_temp_c}°C)
                </span>
                <span className="text-[11px] text-amber-900">{data.temperature_impact.recommended_thermal_action}</span>
              </div>
            </div>
          )}

          {/* 4 Summary Metrics */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase text-emerald-700">Estimated SOH</span>
                <Badge variant={data.estimated_soh_percent >= 88 ? 'success' : 'warning'}>{data.soh_status}</Badge>
              </div>
              <div className="text-3xl font-black text-emerald-800 font-mono">
                {data.estimated_soh_percent}%
              </div>
              <div className="w-full h-2 bg-emerald-200/70 rounded-full overflow-hidden">
                <div
                  className="bg-emerald-600 h-full rounded-full transition-all duration-500"
                  style={{ width: `${data.estimated_soh_percent}%` }}
                />
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
              <span className="text-[10px] font-bold uppercase text-slate-500 block">Capacity Degradation</span>
              <div className="text-2xl font-black text-slate-900 font-mono">
                {data.usable_capacity_kwh} <span className="text-xs font-semibold text-slate-500">/ {data.original_capacity_kwh} kWh</span>
              </div>
              <div className="w-full h-2 bg-rose-200 rounded-full overflow-hidden">
                <div
                  className="bg-blue-600 h-full rounded-full"
                  style={{ width: `${Math.min(100, (data.usable_capacity_kwh / Math.max(data.original_capacity_kwh, 1)) * 100)}%` }}
                />
              </div>
              <span className="text-[11px] text-slate-500 block">
                -{data.capacity_loss_kwh} kWh cumulative fade
              </span>
            </div>

            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-1.5">
              <span className="text-[10px] font-bold uppercase text-slate-500 block">Charge Cycles & Life</span>
              <div className="text-2xl font-black text-slate-900 font-mono">
                {data.cycle_tracking.estimated_cycles}
              </div>
              <span className="text-[11px] text-slate-500 block">
                {data.cycle_tracking.remaining_lifecycle_percent}% of {data.cycle_tracking.rated_cycle_life} rated cycles left
              </span>
              {data.cycle_tracking.estimated_years_to_80_percent_soh !== undefined && (
                <span className="text-[10px] font-bold text-emerald-700 block">
                  Est. {data.cycle_tracking.estimated_years_to_80_percent_soh} yrs to 80% SOH
                </span>
              )}
            </div>

            <div className="p-4 rounded-2xl bg-amber-50/70 border border-amber-200 space-y-1.5">
              <span className="text-[10px] font-bold uppercase text-amber-800 block">Thermal & DC Fast Impact</span>
              <div className="text-base font-black text-amber-900 flex items-center gap-1.5">
                <Thermometer className="w-4 h-4 text-amber-600 shrink-0" />
                <span>{data.temperature_impact.thermal_risk_band}</span>
              </div>
              <span className="text-[11px] text-amber-800 block">
                DC Throttle Risk: <strong>{data.temperature_impact.fast_charge_throttle_risk}</strong>
              </span>
              {data.fast_charge_impact && (
                <span className="text-[10px] text-amber-900 flex items-center gap-1">
                  <Zap className="w-3 h-3 text-amber-600" />
                  <span>Fast-Charge Stress: {data.fast_charge_impact.risk_level} (-{data.fast_charge_impact.estimated_soh_impact_percent}%)</span>
                </span>
              )}
            </div>
          </div>

          {/* Health Explanation Callout */}
          {data.health_explanation && (
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700">
              <strong className="text-slate-900">Diagnostic Explanation:</strong> {data.health_explanation}
            </div>
          )}

          {/* Degradation Breakdown & Long-Term Projection */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
              <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                <TrendingDown className="w-4 h-4 text-blue-600" />
                <span>Degradation Attribution Breakdown</span>
              </h4>
              {[
                { label: 'Calendar Aging', val: data.degradation_breakdown.calendar_loss_percent, color: 'bg-blue-500' },
                { label: 'Cycle Wear', val: data.degradation_breakdown.cycle_loss_percent, color: 'bg-emerald-500' },
                { label: 'DC Fast-Charge Stress', val: data.degradation_breakdown.fast_charge_stress_percent, color: 'bg-amber-500' },
                { label: 'Thermal Climate Stress', val: data.degradation_breakdown.thermal_stress_percent, color: 'bg-rose-500' },
                { label: 'High-SOC Storage Stress', val: data.degradation_breakdown.soc_window_stress_percent, color: 'bg-purple-500' },
              ].map((item) => (
                <div key={item.label} className="space-y-1 text-xs">
                  <div className="flex justify-between font-semibold text-slate-700">
                    <span>{item.label}</span>
                    <span className="font-mono font-bold">-{item.val}%</span>
                  </div>
                  <div className="w-full h-2 bg-slate-200 rounded-full overflow-hidden">
                    <div
                      className={`${item.color} h-full rounded-full transition-all`}
                      style={{ width: `${Math.min(100, Math.max(4, (item.val / Math.max(data.degradation_breakdown.total_loss_percent, 1)) * 100))}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>

            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
              <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                <Activity className="w-4 h-4 text-emerald-600" />
                <span>5-Year Long-Term Performance Forecast</span>
              </h4>
              <div className="space-y-2">
                {data.long_term_projection.map((proj) => (
                  <div
                    key={proj.horizon}
                    className="flex items-center justify-between text-xs p-2.5 rounded-xl bg-white border border-slate-200"
                  >
                    <span className="font-bold text-slate-900 w-20">{proj.horizon}</span>
                    <div className="flex-1 mx-3 bg-slate-100 h-2.5 rounded-full overflow-hidden">
                      <div
                        className="bg-emerald-500 h-full rounded-full"
                        style={{ width: `${proj.projected_soh_percent}%` }}
                      />
                    </div>
                    <div className="text-right font-mono">
                      <span className="font-extrabold text-emerald-700">{proj.projected_soh_percent}%</span>
                      <span className="text-slate-500 text-[11px] ml-2">({proj.projected_range_km} km)</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Temperature & Longevity Recommendations */}
          <div className="p-4 rounded-2xl bg-emerald-50/60 border border-emerald-200 space-y-2 text-xs">
            <div className="font-extrabold text-emerald-900 flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
              <span>Thermal & Longevity Insights</span>
            </div>
            <p className="text-slate-700">{data.temperature_impact.impact_summary}</p>
            <ul className="list-disc pl-5 space-y-1 text-slate-700">
              {data.recommendations.map((rec) => (
                <li key={rec}>{rec}</li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </Card>
  );
};

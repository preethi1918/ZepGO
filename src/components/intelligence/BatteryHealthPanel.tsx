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
  Zap,
} from 'lucide-react';
import { Card } from '../ui/Card';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { PanelStateNotice } from './PanelStateNotice';
import {
  fetchBatteryHealthAnalysis,
  type BatteryHealthResponse,
} from '../../services/intelligenceApi';
import { useAuth } from '../../context/AuthContext';

export const BatteryHealthPanel: React.FC = () => {
  const { activeVehicle } = useAuth();
  const [ageMonths, setAgeMonths] = useState(14);
  const [odometerKm, setOdometerKm] = useState(18500);
  const [fastChargeRatio, setFastChargeRatio] = useState(28);
  const [avgTempC, setAvgTempC] = useState(30);
  const [chemistry, setChemistry] = useState<'NMC' | 'LFP' | 'NCA'>('NMC');

  const [data, setData] = useState<BatteryHealthResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const vehicleId = activeVehicle?.id || 'baseline-ev-pack';
  const batteryCap = activeVehicle?.batteryCapacity || 40.5;
  const effKmKwh = activeVehicle?.efficiency ? Number((1000 / activeVehicle.efficiency).toFixed(2)) : 6.8;

  const performFetch = useCallback(async () => {
    const res = await fetchBatteryHealthAnalysis({
      vehicle_id: vehicleId,
      battery_capacity_kwh: batteryCap,
      efficiency_km_kwh: effKmKwh,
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
  }, [vehicleId, batteryCap, effKmKwh, ageMonths, odometerKm, fastChargeRatio, avgTempC, chemistry]);

  const runAnalysis = useCallback(async () => {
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
          <div className="flex items-center gap-2 mb-1">
            <BatteryCharging className="w-4 h-4 text-[#22D3EE]" />
            <h3 className="text-sm font-bold text-[#F8FAFC] uppercase tracking-wider">
              AI Battery Health Prediction & Degradation Engine
            </h3>
          </div>
          <p className="text-xs text-[#94A3B8]">
            {activeVehicle
              ? `Using ${activeVehicle.brand} ${activeVehicle.model} (${batteryCap} kWh) specs to model SOH, cycle wear, and 5-year capacity retention.`
              : `No EV added in Garage yet — modeling a ${batteryCap} kWh baseline pack. Add your EV in My Garage for exact specs.`}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {data && (
            <Badge variant={data.is_simulated ? 'info' : 'success'}>
              {data.is_simulated ? 'Model Estimate (User Inputs)' : 'BMS Calibrated'}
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
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 p-4 rounded-2xl bg-[#0D1528] border border-[#233653] text-xs">
        <div className="space-y-1.5">
          <div className="flex justify-between font-semibold text-[#F8FAFC]">
            <span>Age (Months)</span>
            <span className="font-mono text-[#22D3EE] tabular-nums">{ageMonths} mo</span>
          </div>
          <input
            type="range"
            min="1"
            max="96"
            value={ageMonths}
            onChange={(e) => setAgeMonths(Number(e.target.value))}
            className="w-full accent-[#22D3EE]"
          />
        </div>

        <div className="space-y-1.5">
          <div className="flex justify-between font-semibold text-[#F8FAFC]">
            <span>Odometer</span>
            <span className="font-mono text-[#3B82F6] tabular-nums">{odometerKm.toLocaleString()} km</span>
          </div>
          <input
            type="range"
            min="500"
            max="160000"
            step="500"
            value={odometerKm}
            onChange={(e) => setOdometerKm(Number(e.target.value))}
            className="w-full accent-[#3B82F6]"
          />
        </div>

        <div className="space-y-1.5">
          <div className="flex justify-between font-semibold text-[#F8FAFC]">
            <span>DC Fast Charge %</span>
            <span className="font-mono text-[#F59E0B] tabular-nums">{fastChargeRatio}%</span>
          </div>
          <input
            type="range"
            min="0"
            max="100"
            value={fastChargeRatio}
            onChange={(e) => setFastChargeRatio(Number(e.target.value))}
            className="w-full accent-[#F59E0B]"
          />
        </div>

        <div className="space-y-1.5">
          <div className="flex justify-between font-semibold text-[#F8FAFC]">
            <span>Avg Climate Temp</span>
            <span className="font-mono text-[#EF4444] tabular-nums">{avgTempC}°C</span>
          </div>
          <input
            type="range"
            min="0"
            max="46"
            value={avgTempC}
            onChange={(e) => setAvgTempC(Number(e.target.value))}
            className="w-full accent-[#EF4444]"
          />
        </div>

        <div className="space-y-1.5">
          <label className="font-semibold text-[#F8FAFC] block">Cell Chemistry</label>
          <select
            value={chemistry}
            onChange={(e) => setChemistry(e.target.value as 'NMC' | 'LFP' | 'NCA')}
            className="w-full bg-[#111D33] p-2 rounded-lg border border-[#233653] font-semibold text-[#F8FAFC] outline-none focus:border-[#3B82F6]"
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
          <div className="p-3 rounded-xl bg-[#172642] border border-[#3B82F6]/35 text-[11px] text-[#93C5FD] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <span className="flex items-start gap-2">
              <Info className="w-4 h-4 text-[#22D3EE] shrink-0 mt-0.5" />
              <span>{data.data_lineage_notice}</span>
            </span>
            <span className="font-mono font-bold text-[10px] px-2.5 py-0.5 rounded-full bg-[#0D1528] border border-[#233653] text-[#F8FAFC] shrink-0">
              {data.chemistry_label || data.battery_chemistry}
            </span>
          </div>

          {(data.temperature_impact.thermal_risk_band === 'Severe Heat Stress' ||
            data.temperature_impact.thermal_risk_band === 'Cold Soak Risk') && (
            <div className="p-3.5 rounded-xl bg-[#F59E0B]/15 border border-[#F59E0B]/40 text-xs text-[#FCD34D] flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-[#F59E0B] shrink-0 mt-0.5" />
              <div>
                <span className="font-bold text-[#F8FAFC] block">
                  Battery Thermal Warning: {data.temperature_impact.thermal_risk_band} ({data.temperature_impact.avg_ambient_temp_c}°C)
                </span>
                <span className="text-[11px]">{data.temperature_impact.recommended_thermal_action}</span>
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-4 rounded-2xl bg-[#0D1528] border border-[#22C55E]/35 space-y-2">
              <div className="flex items-center justify-between gap-1">
                <span className="text-[10px] font-bold uppercase text-[#22C55E]">Estimated SOH</span>
                <Badge variant={data.estimated_soh_percent >= 88 ? 'success' : 'warning'}>{data.soh_status}</Badge>
              </div>
              <div className="text-3xl font-extrabold text-[#F8FAFC] font-mono tabular-nums">
                {data.estimated_soh_percent}%
              </div>
              <div className="w-full h-2 bg-[#172642] rounded-full overflow-hidden">
                <div
                  className="bg-[#22C55E] h-full rounded-full transition-all duration-500"
                  style={{ width: `${data.estimated_soh_percent}%` }}
                />
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-[#0D1528] border border-[#233653] space-y-2">
              <span className="text-[10px] font-bold uppercase text-[#94A3B8] block">Usable Capacity</span>
              <div className="text-2xl font-extrabold text-[#F8FAFC] font-mono tabular-nums">
                {data.usable_capacity_kwh}{' '}
                <span className="text-xs font-medium text-[#94A3B8]">/ {data.original_capacity_kwh} kWh</span>
              </div>
              <div className="w-full h-2 bg-[#172642] rounded-full overflow-hidden">
                <div
                  className="bg-[#3B82F6] h-full rounded-full"
                  style={{ width: `${Math.min(100, (data.usable_capacity_kwh / Math.max(data.original_capacity_kwh, 1)) * 100)}%` }}
                />
              </div>
              <span className="text-[11px] text-[#94A3B8] block tabular-nums">
                -{data.capacity_loss_kwh} kWh cumulative fade
              </span>
            </div>

            <div className="p-4 rounded-2xl bg-[#0D1528] border border-[#233653] space-y-1.5">
              <span className="text-[10px] font-bold uppercase text-[#94A3B8] block">Charge Cycles & Life</span>
              <div className="text-2xl font-extrabold text-[#F8FAFC] font-mono tabular-nums">
                {data.cycle_tracking.estimated_cycles}
              </div>
              <span className="text-[11px] text-[#94A3B8] block">
                {data.cycle_tracking.remaining_lifecycle_percent}% of {data.cycle_tracking.rated_cycle_life} rated cycles left
              </span>
              {data.cycle_tracking.estimated_years_to_80_percent_soh !== undefined && (
                <span className="text-[11px] font-semibold text-[#22D3EE] block">
                  Est. {data.cycle_tracking.estimated_years_to_80_percent_soh} yrs to 80% SOH
                </span>
              )}
            </div>

            <div className="p-4 rounded-2xl bg-[#0D1528] border border-[#F59E0B]/35 space-y-1.5">
              <span className="text-[10px] font-bold uppercase text-[#F59E0B] block">Thermal & DC Fast Impact</span>
              <div className="text-base font-bold text-[#F8FAFC] flex items-center gap-1.5">
                <Thermometer className="w-4 h-4 text-[#F59E0B] shrink-0" />
                <span>{data.temperature_impact.thermal_risk_band}</span>
              </div>
              <span className="text-[11px] text-[#94A3B8] block">
                DC Throttle Risk: <strong className="text-[#F8FAFC]">{data.temperature_impact.fast_charge_throttle_risk}</strong>
              </span>
              {data.fast_charge_impact && (
                <span className="text-[11px] text-[#FCD34D] flex items-center gap-1">
                  <Zap className="w-3 h-3 text-[#F59E0B]" />
                  <span>Stress: {data.fast_charge_impact.risk_level} (-{data.fast_charge_impact.estimated_soh_impact_percent}%)</span>
                </span>
              )}
            </div>
          </div>

          {data.health_explanation && (
            <div className="p-3.5 rounded-xl bg-[#0D1528] border border-[#233653] text-xs text-[#94A3B8]">
              <strong className="text-[#F8FAFC]">Diagnostic Explanation:</strong> {data.health_explanation}
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="p-4 rounded-2xl bg-[#0D1528] border border-[#233653] space-y-3">
              <h4 className="text-xs font-bold uppercase tracking-wider text-[#F8FAFC] flex items-center gap-1.5">
                <TrendingDown className="w-4 h-4 text-[#3B82F6]" />
                <span>Degradation Attribution Breakdown</span>
              </h4>
              {[
                { label: 'Calendar Aging', val: data.degradation_breakdown.calendar_loss_percent, color: 'bg-[#3B82F6]' },
                { label: 'Cycle Wear', val: data.degradation_breakdown.cycle_loss_percent, color: 'bg-[#22C55E]' },
                { label: 'DC Fast-Charge Stress', val: data.degradation_breakdown.fast_charge_stress_percent, color: 'bg-[#F59E0B]' },
                { label: 'Thermal Climate Stress', val: data.degradation_breakdown.thermal_stress_percent, color: 'bg-[#EF4444]' },
                { label: 'High-SOC Storage Stress', val: data.degradation_breakdown.soc_window_stress_percent, color: 'bg-[#22D3EE]' },
              ].map((item) => (
                <div key={item.label} className="space-y-1 text-xs">
                  <div className="flex justify-between font-medium text-[#94A3B8]">
                    <span>{item.label}</span>
                    <span className="font-mono font-bold text-[#F8FAFC] tabular-nums">-{item.val}%</span>
                  </div>
                  <div className="w-full h-2 bg-[#172642] rounded-full overflow-hidden">
                    <div
                      className={`${item.color} h-full rounded-full transition-all`}
                      style={{
                        width: `${Math.min(100, Math.max(4, (item.val / Math.max(data.degradation_breakdown.total_loss_percent, 1)) * 100))}%`,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>

            <div className="p-4 rounded-2xl bg-[#0D1528] border border-[#233653] space-y-3">
              <h4 className="text-xs font-bold uppercase tracking-wider text-[#F8FAFC] flex items-center gap-1.5">
                <Activity className="w-4 h-4 text-[#22D3EE]" />
                <span>5-Year Long-Term Performance Forecast</span>
              </h4>
              <div className="space-y-2">
                {data.long_term_projection.map((proj) => (
                  <div
                    key={proj.horizon}
                    className="flex items-center justify-between text-xs p-2.5 rounded-xl bg-[#111D33] border border-[#233653]"
                  >
                    <span className="font-bold text-[#F8FAFC] w-20">{proj.horizon}</span>
                    <div className="flex-1 mx-3 bg-[#172642] h-2 rounded-full overflow-hidden">
                      <div
                        className="bg-[#22C55E] h-full rounded-full"
                        style={{ width: `${proj.projected_soh_percent}%` }}
                      />
                    </div>
                    <div className="text-right font-mono tabular-nums">
                      <span className="font-bold text-[#22C55E]">{proj.projected_soh_percent}%</span>
                      <span className="text-[#94A3B8] text-[11px] ml-2">({proj.projected_range_km} km)</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-[#172642] border border-[#22C55E]/30 space-y-2 text-xs">
            <div className="font-bold text-[#F8FAFC] flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-[#22C55E]" />
              <span>Thermal & Longevity Insights</span>
            </div>
            <p className="text-[#94A3B8]">{data.temperature_impact.impact_summary}</p>
            <ul className="list-disc pl-5 space-y-1 text-[#94A3B8]">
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

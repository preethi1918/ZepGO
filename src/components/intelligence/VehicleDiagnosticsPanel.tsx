import React, { useState, useEffect, useCallback } from 'react';
import { Wrench, AlertTriangle, CheckCircle2, RefreshCw, Activity } from 'lucide-react';
import { Card } from '../ui/Card';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { PanelStateNotice } from './PanelStateNotice';
import {
  fetchMaintenanceDiagnostics,
  type MaintenanceDiagnoseResponse,
} from '../../services/intelligenceApi';
import { useAuth } from '../../context/AuthContext';

export const VehicleDiagnosticsPanel: React.FC = () => {
  const { activeVehicle } = useAuth();
  const vehicleId = activeVehicle?.id || 'baseline-ev';
  const expectedEff = activeVehicle?.efficiency ? Number((1000 / activeVehicle.efficiency).toFixed(2)) : 6.8;

  const [observedDist, setObservedDist] = useState(142);
  const [observedEnergy, setObservedEnergy] = useState(21.0);
  const [includeSensors, setIncludeSensors] = useState(false);
  const [tirePsi, setTirePsi] = useState(34);
  const [batteryTemp, setBatteryTemp] = useState(33);
  const [cellDeltaMv, setCellDeltaMv] = useState(18);
  const [regenEff, setRegenEff] = useState(66);

  const [data, setData] = useState<MaintenanceDiagnoseResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const performFetch = useCallback(async () => {
    const res = await fetchMaintenanceDiagnostics({
      vehicle_id: vehicleId,
      observed_distance_km: observedDist,
      observed_energy_kwh: observedEnergy,
      expected_efficiency_km_kwh: expectedEff,
      ...(includeSensors
        ? {
            tire_pressure_psi: tirePsi,
            battery_temp_c: batteryTemp,
            ambient_temp_c: 30,
            cell_voltage_delta_mv: cellDeltaMv,
            regen_efficiency_percent: regenEff,
          }
        : {}),
    });
    if (res.isLive && res.data) {
      setData(res.data);
      setError(null);
    } else {
      setError(res.error || 'Could not reach maintenance diagnostics service');
    }
    setLoading(false);
  }, [vehicleId, expectedEff, observedDist, observedEnergy, includeSensors, tirePsi, batteryTemp, cellDeltaMv, regenEff]);

  const runDiagnostics = useCallback(async () => {
    setLoading(true);
    setError(null);
    await performFetch();
  }, [performFetch]);

  useEffect(() => {
    void performFetch();
  }, [performFetch]);

  const statusBadgeVariant = data?.overall_status === 'NORMAL' ? 'success' : 'warning';

  return (
    <Card variant="solid" className="p-6 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#233653] pb-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <Wrench className="w-4 h-4 text-[#F59E0B]" />
            <h3 className="text-sm font-bold text-[#F8FAFC] uppercase tracking-wider">
              Predictive Vehicle Maintenance & Diagnostics
            </h3>
          </div>
          <p className="text-xs text-[#94A3B8]">
            Runs Isolation Forest anomaly detection across observed consumption & optional OBD/TPMS inputs without fabricating unmeasured faults.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {data && <Badge variant={statusBadgeVariant}>{data.overall_status.replace(/_/g, ' ')}</Badge>}
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              setObservedDist(65);
              setObservedEnergy(24.5);
              setIncludeSensors(true);
              setTirePsi(25);
              setBatteryTemp(48);
              setCellDeltaMv(55);
              setRegenEff(32);
            }}
          >
            Simulate Anomaly
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={() => void runDiagnostics()}
            isLoading={loading}
            leftIcon={<RefreshCw className="w-3.5 h-3.5" />}
          >
            Run Scan
          </Button>
        </div>
      </div>

      {/* Diagnostic Inputs */}
      <div className="space-y-3 p-4 rounded-2xl bg-[#0D1528] border border-[#233653] text-xs">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="space-y-1">
            <div className="flex justify-between font-semibold text-[#F8FAFC]">
              <span>Trip Distance Observed</span>
              <span className="font-mono text-[#22D3EE] tabular-nums">{observedDist} km</span>
            </div>
            <input
              type="range"
              min="20"
              max="350"
              value={observedDist}
              onChange={(e) => setObservedDist(Number(e.target.value))}
              className="w-full accent-[#22D3EE]"
            />
          </div>

          <div className="space-y-1">
            <div className="flex justify-between font-semibold text-[#F8FAFC]">
              <span>Energy Consumed</span>
              <span className="font-mono text-[#3B82F6] tabular-nums">{observedEnergy} kWh</span>
            </div>
            <input
              type="range"
              min="4"
              max="60"
              step="0.5"
              value={observedEnergy}
              onChange={(e) => setObservedEnergy(Number(e.target.value))}
              className="w-full accent-[#3B82F6]"
            />
          </div>

          <label className="flex items-center justify-between p-2.5 rounded-xl bg-[#111D33] border border-[#233653] cursor-pointer">
            <span className="font-semibold text-[#F8FAFC]">Include Optional OBD/TPMS Sensors</span>
            <input
              type="checkbox"
              checked={includeSensors}
              onChange={(e) => setIncludeSensors(e.target.checked)}
              className="w-4 h-4 accent-[#3B82F6]"
            />
          </label>
        </div>

        {includeSensors && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-[#233653]">
            <div>
              <label className="font-semibold text-[#94A3B8] block mb-1">Tyre PSI ({tirePsi})</label>
              <input type="range" min="20" max="42" value={tirePsi} onChange={(e) => setTirePsi(Number(e.target.value))} className="w-full accent-[#F59E0B]" />
            </div>
            <div>
              <label className="font-semibold text-[#94A3B8] block mb-1">Pack Temp ({batteryTemp}°C)</label>
              <input type="range" min="0" max="58" value={batteryTemp} onChange={(e) => setBatteryTemp(Number(e.target.value))} className="w-full accent-[#EF4444]" />
            </div>
            <div>
              <label className="font-semibold text-[#94A3B8] block mb-1">Cell Delta ({cellDeltaMv} mV)</label>
              <input type="range" min="5" max="120" value={cellDeltaMv} onChange={(e) => setCellDeltaMv(Number(e.target.value))} className="w-full accent-[#22D3EE]" />
            </div>
            <div>
              <label className="font-semibold text-[#94A3B8] block mb-1">Regen Capture ({regenEff}%)</label>
              <input type="range" min="15" max="85" value={regenEff} onChange={(e) => setRegenEff(Number(e.target.value))} className="w-full accent-[#22C55E]" />
            </div>
          </div>
        )}
      </div>

      <PanelStateNotice loading={loading} error={error} isEmpty={!loading && !error && !data} onRetry={() => void runDiagnostics()} />

      {!loading && !error && data && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
            <div className="p-4 rounded-xl bg-[#0D1528] border border-[#233653]">
              <span className="text-[10px] font-bold uppercase text-[#94A3B8] block">Observed Efficiency</span>
              <span className="text-2xl font-extrabold text-[#F8FAFC] font-mono tabular-nums">
                {data.observed_efficiency_km_kwh} km/kWh
              </span>
              <span className="text-[11px] text-[#94A3B8] block tabular-nums">
                Baseline: {data.expected_efficiency_km_kwh} km/kWh ({data.efficiency_deviation_percent >= 0 ? '+' : ''}
                {data.efficiency_deviation_percent}%)
              </span>
            </div>

            <div className="p-4 rounded-xl bg-[#0D1528] border border-[#233653]">
              <span className="text-[10px] font-bold uppercase text-[#94A3B8] block">Isolation Forest Score</span>
              <span className="text-2xl font-extrabold text-[#F8FAFC] font-mono tabular-nums">
                {data.isolation_forest_anomaly.anomaly_score}
              </span>
              <span className={`text-[11px] font-semibold block ${data.isolation_forest_anomaly.is_anomaly ? 'text-[#F59E0B]' : 'text-[#22C55E]'}`}>
                {data.isolation_forest_anomaly.is_anomaly ? 'Consumption Outlier Flagged' : 'Within Normal Distribution'}
              </span>
            </div>

            <div className="p-4 rounded-xl bg-[#0D1528] border border-[#233653]">
              <span className="text-[10px] font-bold uppercase text-[#94A3B8] block">Sensor Telemetry Coverage</span>
              <div className="flex flex-wrap gap-1.5 mt-2">
                {Object.entries(data.telemetry_coverage).map(([key, status]) => (
                  <span
                    key={key}
                    className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                      status === 'measured'
                        ? 'bg-[#22C55E]/15 text-[#22C55E] border-[#22C55E]/35'
                        : 'bg-[#111D33] text-[#94A3B8] border-[#233653]'
                    }`}
                  >
                    {key.replace(/_/g, ' ')}: {status === 'measured' ? 'Measured' : 'Not Connected'}
                  </span>
                ))}
              </div>
            </div>
          </div>

          <div
            className={`p-3.5 rounded-xl border text-xs flex items-start gap-2.5 ${
              data.overall_status === 'NORMAL'
                ? 'bg-[#22C55E]/10 border-[#22C55E]/35 text-[#86EFAC]'
                : 'bg-[#F59E0B]/10 border-[#F59E0B]/40 text-[#FCD34D]'
            }`}
          >
            {data.overall_status === 'NORMAL' ? (
              <CheckCircle2 className="w-4 h-4 text-[#22C55E] shrink-0 mt-0.5" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-[#F59E0B] shrink-0 mt-0.5" />
            )}
            <span>{data.diagnostic_summary}</span>
          </div>

          {data.warnings.length > 0 && (
            <div className="space-y-3">
              {data.warnings.map((w) => (
                <div
                  key={w.code}
                  className={`p-4 rounded-2xl border text-xs space-y-2 ${
                    w.severity === 'URGENT'
                      ? 'bg-[#EF4444]/10 border-[#EF4444]/40'
                      : w.severity === 'WARNING'
                        ? 'bg-[#F59E0B]/10 border-[#F59E0B]/40'
                        : 'bg-[#0D1528] border-[#233653]'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-[#F8FAFC] flex items-center gap-1.5">
                      <Activity className="w-3.5 h-3.5 text-[#F59E0B]" />
                      <span>
                        {w.title} ({w.component})
                      </span>
                    </span>
                    <Badge variant={w.severity === 'URGENT' ? 'error' : 'warning'}>{w.severity}</Badge>
                  </div>
                  <p className="text-[#94A3B8]">{w.explanation}</p>
                  <div className="p-2.5 rounded-xl bg-[#111D33] border border-[#233653] text-[11px] text-[#94A3B8]">
                    <strong className="text-[#F8FAFC]">Recommended Inspection:</strong> {w.recommended_action}
                    <span className="block text-[#64748B] font-mono mt-0.5">Evidence: {w.evidence}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </Card>
  );
};

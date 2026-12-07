import React, { useState, useEffect, useCallback } from 'react';
import { Wrench, AlertTriangle, CheckCircle2, RefreshCw, Activity } from 'lucide-react';
import { Card } from '../ui/Card';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { PanelStateNotice } from './PanelStateNotice';
import {
  fetchMaintenanceDiagnostics,
  type MaintenanceDiagnoseResponse
} from '../../services/intelligenceApi';
import { storage } from '../../utils/storage';

export const VehicleDiagnosticsPanel: React.FC = () => {
  const vehicle = storage.getVehicleData();
  const expectedEff = vehicle.efficiency ? Number((1000 / vehicle.efficiency).toFixed(2)) : 6.8;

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
      vehicle_id: vehicle.id || 'v-nexon-ev-max',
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
  }, [vehicle.id, expectedEff, observedDist, observedEnergy, includeSensors, tirePsi, batteryTemp, cellDeltaMv, regenEff]);

  const runDiagnostics = useCallback(async () => {
    setLoading(true);
    setError(null);
    await performFetch();
  }, [performFetch]);

  useEffect(() => {
    void performFetch();
  }, [performFetch]);

  const statusBadgeVariant =
    data?.overall_status === 'NORMAL'
      ? 'success'
      : data?.overall_status === 'WATCH'
      ? 'warning'
      : 'warning';

  return (
    <Card variant="solid" className="p-6 space-y-5 bg-white border-slate-200">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <Wrench className="w-4 h-4 text-amber-600" />
            <h3 className="text-sm font-black text-slate-900 uppercase tracking-wider">
              Predictive Vehicle Maintenance & Diagnostics
            </h3>
          </div>
          <p className="text-xs text-slate-500">
            Reuses Isolation Forest anomaly detection across efficiency & optional vehicle telemetry without fabricating unmeasured faults.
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
      <div className="space-y-3 p-4 rounded-2xl bg-slate-50 border border-slate-200 text-xs">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="space-y-1">
            <div className="flex justify-between font-bold text-slate-700">
              <span>Trip Distance Observed</span>
              <span className="font-mono">{observedDist} km</span>
            </div>
            <input
              type="range"
              min="20"
              max="350"
              value={observedDist}
              onChange={(e) => setObservedDist(Number(e.target.value))}
              className="w-full accent-emerald-600"
            />
          </div>

          <div className="space-y-1">
            <div className="flex justify-between font-bold text-slate-700">
              <span>Energy Consumed</span>
              <span className="font-mono">{observedEnergy} kWh</span>
            </div>
            <input
              type="range"
              min="4"
              max="60"
              step="0.5"
              value={observedEnergy}
              onChange={(e) => setObservedEnergy(Number(e.target.value))}
              className="w-full accent-blue-600"
            />
          </div>

          <label className="flex items-center justify-between p-2.5 rounded-xl bg-white border border-slate-200 cursor-pointer">
            <span className="font-bold text-slate-700">Include Optional OBD/TPMS Sensors</span>
            <input
              type="checkbox"
              checked={includeSensors}
              onChange={(e) => setIncludeSensors(e.target.checked)}
              className="w-4 h-4 accent-emerald-600"
            />
          </label>
        </div>

        {includeSensors && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-slate-200">
            <div>
              <label className="font-semibold text-slate-600 block mb-1">Tyre PSI ({tirePsi})</label>
              <input type="range" min="20" max="42" value={tirePsi} onChange={(e) => setTirePsi(Number(e.target.value))} className="w-full accent-amber-600" />
            </div>
            <div>
              <label className="font-semibold text-slate-600 block mb-1">Pack Temp ({batteryTemp}°C)</label>
              <input type="range" min="0" max="58" value={batteryTemp} onChange={(e) => setBatteryTemp(Number(e.target.value))} className="w-full accent-rose-600" />
            </div>
            <div>
              <label className="font-semibold text-slate-600 block mb-1">Cell Delta ({cellDeltaMv} mV)</label>
              <input type="range" min="5" max="120" value={cellDeltaMv} onChange={(e) => setCellDeltaMv(Number(e.target.value))} className="w-full accent-purple-600" />
            </div>
            <div>
              <label className="font-semibold text-slate-600 block mb-1">Regen Capture ({regenEff}%)</label>
              <input type="range" min="15" max="85" value={regenEff} onChange={(e) => setRegenEff(Number(e.target.value))} className="w-full accent-emerald-600" />
            </div>
          </div>
        )}
      </div>

      <PanelStateNotice loading={loading} error={error} isEmpty={!loading && !error && !data} onRetry={() => void runDiagnostics()} />

      {!loading && !error && data && (
        <div className="space-y-4">
          {/* Metrics */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
              <span className="text-[10px] font-bold uppercase text-slate-500 block">Observed Efficiency</span>
              <span className="text-2xl font-black text-slate-900 font-mono">{data.observed_efficiency_km_kwh} km/kWh</span>
              <span className="text-[11px] text-slate-500 block">
                Baseline: {data.expected_efficiency_km_kwh} km/kWh ({data.efficiency_deviation_percent >= 0 ? '+' : ''}
                {data.efficiency_deviation_percent}%)
              </span>
            </div>

            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
              <span className="text-[10px] font-bold uppercase text-slate-500 block">Isolation Forest Score</span>
              <span className="text-2xl font-black text-slate-900 font-mono">
                {data.isolation_forest_anomaly.anomaly_score}
              </span>
              <span className={`text-[11px] font-bold block ${data.isolation_forest_anomaly.is_anomaly ? 'text-amber-700' : 'text-emerald-700'}`}>
                {data.isolation_forest_anomaly.is_anomaly ? 'Consumption Outlier Flagged' : 'Within Normal Distribution'}
              </span>
            </div>

            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
              <span className="text-[10px] font-bold uppercase text-slate-500 block">Sensor Telemetry Coverage</span>
              <div className="flex flex-wrap gap-1.5 mt-2">
                {Object.entries(data.telemetry_coverage).map(([key, status]) => (
                  <span
                    key={key}
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                      status === 'measured'
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : 'bg-slate-100 text-slate-500 border-slate-200'
                    }`}
                  >
                    {key.replace(/_/g, ' ')}: {status === 'measured' ? 'Measured' : 'N/A'}
                  </span>
                ))}
              </div>
            </div>
          </div>

          {/* Summary */}
          <div className={`p-3.5 rounded-xl border text-xs flex items-start gap-2.5 ${
            data.overall_status === 'NORMAL'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-amber-50 border-amber-300 text-amber-950'
          }`}>
            {data.overall_status === 'NORMAL' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            )}
            <span>{data.diagnostic_summary}</span>
          </div>

          {/* Warnings List */}
          {data.warnings.length > 0 && (
            <div className="space-y-3">
              {data.warnings.map((w) => (
                <div
                  key={w.code}
                  className={`p-4 rounded-2xl border text-xs space-y-2 ${
                    w.severity === 'URGENT'
                      ? 'bg-rose-50 border-rose-300'
                      : w.severity === 'WARNING'
                      ? 'bg-amber-50 border-amber-300'
                      : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-extrabold text-slate-900 flex items-center gap-1.5">
                      <Activity className="w-3.5 h-3.5 text-amber-600" />
                      <span>{w.title} ({w.component})</span>
                    </span>
                    <Badge variant={w.severity === 'URGENT' ? 'warning' : 'info'}>{w.severity}</Badge>
                  </div>
                  <p className="text-slate-700">{w.explanation}</p>
                  <div className="p-2.5 rounded-xl bg-white/90 border border-slate-200 text-[11px]">
                    <strong className="text-slate-900">Recommended Inspection:</strong> {w.recommended_action}
                    <span className="block text-slate-500 font-mono mt-0.5">Evidence: {w.evidence}</span>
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

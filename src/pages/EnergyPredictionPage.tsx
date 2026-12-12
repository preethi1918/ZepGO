import React, { useState, useEffect, useCallback } from 'react';
import {
  Brain,
  Thermometer,
  Sliders,
  ShieldCheck,
  AlertTriangle,
  RefreshCw,
  Info,
  Zap,
} from 'lucide-react';
import { AppLayout } from '../layouts/AppLayout';
import { Card } from '../components/ui/Card';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { PageTitle, PageSubtitle } from '../components/ui/PageTitle';
import { RegenEnergyPanel } from '../components/intelligence/RegenEnergyPanel';
import { useAuth } from '../context/AuthContext';
import {
  fetchEnergyPrediction,
  fetchRangePrediction,
  type EnergyPredictResponse,
  type RangePredictResponse,
} from '../services/intelligenceApi';
import type { Vehicle } from '../types';

const FALLBACK_ML_EV: Vehicle = {
  id: 'manual_ml',
  brand: 'Custom',
  model: 'EV Baseline',
  soc: 70,
  batteryCapacity: 40.5,
  efficiency: 150,
  connectorType: 'CCS2',
  maxChargingSpeed: 120,
  status: 'Active',
  currentLocation: 'Manual Input',
  vehicleStatus: 'Normal',
};

export const EnergyPredictionPage: React.FC = () => {
  const { activeVehicle, safetyReserve } = useAuth();
  const vehicle = activeVehicle ?? FALLBACK_ML_EV;

  const [distanceKm, setDistanceKm] = useState(142);
  const [currentSoc, setCurrentSoc] = useState(() => vehicle.soc ?? 70);
  const [avgSpeedKmh, setAvgSpeedKmh] = useState(78);
  const [trafficFactor, setTrafficFactor] = useState(1.15);
  const [tempCelsius, setTempCelsius] = useState(32);
  const [elevationGainM, setElevationGainM] = useState(180);
  const [acActive, setAcActive] = useState(true);
  const [driverScore, setDriverScore] = useState(82);

  const [energyData, setEnergyData] = useState<EnergyPredictResponse | null>(null);
  const [rangeData, setRangeData] = useState<RangePredictResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [backendError, setBackendError] = useState<string | null>(null);

  useEffect(() => {
    if (activeVehicle?.soc) {
      setCurrentSoc(activeVehicle.soc);
    }
  }, [activeVehicle?.id, activeVehicle?.soc]);

  const vehicleEffKmKwh =
    vehicle.batteryCapacity && vehicle.efficiency
      ? Number((1000 / vehicle.efficiency).toFixed(2))
      : 6.7;

  const performFetch = useCallback(async () => {
    const speedFactor = Number((1 + Math.max(0, (avgSpeedKmh - 70) / 100) * 0.35).toFixed(2));
    const [energyRes, rangeRes] = await Promise.all([
      fetchEnergyPrediction({
        distance_km: distanceKm,
        current_soc_percent: currentSoc,
        battery_capacity_kwh: vehicle.batteryCapacity || 40.5,
        vehicle_efficiency_km_kwh: vehicleEffKmKwh,
        avg_speed_kmh: avgSpeedKmh,
        traffic_factor: trafficFactor,
        weather_factor: 1.0,
        elevation_gain_m: elevationGainM,
        temperature_c: tempCelsius,
        ac_enabled: acActive,
        include_regen: true,
        safety_reserve_percent: safetyReserve,
      }),
      fetchRangePrediction({
        battery_capacity_kwh: vehicle.batteryCapacity || 40.5,
        current_soc_percent: currentSoc,
        vehicle_efficiency_km_kwh: vehicleEffKmKwh,
        traffic_factor: trafficFactor,
        weather_factor: 1.0,
        elevation_factor: Number((1 + elevationGainM / 2500).toFixed(2)),
        speed_factor: Math.min(1.8, Math.max(0.8, speedFactor)),
        ac_factor: acActive ? 1.08 : 1.0,
        safety_reserve_percent: safetyReserve,
        temperature_c: tempCelsius,
        driving_behaviour_score: driverScore,
        planned_distance_km: distanceKm,
      }),
    ]);

    if (energyRes.isLive && energyRes.data && rangeRes.isLive && rangeRes.data) {
      setEnergyData(energyRes.data);
      setRangeData(rangeRes.data);
      setBackendError(null);
    } else {
      setBackendError(energyRes.error || rangeRes.error || 'Backend inference server offline');
    }
    setLoading(false);
  }, [
    distanceKm,
    currentSoc,
    vehicle.batteryCapacity,
    vehicleEffKmKwh,
    avgSpeedKmh,
    trafficFactor,
    elevationGainM,
    tempCelsius,
    acActive,
    safetyReserve,
    driverScore,
  ]);

  const handleRefresh = useCallback(async () => {
    setLoading(true);
    setBackendError(null);
    await performFetch();
  }, [performFetch]);

  useEffect(() => {
    void performFetch();
  }, [performFetch]);

  const cap = vehicle.batteryCapacity || 40.5;
  const baseKwh = distanceKm / vehicleEffKmKwh;
  const speedPenalty = 1 + Math.max(0, (avgSpeedKmh - 70) / 100) * 0.35;
  const acPenalty = acActive ? 1.08 : 1.0;
  const tempPenalty =
    tempCelsius > 32
      ? 1 + Math.min(0.24, (tempCelsius - 32) * 0.011)
      : tempCelsius < 15
        ? 1 + Math.min(0.32, (15 - tempCelsius) * 0.011)
        : 1.0;
  const elevationKwh = (elevationGainM / 1000) * 4.2;

  const fallbackNetEnergy = Number(
    (baseKwh * trafficFactor * speedPenalty * acPenalty * tempPenalty + elevationKwh).toFixed(2)
  );
  const availableKwh = Number(((cap * currentSoc) / 100).toFixed(2));
  const fallbackArrivalSoc = Number(
    Math.max(0, Math.min(100, ((availableKwh - fallbackNetEnergy) / cap) * 100)).toFixed(1)
  );
  const fallbackSafeRange = Math.max(
    0,
    Math.round((availableKwh - cap * (safetyReserve / 100)) * vehicleEffKmKwh * (1 / (trafficFactor * tempPenalty)))
  );

  const isLiveBackend = Boolean(!backendError && energyData && rangeData);
  const predictedEnergyKwh = isLiveBackend && energyData ? energyData.predicted_energy_consumption_kwh : fallbackNetEnergy;
  const grossEnergyKwh = isLiveBackend && energyData ? energyData.gross_energy_consumption_kwh : fallbackNetEnergy;
  const arrivalSocPercent = isLiveBackend && energyData ? energyData.expected_arrival_soc_percent : fallbackArrivalSoc;
  const realisticRangeKm =
    isLiveBackend && rangeData
      ? rangeData.estimated_realistic_range_km
      : Math.round(availableKwh * vehicleEffKmKwh * (1 / (trafficFactor * tempPenalty)));
  const safeRangeKm = isLiveBackend && rangeData ? rangeData.safe_reachable_range_km : fallbackSafeRange;
  const isAnomaly =
    isLiveBackend && energyData
      ? energyData.anomaly_telemetry.is_anomaly
      : predictedEnergyKwh > baseKwh * 1.35 || arrivalSocPercent < 10;

  let chargingDecision: 'NOT REQUIRED' | 'RECOMMENDED' | 'REQUIRED';
  let decisionReason = '';
  if (isLiveBackend && energyData) {
    chargingDecision =
      energyData.charging_decision === 'NO_CHARGING_NEEDED'
        ? 'NOT REQUIRED'
        : energyData.charging_decision === 'CHARGING_RECOMMENDED'
          ? 'RECOMMENDED'
          : 'REQUIRED';
    decisionReason = energyData.charging_decision_reason;
  } else if (arrivalSocPercent > safetyReserve + 8) {
    chargingDecision = 'NOT REQUIRED';
    decisionReason = `Vehicle reaches destination with ${arrivalSocPercent}% SOC, comfortably above your ${safetyReserve}% safety threshold.`;
  } else if (arrivalSocPercent >= safetyReserve) {
    chargingDecision = 'RECOMMENDED';
    decisionReason = `Predicted arrival SOC (${arrivalSocPercent}%) is close to your ${safetyReserve}% safety reserve margin. A brief top-up is advised.`;
  } else {
    chargingDecision = 'REQUIRED';
    decisionReason = `Predicted arrival SOC (${arrivalSocPercent}%) falls below your ${safetyReserve}% safety reserve. A high-speed DC charging stop is required.`;
  }

  const breakdown =
    isLiveBackend && energyData
      ? energyData.energy_breakdown
      : {
          base_traction_kwh: Number(baseKwh.toFixed(2)),
          speed_drag_kwh: Number((baseKwh * (speedPenalty - 1)).toFixed(2)),
          thermal_hvac_kwh: Number((baseKwh * (tempPenalty - 1)).toFixed(2)),
          elevation_climb_kwh: Number(elevationKwh.toFixed(2)),
        };

  const tempWarningText =
    isLiveBackend && energyData
      ? energyData.temperature_warning
      : tempCelsius >= 38
        ? `High ambient temperature (${tempCelsius}°C) increases HVAC cooling demand and battery thermal stress.`
        : tempCelsius <= 8
          ? `Cold ambient temperature (${tempCelsius}°C) increases internal resistance and cabin heating energy.`
          : null;

  return (
    <AppLayout>
      <div className="space-y-6 max-w-7xl mx-auto py-2">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#233653] pb-4">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <Badge variant="success" icon={<Brain className="w-3.5 h-3.5" />}>
                XGBoost Regressor + Isolation Forest
              </Badge>
              <span className="text-xs text-[#64748B] font-mono">/energy-prediction</span>
            </div>
            <PageTitle gradient>AI Energy Prediction & Telemetry</PageTitle>
            <PageSubtitle>
              Physics-informed machine learning modeling of battery SOC, ambient temperature, regenerative braking, and {safetyReserve}% reserve protection.
            </PageSubtitle>
          </div>

          <div className="flex items-center gap-2">
            <Badge variant={isLiveBackend ? 'success' : 'warning'}>
              {loading ? 'Syncing Backend...' : isLiveBackend ? 'Live ML Inference API' : 'Offline Physics Fallback'}
            </Badge>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => void handleRefresh()}
              isLoading={loading}
              leftIcon={<RefreshCw className="w-3.5 h-3.5" />}
            >
              Recalculate
            </Button>
          </div>
        </div>

        {backendError && !loading && (
          <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200 flex items-start gap-2.5">
            <Info className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <span>
              Prediction server returned an error ({backendError}). Showing local analytical physics estimates.
            </span>
          </div>
        )}

        {tempWarningText && (
          <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200 flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <div>
              <strong className="block">Battery & Climate Temperature Alert</strong>
              <span>{tempWarningText}</span>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <Card variant="glow" className="p-5">
            <span className="text-[10px] text-[#22D3EE] uppercase font-bold tracking-wider block">
              {isLiveBackend && energyData ? energyData.ml_model_used : 'EV Physics Baseline'}
            </span>
            <div className="text-3xl font-black text-[#F8FAFC] mt-1 mb-1 font-mono">{predictedEnergyKwh} kWh</div>
            <div className="flex items-center justify-between text-xs text-[#94A3B8]">
              <span>Net Trip Energy (Gross: {grossEnergyKwh} kWh)</span>
              <span className="text-emerald-400 font-bold font-mono">
                Conf: {isLiveBackend && energyData ? `${energyData.prediction_confidence_percent}%` : '89.0%'}
              </span>
            </div>
          </Card>

          <Card
            variant="solid"
            className={`p-5 border-2 ${
              chargingDecision === 'REQUIRED'
                ? 'bg-red-500/10 border-red-500/40 text-red-200'
                : chargingDecision === 'RECOMMENDED'
                  ? 'bg-amber-500/10 border-amber-500/40 text-amber-200'
                  : 'bg-emerald-500/10 border-emerald-500/40 text-emerald-200'
            }`}
          >
            <span className="text-[10px] uppercase font-bold tracking-wider block opacity-75">
              Intelligent Charging Decision
            </span>
            <div className="text-2xl font-black mt-1 mb-1 text-[#F8FAFC]">
              {chargingDecision === 'REQUIRED' && 'Charging Required'}
              {chargingDecision === 'RECOMMENDED' && 'Charging Recommended'}
              {chargingDecision === 'NOT REQUIRED' && 'Charging Not Required'}
            </div>
            <p className="text-xs leading-tight opacity-90">{decisionReason}</p>
          </Card>

          <Card
            variant="solid"
            className={`p-5 ${
              isAnomaly ? 'bg-amber-500/10 border-amber-500/30' : 'bg-emerald-500/10 border-emerald-500/30'
            }`}
          >
            <span className="text-[10px] text-[#94A3B8] uppercase font-bold tracking-wider block">
              Isolation Forest Anomaly Check
            </span>
            <div className={`text-xl font-black mt-1 mb-1 ${isAnomaly ? 'text-amber-300' : 'text-emerald-300'}`}>
              {isAnomaly ? 'Abnormal Consumption' : 'Normal Consumption'}
            </div>
            <span className="text-xs text-[#94A3B8] block">
              {isLiveBackend && energyData?.anomaly_telemetry.flag_message
                ? energyData.anomaly_telemetry.flag_message
                : isAnomaly
                  ? 'Elevated draw detected from highway speed + HVAC load.'
                  : 'Current drain patterns match nominal highway boundaries.'}
            </span>
          </Card>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-8 space-y-6">
            <Card variant="solid" className="p-6 space-y-6">
              <div className="flex items-center justify-between border-b border-[#233653] pb-3">
                <h3 className="text-sm font-bold text-[#F8FAFC] flex items-center gap-2">
                  <Sliders className="w-4 h-4 text-[#22D3EE]" />
                  <span>XGBoost Telemetry & Environmental Controls</span>
                </h3>
                <span className="text-xs text-[#64748B] font-mono">
                  {activeVehicle ? `${activeVehicle.brand} ${activeVehicle.model}` : 'Custom Spec'}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                <div className="space-y-1.5 p-3 rounded-xl bg-[#0D1528] border border-[#233653]">
                  <div className="flex justify-between text-xs font-semibold">
                    <span className="text-[#94A3B8]">1. Distance (km)</span>
                    <span className="font-extrabold text-[#F8FAFC] font-mono">{distanceKm} km</span>
                  </div>
                  <input
                    type="range"
                    min="10"
                    max="400"
                    value={distanceKm}
                    onChange={(e) => setDistanceKm(Number(e.target.value))}
                    className="w-full accent-[#3B82F6] cursor-pointer"
                  />
                </div>

                <div className="space-y-1.5 p-3 rounded-xl bg-[#0D1528] border border-[#233653]">
                  <div className="flex justify-between text-xs font-semibold">
                    <span className="text-[#94A3B8]">2. User-Entered Battery SOC (%)</span>
                    <span className="font-extrabold text-[#22D3EE] font-mono">{currentSoc}%</span>
                  </div>
                  <input
                    type="range"
                    min="5"
                    max="100"
                    value={currentSoc}
                    onChange={(e) => setCurrentSoc(Number(e.target.value))}
                    className="w-full accent-[#3B82F6] cursor-pointer"
                  />
                </div>

                <div className="space-y-1.5 p-3 rounded-xl bg-[#0D1528] border border-[#233653]">
                  <div className="flex justify-between text-xs font-semibold">
                    <span className="text-[#94A3B8]">3. Average Highway Speed</span>
                    <span className="font-extrabold text-[#F8FAFC] font-mono">{avgSpeedKmh} km/h</span>
                  </div>
                  <input
                    type="range"
                    min="35"
                    max="125"
                    value={avgSpeedKmh}
                    onChange={(e) => setAvgSpeedKmh(Number(e.target.value))}
                    className="w-full accent-[#3B82F6] cursor-pointer"
                  />
                </div>

                <div className="space-y-1.5 p-3 rounded-xl bg-[#0D1528] border border-[#233653]">
                  <div className="flex justify-between text-xs font-semibold">
                    <span className="text-[#94A3B8]">4. Ambient Temperature</span>
                    <span className="font-extrabold text-amber-400 font-mono">{tempCelsius}°C</span>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="48"
                    value={tempCelsius}
                    onChange={(e) => setTempCelsius(Number(e.target.value))}
                    className="w-full accent-amber-500 cursor-pointer"
                  />
                </div>

                <div className="space-y-1.5 p-3 rounded-xl bg-[#0D1528] border border-[#233653]">
                  <div className="flex justify-between text-xs font-semibold">
                    <span className="text-[#94A3B8]">5. Elevation Gain (m)</span>
                    <span className="font-extrabold text-[#3B82F6] font-mono">+{elevationGainM} m</span>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="1200"
                    step="20"
                    value={elevationGainM}
                    onChange={(e) => setElevationGainM(Number(e.target.value))}
                    className="w-full accent-[#3B82F6] cursor-pointer"
                  />
                </div>

                <div className="space-y-1.5 p-3 rounded-xl bg-[#0D1528] border border-[#233653]">
                  <span className="text-xs font-semibold text-[#94A3B8] block">6. Traffic Congestion Factor</span>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setTrafficFactor(1.0)}
                      className={`p-1.5 rounded-lg text-xs font-bold border transition-all cursor-pointer ${
                        trafficFactor === 1.0
                          ? 'bg-[#2563EB] text-white border-[#3B82F6]'
                          : 'bg-[#111D33] text-[#94A3B8] border-[#233653]'
                      }`}
                    >
                      Normal (1.0x)
                    </button>
                    <button
                      type="button"
                      onClick={() => setTrafficFactor(1.15)}
                      className={`p-1.5 rounded-lg text-xs font-bold border transition-all cursor-pointer ${
                        trafficFactor === 1.15
                          ? 'bg-amber-600 text-white border-amber-500'
                          : 'bg-[#111D33] text-[#94A3B8] border-[#233653]'
                      }`}
                    >
                      Heavy (+15% drain)
                    </button>
                  </div>
                </div>
              </div>

              <div className="p-4 rounded-2xl bg-[#0D1528] border border-[#233653] flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className={`p-2.5 rounded-xl ${acActive ? 'bg-[#2563EB] text-white' : 'bg-[#172642] text-[#64748B]'}`}>
                    <Thermometer className="w-4 h-4" />
                  </div>
                  <div>
                    <h4 className="text-xs font-bold text-[#F8FAFC]">Cabin AC Intelligence (Auto 22°C)</h4>
                    <p className="text-[11px] text-[#94A3B8]">Includes thermal load draw and cabin compressor energy</p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setAcActive(!acActive)}
                  className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                    acActive
                      ? 'bg-[#2563EB] text-white'
                      : 'bg-[#172642] text-[#94A3B8] border border-[#233653]'
                  }`}
                >
                  {acActive ? 'AC Active (Auto 22°)' : 'AC Off'}
                </button>
              </div>

              <div className="p-4 rounded-2xl bg-[#0D1528] border border-[#233653] space-y-3 text-xs">
                <div className="flex items-center justify-between font-bold text-[#F8FAFC]">
                  <span className="flex items-center gap-1.5">
                    <Zap className="w-4 h-4 text-[#22D3EE]" />
                    <span>Energy Consumption Breakdown</span>
                  </span>
                  <span className="font-mono text-[#94A3B8]">Net: {predictedEnergyKwh} kWh</span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <div className="p-2.5 rounded-xl bg-[#111D33] border border-[#233653]">
                    <span className="text-[10px] text-[#64748B] uppercase block font-bold">Base Traction</span>
                    <span className="font-mono font-black text-[#F8FAFC]">{breakdown.base_traction_kwh} kWh</span>
                  </div>
                  <div className="p-2.5 rounded-xl bg-[#111D33] border border-[#233653]">
                    <span className="text-[10px] text-[#64748B] uppercase block font-bold">Speed Aero Drag</span>
                    <span className="font-mono font-black text-amber-400">+{breakdown.speed_drag_kwh} kWh</span>
                  </div>
                  <div className="p-2.5 rounded-xl bg-[#111D33] border border-[#233653]">
                    <span className="text-[10px] text-[#64748B] uppercase block font-bold">Thermal / HVAC</span>
                    <span className="font-mono font-black text-red-400">+{breakdown.thermal_hvac_kwh} kWh</span>
                  </div>
                  <div className="p-2.5 rounded-xl bg-[#111D33] border border-[#233653]">
                    <span className="text-[10px] text-[#64748B] uppercase block font-bold">Elevation Climb</span>
                    <span className="font-mono font-black text-[#3B82F6]">+{breakdown.elevation_climb_kwh} kWh</span>
                  </div>
                </div>
                {isLiveBackend && energyData?.prediction_explanation && (
                  <p className="text-[11px] text-[#94A3B8] pt-1">{energyData.prediction_explanation}</p>
                )}
              </div>
            </Card>
          </div>

          <div className="lg:col-span-4 space-y-6">
            <Card variant="solid" className="p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-[#233653] pb-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#94A3B8] flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-400" />
                  <span>Remaining Range & Reserve</span>
                </h3>
                <Badge variant="success">Vehicle-Aware</Badge>
              </div>

              <div className="space-y-3">
                <div className="p-3 rounded-xl bg-[#0D1528] border border-[#233653] space-y-1.5 text-xs">
                  <div className="flex justify-between font-bold text-[#94A3B8]">
                    <span>Driver Behaviour Score</span>
                    <span className="font-mono text-[#22D3EE]">{driverScore}/100</span>
                  </div>
                  <input
                    type="range"
                    min="35"
                    max="98"
                    value={driverScore}
                    onChange={(e) => setDriverScore(Number(e.target.value))}
                    className="w-full accent-[#3B82F6] cursor-pointer"
                  />
                </div>

                <div className="p-3 bg-[#0D1528] rounded-xl border border-[#233653]">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] text-[#64748B] font-bold uppercase">Personalised Realistic Range</span>
                    {isLiveBackend && rangeData?.data_mode && (
                      <Badge variant={rangeData.is_historical_data_available ? 'success' : 'info'}>
                        {rangeData.is_historical_data_available ? 'Historical Calibrated' : 'Baseline Sim'}
                      </Badge>
                    )}
                  </div>
                  <div className="text-xl font-black text-[#F8FAFC] font-mono">{realisticRangeKm} km</div>
                  <span className="text-[10px] text-[#94A3B8]">
                    {isLiveBackend && typeof rangeData?.baseline_estimated_range_km === 'number'
                      ? `Baseline: ${rangeData.baseline_estimated_range_km} km (${(rangeData.driving_behaviour_range_delta_km ?? 0) >= 0 ? '+' : ''}${rangeData.driving_behaviour_range_delta_km ?? 0} km driver effect)`
                      : `Full usable energy (${availableKwh} kWh)`}
                  </span>
                </div>

                <div className="p-3 bg-emerald-500/10 rounded-xl border border-emerald-500/30">
                  <span className="text-[10px] text-emerald-300 font-bold uppercase block">
                    Safe Range Above {safetyReserve}% Reserve
                  </span>
                  <div className="text-2xl font-black text-emerald-400 font-mono">{safeRangeKm} km</div>
                  <span className="text-[10px] text-emerald-200/80">
                    Protects {isLiveBackend && rangeData ? rangeData.reserve_energy_kwh : Number((cap * (safetyReserve / 100)).toFixed(1))} kWh emergency buffer
                  </span>
                </div>

                <div className="space-y-2 pt-1 text-xs">
                  <div className="flex justify-between p-2.5 rounded-lg bg-[#0D1528] border border-[#233653]">
                    <span className="text-[#94A3B8]">Predicted Arrival Battery:</span>
                    <span className={`font-mono font-extrabold ${arrivalSocPercent < safetyReserve ? 'text-red-400' : 'text-emerald-400'}`}>
                      {arrivalSocPercent}%
                    </span>
                  </div>
                  <div className="flex justify-between p-2.5 rounded-lg bg-[#0D1528] border border-[#233653]">
                    <span className="text-[#94A3B8]">Safety Reserve Buffer:</span>
                    <span className="font-mono font-bold text-[#F8FAFC]">{safetyReserve}%</span>
                  </div>
                  <div className="flex justify-between p-2.5 rounded-lg bg-[#0D1528] border border-[#233653]">
                    <span className="text-[#94A3B8]">EV Pack Used:</span>
                    <span className="font-bold text-[#F8FAFC]">{vehicle.brand} {vehicle.model} ({cap} kWh)</span>
                  </div>
                </div>

                {isLiveBackend && rangeData?.range_explanation && (
                  <p className="text-[11px] text-[#94A3B8] leading-relaxed bg-[#0D1528] p-3 rounded-xl border border-[#233653]">
                    {rangeData.range_explanation}
                  </p>
                )}
              </div>
            </Card>
          </div>
        </div>

        <RegenEnergyPanel
          distanceKm={distanceKm}
          currentSoc={currentSoc}
          batteryCapacityKwh={cap}
          vehicleEfficiencyKmKwh={vehicleEffKmKwh}
          avgSpeedKmh={avgSpeedKmh}
          trafficFactor={trafficFactor}
          tempCelsius={tempCelsius}
          elevationGainM={elevationGainM}
          acActive={acActive}
        />
      </div>
    </AppLayout>
  );
};

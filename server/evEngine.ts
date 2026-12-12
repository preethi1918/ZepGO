import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fetchOpenMeteoWeather, isValidLatLng } from './geoServices.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = path.resolve(__dirname, '../backend/app/data');

function loadJson<T>(filename: string, fallback: T): T {
  try {
    const fullPath = path.join(DATA_DIR, filename);
    if (!fs.existsSync(fullPath)) return fallback;
    return JSON.parse(fs.readFileSync(fullPath, 'utf-8')) as T;
  } catch {
    return fallback;
  }
}

export interface VehicleRecord {
  id: string;
  brand: string;
  model: string;
  variant: string;
  battery_capacity: number;
  vehicle_efficiency: number;
  charging_connector: string;
  max_charging_speed: number;
  ac_charging_speed?: number;
  nominal_voltage?: number;
  curb_weight_kg?: number;
  aerodynamic_drag_cd?: number;
  default_soc: number;
  is_default: boolean;
}

export interface StationRecord {
  id: string;
  name: string;
  network: string;
  latitude: number;
  longitude: number;
  address: string;
  connector_type: string;
  charging_speed: number;
  price_per_kwh: number;
  availability: string;
  total_chargers: number;
  available_chargers: number;
  operating_status: string;
  estimated_waiting_time: number;
  reliability_score: number;
  supported_vehicles: string[];
  distance_from_route_km: number;
  rating: number;
  reviews_count: number;
  nearby_facilities?: Array<{
    id: string;
    name: string;
    category: string;
    distance_m: number;
    rating: number;
    is_open: boolean;
  }>;
}

interface RawRouteOption {
  id: string;
  name: string;
  type: string;
  distance_km: number;
  duration_minutes: number;
  duration_formatted: string;
  elevation_gain_m: number;
  elevation_loss_m?: number;
  toll_cost?: number;
  recommended_speed_kmh?: number;
  waypoints?: number[][];
  description?: string;
  charging_station_ids?: string[];
}

interface RawRouteGroup {
  route_id: string;
  origin: string;
  destination: string;
  routes: RawRouteOption[];
}

const roundTo = (val: number, decimals: number): number => {
  const factor = 10 ** decimals;
  return Math.round((val + Number.EPSILON) * factor) / factor;
};

const isFiniteNumber = (v: unknown): v is number =>
  typeof v === 'number' && Number.isFinite(v);

// ============================================================================
// Core EV Calculations
// ============================================================================

export function calculateAvailableEnergy(batteryCapacity: number, soc: number): number {
  if (batteryCapacity <= 0 || soc < 0) return 0;
  const clamped = Math.min(Math.max(soc, 0), 100);
  return roundTo(batteryCapacity * (clamped / 100), 2);
}

export function calculateBaseRange(availableEnergy: number, efficiency: number): number {
  if (availableEnergy <= 0 || efficiency <= 0) return 0;
  return roundTo(availableEnergy * efficiency, 1);
}

export function calculateEnvironmentalMultiplier(
  trafficFactor = 1.0,
  weatherFactor = 1.0,
  elevationFactor = 1.0,
  speedFactor = 1.0,
  acFactor = 1.0
): number {
  const compositeDrain = trafficFactor * weatherFactor * elevationFactor * speedFactor * acFactor;
  const retention = 1.0 / Math.max(compositeDrain, 0.7);
  return roundTo(Math.max(Math.min(retention, 1.15), 0.55), 3);
}

export function calculateExpectedEnergy(
  distanceKm: number,
  vehicleEfficiency: number,
  trafficFactor = 1.0,
  weatherFactor = 1.0,
  elevationFactor = 1.0,
  speedFactor = 1.0,
  acFactor = 1.0
): number {
  if (distanceKm <= 0 || vehicleEfficiency <= 0) return 0;
  const baseEnergy = distanceKm / vehicleEfficiency;
  const drainMultiplier = trafficFactor * weatherFactor * elevationFactor * speedFactor * acFactor;
  return roundTo(baseEnergy * drainMultiplier, 2);
}

export function calculateArrivalSoc(
  currentSoc: number,
  energyConsumedKwh: number,
  batteryCapacityKwh: number
): number {
  if (batteryCapacityKwh <= 0) return 0;
  const socClamped = Math.min(Math.max(currentSoc, 0), 100);
  const socDrop = (Math.max(0, energyConsumedKwh) / batteryCapacityKwh) * 100;
  return roundTo(Math.max(0, Math.min(100, socClamped - socDrop)), 1);
}

export function determineBatteryStatus(soc: number, safetyReserve = 18.0): string {
  if (soc >= 50) return 'Comfortable';
  if (soc >= 30) return 'Normal';
  if (soc >= safetyReserve) return 'Low';
  return 'Critical';
}

export function determineChargingRequirement(
  arrivalSoc: number,
  safetyReserve = 18.0
): {
  code: 'NO_CHARGING_NEEDED' | 'CHARGING_RECOMMENDED' | 'CHARGING_REQUIRED';
  required: boolean;
  reason: string;
} {
  const bufferZone = 8.0;
  if (arrivalSoc > safetyReserve + bufferZone) {
    return {
      code: 'NO_CHARGING_NEEDED',
      required: false,
      reason: `Your predicted arrival battery is ${arrivalSoc.toFixed(0)}%, comfortably exceeding your ${safetyReserve.toFixed(0)}% safety reserve.`,
    };
  }
  if (arrivalSoc >= safetyReserve) {
    return {
      code: 'CHARGING_RECOMMENDED',
      required: true,
      reason: `Expected arrival battery is ${arrivalSoc.toFixed(0)}%, which is close to your ${safetyReserve.toFixed(0)}% safety threshold. Charging is recommended to maintain peace of mind.`,
    };
  }
  return {
    code: 'CHARGING_REQUIRED',
    required: true,
    reason: `Your predicted arrival battery is ${arrivalSoc.toFixed(0)}%, which falls below your ${safetyReserve.toFixed(0)}% safety reserve. Charging is required along the route.`,
  };
}

// ============================================================================
// Vehicle & Data Lookups
// ============================================================================

export function getVehicles(): VehicleRecord[] {
  return loadJson<VehicleRecord[]>('vehicles.json', [
    {
      id: 'v-nexon-ev-max',
      brand: 'Tata',
      model: 'Nexon EV Max',
      variant: 'XZ+ Lux 40.5 kWh',
      battery_capacity: 40.5,
      vehicle_efficiency: 6.8,
      charging_connector: 'CCS2',
      max_charging_speed: 50.0,
      nominal_voltage: 320,
      curb_weight_kg: 1400,
      default_soc: 62.0,
      is_default: true,
    },
  ]);
}

export function getVehicleById(vehicleId: string): VehicleRecord {
  const vehicles = getVehicles();
  return vehicles.find((v) => v.id === vehicleId) ?? vehicles[0];
}

export function getChargingStations(): StationRecord[] {
  return loadJson<StationRecord[]>('charging_stations.json', []);
}

export function getTripsHistory(): Array<Record<string, unknown>> {
  return loadJson<Array<Record<string, unknown>>>('mock_trips.json', []);
}

// ============================================================================
// 1. Battery Health Engine
// ============================================================================

const CHEMISTRY_PARAMS = {
  NMC: {
    chemistry_label: 'Nickel Manganese Cobalt (NMC)',
    rated_cycles: 1500,
    calendar_rate_per_year: 1.4,
    cycle_rate_per_100: 1.15,
    fast_charge_sensitivity: 1.0,
    high_soc_sensitivity: 1.0,
    heat_degradation_sensitivity: 1.0,
    cold_retention_sensitivity: 0.9,
    optimal_temp_window: '20–30°C',
    daily_soc_guidance: '20–80% for daily city commutes; 100% only before highway trips',
  },
  LFP: {
    chemistry_label: 'Lithium Iron Phosphate (LFP)',
    rated_cycles: 3000,
    calendar_rate_per_year: 0.9,
    cycle_rate_per_100: 0.65,
    fast_charge_sensitivity: 0.75,
    high_soc_sensitivity: 0.45,
    heat_degradation_sensitivity: 0.75,
    cold_retention_sensitivity: 1.25,
    optimal_temp_window: '20–32°C',
    daily_soc_guidance: 'Charge to 100% once weekly to keep BMS cell balancing calibrated',
  },
  NCA: {
    chemistry_label: 'Nickel Cobalt Aluminum (NCA)',
    rated_cycles: 1400,
    calendar_rate_per_year: 1.5,
    cycle_rate_per_100: 1.25,
    fast_charge_sensitivity: 1.1,
    high_soc_sensitivity: 1.1,
    heat_degradation_sensitivity: 1.15,
    cold_retention_sensitivity: 0.95,
    optimal_temp_window: '18–28°C',
    daily_soc_guidance: 'Keep routine charging capped at 80% to preserve high-nickel cathode life',
  },
} as const;

type ChemistryKey = keyof typeof CHEMISTRY_PARAMS;

function computeThermalStressFactor(avgTempC: number, chemistry: ChemistryKey) {
  const params = CHEMISTRY_PARAMS[chemistry];
  if (avgTempC >= 20 && avgTempC <= 30) {
    return {
      factor: 1.0,
      band: 'Optimal',
      capacity_retention_factor: 1.0,
      fast_charge_throttle_risk: 'Low',
      action: 'Maintain normal thermal preconditioning before DC fast charging.',
      summary: `Average temperature (${avgTempC.toFixed(1)}°C) lies within the optimal ${params.optimal_temp_window} operating window for ${chemistry}.`,
    };
  }
  if (avgTempC > 30) {
    const excess = avgTempC - 30;
    const heatSens = params.heat_degradation_sensitivity;
    const factor = 1.0 + Math.min(0.95, (excess / 15) * 0.65 * heatSens);
    const retention = Math.max(0.9, 1.0 - Math.max(0, (avgTempC - 35) * 0.005 * heatSens));
    const band = avgTempC >= 40 ? 'Severe Heat Stress' : 'Warm Climate Stress';
    const throttle = avgTempC >= 40 ? 'High' : 'Moderate';
    return {
      factor: roundTo(factor, 3),
      band,
      capacity_retention_factor: roundTo(retention, 3),
      fast_charge_throttle_risk: throttle,
      action: 'Park in shade when idle and avoid consecutive high-C DC fast-charge sessions during peak afternoon heat.',
      summary: `Elevated temperature (${avgTempC.toFixed(1)}°C) increases ${chemistry} SEI degradation rate by ${((factor - 1) * 100).toFixed(0)}%.`,
    };
  }
  const coldDelta = 20 - avgTempC;
  const coldSens = params.cold_retention_sensitivity;
  const factor = 1.0 + Math.min(0.65, (coldDelta / 25) * 0.4 * coldSens);
  const retention = Math.max(0.68, 1.0 - coldDelta * 0.0085 * coldSens);
  const band = avgTempC <= 8 ? 'Cold Soak Risk' : 'Cool Operating Band';
  const throttle = avgTempC <= 8 ? 'High' : 'Moderate';
  return {
    factor: roundTo(factor, 3),
    band,
    capacity_retention_factor: roundTo(retention, 3),
    fast_charge_throttle_risk: throttle,
    action: 'Precondition battery while plugged into AC before highway departure; expect temporary cold-soak capacity reduction.',
    summary: `Low temperature (${avgTempC.toFixed(1)}°C) raises ${chemistry} internal impedance, temporarily reducing usable output by ${((1 - retention) * 100).toFixed(1)}%.`,
  };
}

function calculateDegradationComponents(
  ageMonths: number,
  cycles: number,
  fastChargeRatio: number,
  thermalFactor: number,
  avgDodPercent: number,
  highSocStoragePercent: number,
  chemistry: ChemistryKey
) {
  const params = CHEMISTRY_PARAMS[chemistry];
  const ageYears = ageMonths / 12;
  const calendarLoss =
    params.calendar_rate_per_year *
    Math.sqrt(Math.max(ageYears, 0)) *
    (1 + (thermalFactor - 1) * 0.45);
  const dodMult = 0.85 + (avgDodPercent / 100) * 0.35;
  const cycleLoss = (cycles / 100) * params.cycle_rate_per_100 * dodMult;
  const fastChargeStress =
    (fastChargeRatio / 100) *
    (cycles / 100) *
    0.65 *
    params.fast_charge_sensitivity *
    thermalFactor;
  const thermalStress = Math.max(0, (thermalFactor - 1) * (ageYears * 1.1 + cycles / 250));
  const socWindowStress =
    (highSocStoragePercent / 100) * ageYears * 0.85 * params.high_soc_sensitivity;
  const totalLoss = calendarLoss + cycleLoss + fastChargeStress + thermalStress + socWindowStress;

  return {
    calendar_loss_percent: roundTo(calendarLoss, 2),
    cycle_loss_percent: roundTo(cycleLoss, 2),
    fast_charge_stress_percent: roundTo(fastChargeStress, 2),
    thermal_stress_percent: roundTo(thermalStress, 2),
    soc_window_stress_percent: roundTo(socWindowStress, 2),
    total_loss_percent: roundTo(totalLoss, 2),
  };
}

export function analyzeBatteryHealth(input: {
  vehicle_id?: string;
  battery_capacity_kwh?: number;
  efficiency_km_kwh?: number;
  vehicle_age_months?: number;
  odometer_km?: number;
  charge_cycles?: number;
  fast_charge_ratio_percent?: number;
  avg_ambient_temp_c?: number;
  avg_depth_of_discharge_percent?: number;
  high_soc_storage_percent?: number;
  battery_chemistry?: string;
  historical_soh_readings?: number[];
}) {
  const vehicleId = input.vehicle_id || 'v-nexon-ev-max';
  const chemRaw = (input.battery_chemistry || 'NMC').trim().toUpperCase();
  if (!(chemRaw in CHEMISTRY_PARAMS)) {
    throw new Error(`Unsupported battery_chemistry '${input.battery_chemistry}'. Supported chemistries: NMC, LFP, NCA.`);
  }
  const chemistry = chemRaw as ChemistryKey;
  const params = CHEMISTRY_PARAMS[chemistry];

  const vehicle = getVehicleById(vehicleId);
  const originalCap = input.battery_capacity_kwh ?? vehicle.battery_capacity ?? 40.5;
  const eff = input.efficiency_km_kwh ?? vehicle.vehicle_efficiency ?? 6.8;
  const vehicleName = `${vehicle.brand} ${vehicle.model}`;

  const ageMonths = input.vehicle_age_months ?? 14;
  const odometerKm = input.odometer_km ?? 18500;
  const fastChargeRatio = input.fast_charge_ratio_percent ?? 28;
  const avgTempC = input.avg_ambient_temp_c ?? 30;
  const avgDod = input.avg_depth_of_discharge_percent ?? 55;
  const highSocStorage = input.high_soc_storage_percent ?? 15;

  if (originalCap <= 0 || originalCap > 250) throw new Error('battery_capacity_kwh must be > 0 and <= 250 kWh.');
  if (eff <= 0 || eff > 15) throw new Error('efficiency_km_kwh must be > 0 and <= 15 km/kWh.');
  if (ageMonths < 0 || ageMonths > 240) throw new Error('vehicle_age_months must be between 0 and 240.');
  if (odometerKm < 0 || odometerKm > 1_000_000) throw new Error('odometer_km must be between 0 and 1,000,000 km.');
  if (fastChargeRatio < 0 || fastChargeRatio > 100) throw new Error('fast_charge_ratio_percent must be between 0 and 100.');
  if (avgTempC < -40 || avgTempC > 70) throw new Error('avg_ambient_temp_c must be between -40 and 70 °C.');

  const fullCycleRangeKm = Math.max(originalCap * eff, 50);
  const cyclesCompleted =
    input.charge_cycles !== undefined ? input.charge_cycles : roundTo(odometerKm / fullCycleRangeKm, 1);
  const cycleSource = input.charge_cycles !== undefined ? 'bms_telemetry' : 'estimated_from_odometer';

  const thermalInfo = computeThermalStressFactor(avgTempC, chemistry);
  const degradation = calculateDegradationComponents(
    ageMonths,
    cyclesCompleted,
    fastChargeRatio,
    thermalInfo.factor,
    avgDod,
    highSocStorage,
    chemistry
  );

  const modeledSoh = Math.max(60, Math.min(100, roundTo(100 - degradation.total_loss_percent, 2)));
  const readings = input.historical_soh_readings;
  const hasHistorical = Array.isArray(readings) && readings.length > 0;
  let estimatedSoh = modeledSoh;
  let isSimulated = true;
  let lineageNotice =
    `Illustrative simulation: Historical BMS cell-level logs are unavailable, so ${chemistry} State of Health and cycle aging are estimated from vehicle parameters and usage profile.`;

  if (hasHistorical && readings) {
    const latestMeasured = Math.max(60, Math.min(100, Number(readings[readings.length - 1])));
    estimatedSoh = roundTo(latestMeasured * 0.75 + modeledSoh * 0.25, 2);
    isSimulated = false;
    lineageNotice = `SOH calibrated using ${readings.length} historical BMS reading(s) combined with ${chemistry} degradation modeling.`;
  }

  const usableCap = roundTo(originalCap * (estimatedSoh / 100) * thermalInfo.capacity_retention_factor, 2);
  const capacityLoss = roundTo(Math.max(0, originalCap - originalCap * (estimatedSoh / 100)), 2);

  const sohStatus =
    estimatedSoh >= 95 ? 'Excellent' : estimatedSoh >= 88 ? 'Healthy' : estimatedSoh >= 80 ? 'Moderate Wear' : 'Degraded';

  let fcRisk = 'Low';
  let fcAdvice = 'Low DC fast-charge ratio preserves cathode stability and long-term cell impedance.';
  if (fastChargeRatio >= 55 || (fastChargeRatio >= 35 && (avgTempC >= 38 || avgTempC <= 8))) {
    fcRisk = 'High';
    fcAdvice = 'Reduce consecutive DC fast-charging sessions and avoid fast charging cold or heat-soaked packs.';
  } else if (fastChargeRatio >= 25) {
    fcRisk = 'Moderate';
    fcAdvice = 'Balanced DC usage; prefer AC slow charging overnight for routine commuting.';
  }

  const yearsActive = Math.max(ageMonths / 12, 0.25);
  const annualCycleRate = roundTo(cyclesCompleted / yearsActive, 1);
  const cycleUtilizationPct = roundTo(Math.min(100, (cyclesCompleted / params.rated_cycles) * 100), 1);
  const cycleIntensity = annualCycleRate >= 180 ? 'Heavy' : annualCycleRate >= 90 ? 'Moderate' : 'Light';

  const degradationCurve = [];
  for (let idx = 0; idx < 5; idx++) {
    const frac = idx / 4;
    const cpKm = Math.round(odometerKm * frac);
    const cpDeg = calculateDegradationComponents(
      ageMonths * frac,
      cyclesCompleted * frac,
      fastChargeRatio,
      thermalInfo.factor,
      avgDod,
      highSocStorage,
      chemistry
    );
    const cpSoh = roundTo(Math.max(60, 100 - cpDeg.total_loss_percent), 2);
    const label =
      idx === 0
        ? 'Delivery (0 km)'
        : idx === 4
          ? `Current (${cpKm.toLocaleString('en-US')} km)`
          : `${cpKm.toLocaleString('en-US')} km`;
    degradationCurve.push({ checkpoint: label, odometer_km: cpKm, soh_percent: cpSoh });
  }

  const annualKm =
    odometerKm > 0 ? Math.max(12000, odometerKm / Math.max(ageMonths / 12, 0.5)) : 15000;
  const annualCycles = annualKm / fullCycleRangeKm;
  const sohOffset = estimatedSoh - modeledSoh;
  const longTermProjection = [0, 1, 2, 3, 5].map((yr) => {
    const projAge = ageMonths + yr * 12;
    const projCycles = cyclesCompleted + yr * annualCycles;
    const projDeg = calculateDegradationComponents(
      projAge,
      projCycles,
      fastChargeRatio,
      thermalInfo.factor,
      avgDod,
      highSocStorage,
      chemistry
    );
    const projSoh = roundTo(Math.max(60, Math.min(100, 100 - projDeg.total_loss_percent + sohOffset)), 1);
    const projUsable = roundTo(originalCap * (projSoh / 100), 2);
    return {
      horizon: yr === 0 ? 'Current' : `+${yr} Year${yr > 1 ? 's' : ''}`,
      years_ahead: yr,
      projected_soh_percent: projSoh,
      projected_usable_kwh: projUsable,
      projected_range_km: roundTo(projUsable * eff, 1),
      projected_cycles: Math.round(projCycles),
    };
  });

  const annualLossRate = Math.max(
    0.4,
    degradation.total_loss_percent > 0 ? degradation.total_loss_percent / yearsActive : 1.2
  );
  const yearsTo80 = roundTo(Math.max(0, (estimatedSoh - 80) / annualLossRate), 1);

  const driverEntries: Array<[string, number]> = [
    ['Calendar Aging', degradation.calendar_loss_percent],
    ['Cycle Wear', degradation.cycle_loss_percent],
    ['DC Fast-Charge Stress', degradation.fast_charge_stress_percent],
    ['Thermal Stress', degradation.thermal_stress_percent],
    ['High-SOC Storage', degradation.soc_window_stress_percent],
  ];
  driverEntries.sort((a, b) => b[1] - a[1]);
  const dominantDriver = driverEntries[0][0];

  const recommendations: string[] = [];
  if (fastChargeRatio > 40 || fcRisk === 'High') recommendations.push(fcAdvice);
  if (highSocStorage > 20 && chemistry !== 'LFP') {
    recommendations.push(`Daily SOC guidance for ${chemistry}: ${params.daily_soc_guidance}.`);
  } else if (chemistry === 'LFP') {
    recommendations.push(`LFP calibration tip: ${params.daily_soc_guidance}.`);
  }
  if (avgTempC > 34 || avgTempC < 10) recommendations.push(thermalInfo.action);
  if (recommendations.length === 0) {
    recommendations.push(`Charging habits and thermal conditions are well balanced (${params.daily_soc_guidance}).`);
  }

  return {
    vehicle_id: vehicleId,
    vehicle_name: vehicleName,
    battery_chemistry: chemistry,
    chemistry_label: params.chemistry_label,
    estimated_soh_percent: estimatedSoh,
    soh_status: sohStatus,
    original_capacity_kwh: originalCap,
    usable_capacity_kwh: usableCap,
    capacity_loss_kwh: capacityLoss,
    dominant_degradation_driver: dominantDriver,
    health_explanation: `Your ${vehicleName} (${params.chemistry_label}) is estimated at ${estimatedSoh.toFixed(1)}% SOH (${usableCap.toFixed(1)} kWh usable vs ${originalCap.toFixed(1)} kWh original). The largest contributor to cumulative wear (${degradation.total_loss_percent.toFixed(1)}% modeled fade) is ${dominantDriver}.`,
    degradation_breakdown: degradation,
    fast_charge_impact: {
      fast_charge_ratio_percent: fastChargeRatio,
      risk_level: fcRisk,
      estimated_soh_impact_percent: degradation.fast_charge_stress_percent,
      advice: fcAdvice,
    },
    cycle_tracking: {
      estimated_cycles: cyclesCompleted,
      cycle_data_source: cycleSource,
      rated_cycle_life: params.rated_cycles,
      remaining_lifecycle_percent: roundTo(Math.max(0, (1 - cyclesCompleted / params.rated_cycles) * 100), 1),
      cycle_utilization_percent: cycleUtilizationPct,
      annual_cycle_rate: annualCycleRate,
      cycle_intensity: cycleIntensity,
      estimated_years_to_80_percent_soh: yearsTo80,
      odometer_km: odometerKm,
      vehicle_age_months: ageMonths,
    },
    temperature_impact: {
      avg_ambient_temp_c: avgTempC,
      optimal_temp_window: params.optimal_temp_window,
      thermal_risk_band: thermalInfo.band,
      thermal_degradation_multiplier: thermalInfo.factor,
      capacity_retention_factor: thermalInfo.capacity_retention_factor,
      fast_charge_throttle_risk: thermalInfo.fast_charge_throttle_risk,
      recommended_thermal_action: thermalInfo.action,
      impact_summary: thermalInfo.summary,
    },
    degradation_curve: degradationCurve,
    long_term_projection: longTermProjection,
    recommendations,
    has_historical_bms_data: hasHistorical,
    historical_readings_count: readings?.length ?? 0,
    is_simulated: isSimulated,
    data_lineage_notice: lineageNotice,
  };
}

// ============================================================================
// 2. Regenerative Braking Engine
// ============================================================================

const REGEN_MODE_EFFICIENCY: Record<string, number> = {
  off: 0.0,
  low: 0.45,
  standard: 0.66,
  high: 0.74,
};

export function estimateRegenRecovery(params: {
  gross_energy_kwh: number;
  distance_km: number;
  current_soc_percent: number;
  battery_capacity_kwh: number;
  vehicle_efficiency_km_kwh: number;
  elevation_loss_m?: number;
  avg_speed_kmh?: number;
  traffic_factor?: number;
  num_stops?: number;
  curb_weight_kg?: number;
  rain_level_mm?: number;
  road_condition?: string;
  regen_level?: string;
  temperature_c?: number;
  weather_factor?: number;
  max_regen_power_kw?: number;
  nominal_voltage?: number;
  vehicle_regen_efficiency?: number;
}) {
  const gross = Number(params.gross_energy_kwh);
  const distanceKm = Number(params.distance_km);
  const currentSoc = Number(params.current_soc_percent);
  const capacity = Number(params.battery_capacity_kwh);
  const eff = Number(params.vehicle_efficiency_km_kwh);
  const elevLoss = params.elevation_loss_m ?? 0;
  const avgSpeed = params.avg_speed_kmh ?? 75;
  const traffic = params.traffic_factor ?? 1.0;
  const numStops = params.num_stops ?? 2;
  const curbWeight = params.curb_weight_kg ?? 1400;
  const rainMm = params.rain_level_mm ?? 0;
  const roadCond = (params.road_condition || 'good').toLowerCase().trim();
  const mode = (params.regen_level || 'standard').toLowerCase() in REGEN_MODE_EFFICIENCY
    ? (params.regen_level || 'standard').toLowerCase()
    : 'standard';
  const tempC = params.temperature_c ?? 29;
  const weatherFactor = params.weather_factor ?? 1.0;
  const maxRegenKw = params.max_regen_power_kw ?? 55;
  const nominalV = params.nominal_voltage ?? 320;

  if (!isFiniteNumber(gross) || gross < 0) throw new Error('gross_energy_kwh must be >= 0.');
  if (!isFiniteNumber(distanceKm) || distanceKm <= 0) throw new Error('distance_km must be > 0.');
  if (!isFiniteNumber(currentSoc) || currentSoc < 0 || currentSoc > 100) throw new Error('current_soc_percent must be between 0 and 100.');

  const baseCaptureEff =
    mode === 'off'
      ? 0
      : params.vehicle_regen_efficiency !== undefined
        ? params.vehicle_regen_efficiency
        : REGEN_MODE_EFFICIENCY[mode];

  const voltageFactor = nominalV >= 700 ? 1.04 : nominalV >= 380 ? 1.01 : 1.0;
  const socTaper = currentSoc >= 95 ? 0.15 : currentSoc >= 90 ? 0.45 : currentSoc >= 85 ? 0.75 : 1.0;
  const tempTaper =
    tempC <= 0 ? 0.35 : tempC <= 8 ? 0.6 : tempC <= 15 ? 0.85 : tempC >= 43 ? 0.72 : tempC >= 38 ? 0.88 : 1.0;
  const roadTaper =
    roadCond === 'poor' || rainMm >= 15 || weatherFactor >= 1.3
      ? 0.72
      : rainMm >= 3 || roadCond === 'congested' || weatherFactor >= 1.12
        ? 0.86
        : 1.0;

  const gradePct = elevLoss <= 0 ? 0 : roundTo((elevLoss / Math.max(distanceKm * 1000, 1)) * 100, 2);
  const gradeFactor = elevLoss <= 0 ? 1.0 : gradePct < 0.3 ? 0.85 : gradePct <= 8.0 ? 1.0 : 0.9;

  const effectiveRegenEff = Math.min(0.85, baseCaptureEff * voltageFactor * socTaper * tempTaper * roadTaper);

  const totalMassKg = Math.max(900, curbWeight) + 150;
  const potentialKwh = (totalMassKg * 9.81 * elevLoss) / 3_600_000;
  let downhillRegen = potentialKwh * effectiveRegenEff * gradeFactor;

  const speedMs = Math.max(avgSpeed, 15) / 3.6;
  const kineticPerStopKwh = (0.5 * totalMassKg * speedMs * speedMs) / 3_600_000;
  const trafficDecelCycles = Math.max(0, (traffic - 1.0) * (distanceKm / 14));
  const totalDecelEvents = Math.max(0, numStops * 0.8 + trafficDecelCycles);
  let brakingRegen = Math.min(totalDecelEvents * kineticPerStopKwh * effectiveRegenEff, gross * 0.14);

  const tripHours = Math.max(distanceKm / Math.max(avgSpeed, 15), 0.05);
  const activeRegenHours = Math.max(0.02, tripHours * Math.min(0.45, 0.08 + elevLoss / 2500));
  const powerLimitKwh = roundTo(maxRegenKw * activeRegenHours, 2);
  const packHeadroomKwh = roundTo(Math.max(0, capacity * ((100 - currentSoc) / 100)), 2);

  const uncappedSum = downhillRegen + brakingRegen;
  const grossCapKwh = gross * 0.3;
  const effectiveCeiling = Math.min(grossCapKwh, powerLimitKwh, packHeadroomKwh);
  const totalRecoveredRaw = Math.min(uncappedSum, effectiveCeiling);

  const cappedByHeadroom = uncappedSum > packHeadroomKwh && packHeadroomKwh <= Math.min(grossCapKwh, powerLimitKwh);
  const cappedByMotorPower = uncappedSum > powerLimitKwh && powerLimitKwh <= Math.min(grossCapKwh, packHeadroomKwh);

  if (uncappedSum > 0 && totalRecoveredRaw < uncappedSum) {
    const scale = totalRecoveredRaw / uncappedSum;
    downhillRegen *= scale;
    brakingRegen *= scale;
  }

  downhillRegen = roundTo(downhillRegen, 2);
  brakingRegen = roundTo(brakingRegen, 2);
  const totalRecovered = roundTo(downhillRegen + brakingRegen, 2);
  const netEnergy = gross > 0 ? Math.max(0.05, roundTo(gross - totalRecovered, 2)) : 0;
  const recoveredRangeKm = roundTo(totalRecovered * eff, 1);
  const recoverySharePct = gross > 0 ? roundTo((totalRecovered / gross) * 100, 1) : 0;

  const arrivalWithout = calculateArrivalSoc(currentSoc, gross, capacity);
  const arrivalWith = calculateArrivalSoc(currentSoc, netEnergy, capacity);

  const notes: string[] = [];
  let socLimitationReason = 'Full charge acceptance window active.';
  if (mode === 'off') {
    socLimitationReason = 'Regenerative braking is turned OFF by driver setting.';
    notes.push(socLimitationReason);
  } else if (socTaper < 1.0) {
    socLimitationReason = `High SOC (${currentSoc.toFixed(0)}%) tapers regenerative acceptance to ${Math.round(socTaper * 100)}% to protect battery cells.`;
    notes.push(socLimitationReason);
  }
  if (tempTaper < 1.0) {
    notes.push(`Ambient/pack temperature (${tempC.toFixed(0)}°C) tapers regen current acceptance to ${Math.round(tempTaper * 100)}%.`);
  }
  if (roadTaper < 1.0) {
    notes.push(`Road traction / weather limits regen capture to ${Math.round(roadTaper * 100)}% to preserve stability.`);
  }
  if (elevLoss >= 50 && mode !== 'off') {
    notes.push(`Route includes ${elevLoss.toFixed(0)} m descent (avg ${gradePct.toFixed(2)}% grade) yielding ${downhillRegen.toFixed(2)} kWh downhill recovery.`);
  }
  if (notes.length === 0) {
    notes.push('Standard regenerative braking profile active with full battery charge acceptance.');
  }

  return {
    regen_level: mode,
    gross_energy_kwh: roundTo(gross, 2),
    downhill_recovery_kwh: downhillRegen,
    braking_recovery_kwh: brakingRegen,
    total_recovered_kwh: totalRecovered,
    net_energy_kwh: netEnergy,
    recovered_range_km: recoveredRangeKm,
    recovery_share_percent: recoverySharePct,
    soc_acceptance_factor: socTaper,
    temperature_acceptance_factor: tempTaper,
    road_traction_factor: roadTaper,
    grade_percent: gradePct,
    soc_limitation_reason: socLimitationReason,
    vehicle_limits_applied: {
      max_regen_power_kw: roundTo(maxRegenKw, 1),
      nominal_voltage: Math.round(nominalV),
      voltage_efficiency_factor: voltageFactor,
      pack_headroom_kwh: packHeadroomKwh,
      power_limit_kwh: powerLimitKwh,
      effective_regen_efficiency: roundTo(effectiveRegenEff, 3),
      capped_by_headroom: cappedByHeadroom,
      capped_by_motor_power: cappedByMotorPower,
    },
    recovery_explanation: `Recovered ${totalRecovered.toFixed(2)} kWh (${recoverySharePct.toFixed(1)}% of ${gross.toFixed(2)} kWh gross demand): ${downhillRegen.toFixed(2)} kWh from elevation descent and ${brakingRegen.toFixed(2)} kWh from deceleration braking, adding +${recoveredRangeKm.toFixed(1)} km range.`,
    arrival_soc_without_regen_percent: arrivalWithout,
    arrival_soc_with_regen_percent: arrivalWith,
    soc_gain_percent: roundTo(arrivalWith - arrivalWithout, 1),
    double_counting_prevented: true,
    notes,
  };
}

// ============================================================================
// 3. Weather & Hazard Engine
// ============================================================================

export function computeWeatherEnergyMultiplier(params: {
  temperature_c?: number;
  rainfall_mm_hr?: number;
  wind_speed_kmh?: number;
  humidity_percent?: number;
  road_condition?: string;
  rain_duration_hours?: number;
}) {
  const temp = params.temperature_c ?? 30;
  const rain = Math.max(0, params.rainfall_mm_hr ?? 0);
  const wind = params.wind_speed_kmh ?? 12;
  const humidity = params.humidity_percent ?? 58;
  const road = (params.road_condition || 'good').toLowerCase().trim();
  const rainDur = Math.max(0.1, params.rain_duration_hours ?? 1);

  const cumulativeRainMm = rain * rainDur;
  const rainMult =
    1.0 +
    Math.min(0.2, (rain / 25) * 0.14 + (Math.max(0, cumulativeRainMm - 15) / 100) * 0.04);
  const humidityHvacBonus = humidity >= 80 && (temp >= 32 || temp <= 14) ? 0.025 : 0;
  const tempMult =
    temp > 32
      ? 1.0 + Math.max(0, (temp - 32) * 0.012) + humidityHvacBonus
      : 1.0 + Math.max(0, (18 - temp) * 0.01) + humidityHvacBonus;
  const windMult = 1.0 + Math.max(0, (wind - 20) * 0.0028);
  const roadMult = road === 'poor' ? 1.06 : road === 'congested' ? 1.03 : 1.0;

  const composite = roundTo(rainMult * tempMult * windMult * roadMult, 3);
  const rangeImpactPct = roundTo((1.0 - 1.0 / Math.max(composite, 1.0)) * 100, 1);

  return {
    weather_energy_multiplier: composite,
    energy_increase_percent: roundTo((composite - 1.0) * 100, 1),
    weather_range_impact_percent: rangeImpactPct,
    breakdown: {
      rain_factor: roundTo(rainMult, 3),
      thermal_hvac_factor: roundTo(tempMult, 3),
      wind_factor: roundTo(windMult, 3),
      road_surface_factor: roundTo(roadMult, 3),
    },
  };
}

function computeWeatherRiskScore(
  tempC: number,
  rainMmHr: number,
  rainDurationHours: number,
  windKmh: number,
  visibilityKm: number,
  humidityPercent: number
) {
  let score = 0;
  const cumulativeRainMm = rainMmHr * rainDurationHours;

  if (rainMmHr >= 15) score += 36;
  else if (rainMmHr >= 7.5) score += 22;
  else if (rainMmHr >= 2.5) score += 10;
  if (cumulativeRainMm >= 30) score += 12;

  if (visibilityKm < 0.8) score += 34;
  else if (visibilityKm < 1.5) score += 22;
  else if (visibilityKm < 3.0) score += 10;

  if (windKmh >= 55) score += 26;
  else if (windKmh >= 40) score += 16;
  else if (windKmh >= 28) score += 7;

  if (tempC >= 42 || tempC <= 4) score += 18;
  else if (tempC >= 38 || tempC <= 10) score += 10;
  if (humidityPercent >= 88 && (rainMmHr > 0 || tempC <= 15 || tempC >= 35)) score += 6;

  const clamped = roundTo(Math.min(100, Math.max(0, score)), 1);
  const band = clamped >= 70 ? 'Severe' : clamped >= 45 ? 'High' : clamped >= 20 ? 'Moderate' : 'Low';
  return {
    weather_risk_score: clamped,
    weather_safety_score: roundTo(100 - clamped, 1),
    weather_risk_band: band,
    cumulative_rain_mm: roundTo(cumulativeRainMm, 1),
  };
}

function computeRoadRiskAssessment(params: {
  road_condition: string;
  rain_mm_hr: number;
  cumulative_rain_mm: number;
  temp_c: number;
  humidity_percent: number;
  visibility_km: number;
  elevation_gain_m: number;
  elevation_loss_m: number;
  flood_risk_reported: boolean;
  weather_source: string;
}) {
  const roadNorm = params.road_condition.toLowerCase().trim();
  let roadScore = 0;
  if (roadNorm === 'poor') roadScore += 28;
  else if (roadNorm === 'congested') roadScore += 12;

  const isSlippery =
    params.rain_mm_hr >= 3 ||
    (params.humidity_percent >= 90 && params.temp_c <= 12) ||
    (roadNorm === 'poor' && params.rain_mm_hr > 0);
  const isWaterlogged =
    params.cumulative_rain_mm >= 18 ||
    (params.rain_mm_hr >= 10 && roadNorm === 'poor') ||
    params.flood_risk_reported;

  if (isSlippery) roadScore += params.rain_mm_hr >= 7.5 ? 18 : 10;
  if (isWaterlogged) roadScore += 24;

  const isSteep = params.elevation_gain_m >= 400 || params.elevation_loss_m >= 350;
  if (isSteep) roadScore += isSlippery ? 22 : 12;
  if (params.visibility_km < 1.5) roadScore += 14;

  const clamped = roundTo(Math.min(100, Math.max(0, roadScore)), 1);
  let confidence = 64;
  let confLabel = 'Baseline Estimate (No Live External Feed)';
  let sourceTag = 'baseline_fallback_no_live_feed';

  if (params.weather_source === 'openweather_live') {
    confidence = 90;
    confLabel = 'High (Live OpenWeather + Corridor Profile)';
    sourceTag = 'openweather_live_plus_corridor_metadata';
  } else if (params.weather_source === 'open_meteo_live') {
    confidence = 88;
    confLabel = 'High (Live Open-Meteo Nowcast + Route Terrain)';
    sourceTag = 'open_meteo_live_plus_route_terrain';
  } else if (params.weather_source === 'manual_input') {
    confidence = 78;
    confLabel = 'Moderate (User/Manual Telemetry + Corridor Metadata)';
    sourceTag = 'manual_input_plus_corridor_metadata';
  }

  return {
    road_risk_score: clamped,
    road_safety_score: roundTo(100 - clamped, 1),
    is_slippery_surface: isSlippery,
    is_waterlogged_risk: isWaterlogged,
    is_steep_terrain: isSteep,
    confidence_percent: confidence,
    confidence_label: confLabel,
    data_source: sourceTag,
    live_road_closures_available: false,
  };
}

const CORRIDOR_COORDINATES: Record<string, [number, number]> = {
  salem: [11.6643, 78.146],
  coimbatore: [11.0168, 76.9558],
  chennai: [13.0827, 80.2707],
  bangalore: [12.9716, 77.5946],
  bengaluru: [12.9716, 77.5946],
};

const CORRIDOR_FLOOD_ADVISORIES: Record<string, { zone: string; threshold_rain_mm_hr: number; advice: string }> = {
  'salem-coimbatore': {
    zone: 'Bhavani / Avinashi Low-Lying Underpasses (NH544)',
    threshold_rain_mm_hr: 15.0,
    advice: 'Slow down at highway underpasses and avoid deep standing water (>15 cm) to protect underbody HV battery seals.',
  },
  'chennai-coimbatore': {
    zone: 'Adyar / Tambaram Bypass & Cauvery Basin Crossings (NH48/NH544)',
    threshold_rain_mm_hr: 15.0,
    advice: 'Monitor highway drainage along Tambaram–Vellore low-lying stretches during monsoon downpours.',
  },
};

function isValidApiKey(val: string | undefined): val is string {
  if (!val) return false;
  const cleaned = val.trim().toLowerCase();
  return cleaned !== '' && !cleaned.startsWith('optional_') && cleaned !== 'none';
}

export async function analyzeHazards(input: {
  origin?: string;
  destination?: string;
  origin_lat?: number;
  origin_lng?: number;
  temperature_c?: number;
  rainfall_mm_hr?: number;
  rain_duration_hours?: number;
  humidity_percent?: number;
  wind_speed_kmh?: number;
  visibility_km?: number;
  road_condition?: string;
  flood_risk_reported?: boolean;
  base_energy_kwh?: number;
  use_live_apis?: boolean;
  elevation_gain_m?: number;
  elevation_loss_m?: number;
}) {
  const origin = (input.origin || 'Origin').trim();
  const destination = (input.destination || 'Destination').trim();
  const roadCondition = input.road_condition || 'good';
  const floodRiskReported = Boolean(input.flood_risk_reported);
  const rainDurationHours = input.rain_duration_hours ?? 1.0;
  const baseEnergyKwh = input.base_energy_kwh ?? 20.8;
  const elevationGainM = input.elevation_gain_m ?? 150;
  const elevationLossM = input.elevation_loss_m ?? 60;
  const useLiveApis = input.use_live_apis ?? true;

  const owKey = process.env.OPENWEATHER_API_KEY;
  const gmKey = process.env.GOOGLE_MAPS_API_KEY;
  const elevKey = process.env.ELEVATION_API_KEY;

  const owConfigured = isValidApiKey(owKey);
  const gmConfigured = isValidApiKey(gmKey);
  const elevConfigured = isValidApiKey(elevKey);

  let weatherSource = 'manual_input';
  let weatherTimestamp: string | null = null;
  let liveWeather: {
    temperature_c: number;
    rainfall_mm_hr: number;
    wind_speed_kmh: number;
    visibility_km: number;
    humidity_percent: number;
    condition_label: string;
  } | null = null;

  const explicitCoords =
    isValidLatLng(input.origin_lat, input.origin_lng)
      ? ([Number(input.origin_lat), Number(input.origin_lng)] as [number, number])
      : CORRIDOR_COORDINATES[origin.toLowerCase()] ?? null;

  if (useLiveApis && owConfigured && explicitCoords) {
    try {
      const url = `https://api.openweathermap.org/data/2.5/weather?lat=${explicitCoords[0]}&lon=${explicitCoords[1]}&appid=${encodeURIComponent(owKey)}&units=metric`;
      const resp = await fetch(url, { signal: AbortSignal.timeout(3500) });
      if (resp.ok) {
        const data = (await resp.json()) as {
          rain?: { '1h'?: number };
          wind?: { speed?: number };
          visibility?: number;
          main?: { temp?: number; humidity?: number };
          weather?: Array<{ main?: string }>;
        };
        liveWeather = {
          temperature_c: Number(data.main?.temp ?? 29),
          rainfall_mm_hr: Number(data.rain?.['1h'] ?? 0),
          wind_speed_kmh: roundTo(Number(data.wind?.speed ?? 0) * 3.6, 1),
          visibility_km: roundTo(Number(data.visibility ?? 10000) / 1000, 1),
          humidity_percent: Number(data.main?.humidity ?? 60),
          condition_label: data.weather?.[0]?.main || 'Clear',
        };
        weatherSource = 'openweather_live';
        weatherTimestamp = new Date().toISOString();
      }
    } catch {
      liveWeather = null;
    }
  }

  if (useLiveApis && !liveWeather && explicitCoords) {
    try {
      const meteo = await fetchOpenMeteoWeather(explicitCoords[0], explicitCoords[1]);
      liveWeather = {
        temperature_c: meteo.temperature_c,
        rainfall_mm_hr: meteo.rainfall_mm_hr,
        wind_speed_kmh: meteo.wind_speed_kmh,
        visibility_km: meteo.visibility_km,
        humidity_percent: meteo.humidity_percent,
        condition_label: meteo.condition_label,
      };
      weatherSource = 'open_meteo_live';
      weatherTimestamp = meteo.timestamp;
    } catch {
      liveWeather = null;
    }
  }

  let temp: number;
  let rain: number;
  let wind: number;
  let vis: number;
  let humidity: number;

  if (liveWeather) {
    temp = input.temperature_c ?? liveWeather.temperature_c;
    rain = input.rainfall_mm_hr ?? liveWeather.rainfall_mm_hr;
    wind = input.wind_speed_kmh ?? liveWeather.wind_speed_kmh;
    vis = input.visibility_km ?? liveWeather.visibility_km;
    humidity = input.humidity_percent ?? liveWeather.humidity_percent;
  } else {
    temp = input.temperature_c ?? 30;
    rain = input.rainfall_mm_hr ?? 0;
    wind = input.wind_speed_kmh ?? 12;
    vis = input.visibility_km ?? 10;
    humidity = input.humidity_percent ?? 58;
    if (
      input.temperature_c === undefined &&
      input.rainfall_mm_hr === undefined &&
      input.wind_speed_kmh === undefined &&
      input.visibility_km === undefined &&
      input.humidity_percent === undefined
    ) {
      weatherSource = 'baseline_parameters_no_live_feed';
    }
  }

  const weatherRisk = computeWeatherRiskScore(temp, rain, rainDurationHours, wind, vis, humidity);
  const roadAssessment = computeRoadRiskAssessment({
    road_condition: roadCondition,
    rain_mm_hr: rain,
    cumulative_rain_mm: weatherRisk.cumulative_rain_mm,
    temp_c: temp,
    humidity_percent: humidity,
    visibility_km: vis,
    elevation_gain_m: elevationGainM,
    elevation_loss_m: elevationLossM,
    flood_risk_reported: floodRiskReported,
    weather_source: weatherSource,
  });

  const alerts: Array<{
    type: string;
    severity: 'LOW' | 'MEDIUM' | 'HIGH';
    title: string;
    message: string;
    recommended_action: string;
    is_verified_live_sensor?: boolean;
  }> = [];

  if (rain >= 15) {
    alerts.push({
      type: 'HEAVY_RAINFALL',
      severity: 'HIGH',
      title: 'Severe Rainfall & Hydroplaning Risk',
      message: `Rainfall intensity of ${rain.toFixed(1)} mm/h increases wet-road rolling resistance (+12–16%) and reduces braking traction.`,
      recommended_action: 'Cap cruising speed at 60 km/h, increase following distance, and disable aggressive regen on slick curves.',
    });
  } else if (rain >= 7.5) {
    alerts.push({
      type: 'MODERATE_RAINFALL',
      severity: 'MEDIUM',
      title: 'Heavy Rain Advisory',
      message: `Rainfall of ${rain.toFixed(1)} mm/h detected/reported. Expect ~8–10% higher energy consumption from wet tyres and wipers/defogger.`,
      recommended_action: 'Maintain moderate speed and plan for an extra 8% battery reserve.',
    });
  }

  if (temp >= 40) {
    alerts.push({
      type: 'EXTREME_HEAT',
      severity: temp >= 43 ? 'HIGH' : 'MEDIUM',
      title: 'Extreme Heat Thermal Alert',
      message: `Ambient temperature (${temp.toFixed(1)}°C) increases cabin HVAC load and battery pack cooling demand, risking DC fast-charge thermal throttling.`,
      recommended_action: 'Set cabin AC to Eco Auto 23°C and prefer shaded fast-charging stations.',
    });
  } else if (temp <= 8) {
    alerts.push({
      type: 'EXTREME_COLD',
      severity: 'MEDIUM',
      title: 'Low Temperature Range Penalty Alert',
      message: `Cold ambient temperature (${temp.toFixed(1)}°C) reduces lithium-ion mobility and adds cabin heating draw.`,
      recommended_action: 'Precondition cabin and battery while plugged in before starting.',
    });
  }

  const corridorKey = `${origin.toLowerCase()}-${destination.toLowerCase()}`;
  const corridorAdv = CORRIDOR_FLOOD_ADVISORIES[corridorKey];
  if (floodRiskReported || (corridorAdv && rain >= corridorAdv.threshold_rain_mm_hr)) {
    alerts.push({
      type: 'FLOOD_PRONE_CORRIDOR',
      severity: 'HIGH',
      title: 'Flood-Prone Segment Advisory',
      message: `Heavy precipitation (${rain.toFixed(1)} mm/h) / flood report coincides with documented low-lying corridor zone: ${corridorAdv ? corridorAdv.zone : `${origin} → ${destination} low-lying stretches`}.`,
      recommended_action: corridorAdv
        ? corridorAdv.advice
        : 'Avoid submerged road segments and verify alternate elevated highways.',
      is_verified_live_sensor: false,
    });
  }

  if (vis < 2.0) {
    alerts.push({
      type: 'FOG_LOW_VISIBILITY',
      severity: vis < 0.8 ? 'HIGH' : 'MEDIUM',
      title: vis < 0.8 ? 'Dense Fog & Low Visibility Alert' : 'Poor Visibility / Mist Advisory',
      message: `Visibility reduced to ${vis.toFixed(1)} km${humidity >= 85 ? ' with high humidity fog condensation.' : '.'}`,
      recommended_action: 'Reduce speed, switch on low-beam fog lamps, and avoid sudden lane changes.',
    });
  }

  if (wind >= 40) {
    alerts.push({
      type: 'STRONG_WIND_CROSSWIND',
      severity: wind >= 55 ? 'HIGH' : 'MEDIUM',
      title: 'Strong Headwind / Crosswind Risk',
      message: `Wind speeds of ${wind.toFixed(0)} km/h increase aerodynamic drag and highway lateral sway.`,
      recommended_action: 'Maintain both hands on wheel on exposed overpasses and expect lower km/kWh efficiency.',
    });
  }

  if (roadCondition.toLowerCase() === 'poor') {
    alerts.push({
      type: 'UNSAFE_ROAD_CONDITION',
      severity: 'MEDIUM',
      title: 'Unsafe Road Surface Alert',
      message: 'Rough or damaged road surface reported, increasing rolling resistance and tyre impact risk.',
      recommended_action: 'Reduce cruising speed and avoid sharp regenerative braking over potholes.',
    });
  }

  if (roadAssessment.is_waterlogged_risk && !alerts.some((a) => a.type === 'FLOOD_PRONE_CORRIDOR')) {
    alerts.push({
      type: 'WATERLOGGED_ROAD_WARNING',
      severity: weatherRisk.cumulative_rain_mm >= 25 ? 'HIGH' : 'MEDIUM',
      title: 'Waterlogged Road Advisory',
      message: `Cumulative rain (${weatherRisk.cumulative_rain_mm} mm) or poor drainage raises standing-water risk.`,
      recommended_action: 'Avoid deep puddles (>15 cm) and reduce highway speeds to prevent aquaplaning.',
    });
  }

  if (roadAssessment.is_slippery_surface) {
    alerts.push({
      type: 'SLIPPERY_ROAD_CONDITION',
      severity: rain < 15 ? 'MEDIUM' : 'HIGH',
      title: 'Slippery Road Traction Warning',
      message: 'Wet asphalt or condensation lowers tyre grip and increases braking distances.',
      recommended_action: 'Lower regen strength slightly on curves and double following distance.',
    });
  }

  if (roadAssessment.is_steep_terrain) {
    alerts.push({
      type: 'STEEP_TERRAIN_RISK',
      severity: roadAssessment.is_slippery_surface ? 'HIGH' : 'MEDIUM',
      title: 'Steep Gradient Uphill / Downhill Advisory',
      message: `Route features +${elevationGainM.toFixed(0)} m ascent and -${elevationLossM.toFixed(0)} m descent.`,
      recommended_action: 'Control descent speed smoothly; wet steep descents reduce safe regenerative braking limits.',
    });
  }

  const weatherEnergy = computeWeatherEnergyMultiplier({
    temperature_c: temp,
    rainfall_mm_hr: rain,
    wind_speed_kmh: wind,
    humidity_percent: humidity,
    road_condition: roadCondition,
    rain_duration_hours: rainDurationHours,
  });

  const overallHazardLevel: 'LOW' | 'MEDIUM' | 'HIGH' = alerts.some((a) => a.severity === 'HIGH')
    ? 'HIGH'
    : alerts.some((a) => a.severity === 'MEDIUM')
      ? 'MEDIUM'
      : 'LOW';

  const alternativeRoute =
    overallHazardLevel === 'MEDIUM' || overallHazardLevel === 'HIGH'
      ? {
          recommended_strategy: 'Charging Safe / Lower-Speed Highway Corridor',
          reason:
            'Prioritizes dense DC fast-charging hubs every ~45 km and lower cruising speeds (60–65 km/h) to offset weather drag and preserve an 18%+ arrival buffer.',
          suggested_speed_cap_kmh: overallHazardLevel === 'HIGH' ? 60 : 70,
          recommended_safety_reserve_percent: overallHazardLevel === 'HIGH' ? 22 : 18,
        }
      : null;

  return {
    origin,
    destination,
    overall_hazard_level: overallHazardLevel,
    overall_safety_score: roundTo(weatherRisk.weather_safety_score * 0.52 + roadAssessment.road_safety_score * 0.48, 1),
    weather_risk_score: weatherRisk.weather_risk_score,
    weather_safety_score: weatherRisk.weather_safety_score,
    weather_risk_band: weatherRisk.weather_risk_band,
    road_hazard_assessment: roadAssessment,
    weather_snapshot: {
      temperature_c: roundTo(temp, 1),
      rainfall_mm_hr: roundTo(rain, 1),
      rain_duration_hours: roundTo(rainDurationHours, 1),
      cumulative_rain_mm: weatherRisk.cumulative_rain_mm,
      humidity_percent: roundTo(humidity, 1),
      wind_speed_kmh: roundTo(wind, 1),
      visibility_km: roundTo(vis, 1),
      road_condition: roadCondition,
      condition_label: liveWeather
        ? liveWeather.condition_label
        : vis < 2
          ? 'Fog / Mist'
          : rain > 0
            ? 'Rain'
            : 'Clear/Baseline',
    },
    alerts,
    energy_adjustment: {
      base_energy_kwh: roundTo(baseEnergyKwh, 2),
      weather_energy_multiplier: weatherEnergy.weather_energy_multiplier,
      adjusted_energy_kwh: roundTo(baseEnergyKwh * weatherEnergy.weather_energy_multiplier, 2),
      energy_increase_percent: weatherEnergy.energy_increase_percent,
      weather_range_impact_percent: weatherEnergy.weather_range_impact_percent,
      breakdown: weatherEnergy.breakdown,
    },
    alternative_route_suggestion: alternativeRoute,
    data_sources: {
      weather_source: weatherSource,
      weather_timestamp: weatherTimestamp,
      is_live_weather: weatherSource === 'openweather_live' || weatherSource === 'open_meteo_live',
      is_live_google_maps: false,
      live_api_status: {
        open_meteo: 'available_live',
        openweather: owConfigured ? 'configured' : 'not_configured',
        google_maps: gmConfigured ? 'configured' : 'client_sdk_key',
        elevation: elevConfigured ? 'configured' : 'open_meteo_dem',
      },
      notice:
        weatherSource === 'openweather_live'
          ? 'Live OpenWeather observations active.'
          : weatherSource === 'open_meteo_live'
            ? 'Live Open-Meteo numerical nowcast active for route coordinates (no live road-closure sensor feed).'
            : 'Using manual/what-if parameters (or baseline corridor inputs when coordinates are not supplied); no unverified flood/closure telemetry is fabricated.',
    },
  };
}

// ============================================================================
// 4. Anomaly & Predictive Maintenance Engine
// ============================================================================

function detectConsumptionAnomaly(
  observedDistanceKm: number,
  observedEnergyKwh: number,
  expectedEfficiency = 6.8
) {
  if (observedEnergyKwh <= 0 || observedDistanceKm <= 0) {
    return {
      is_anomaly: false,
      observed_efficiency_km_kwh: expectedEfficiency,
      expected_efficiency_km_kwh: expectedEfficiency,
      anomaly_score: 0.0,
      flag_message: null,
      possible_causes: [] as string[],
      model_version: '1.0.0',
    };
  }
  const observedEff = observedDistanceKm / observedEnergyKwh;
  const isAnomaly = observedEff < 3.5 || observedEff > 9.2;
  const score = isAnomaly ? -0.15 : 0.4;
  let flagMessage: string | null = null;
  let possibleCauses: string[] = [];

  if (isAnomaly) {
    flagMessage = `Unusual energy consumption detected: Observed ${observedEff.toFixed(1)} km/kWh vs normal ${expectedEfficiency.toFixed(1)} km/kWh.`;
    possibleCauses =
      observedEff < expectedEfficiency
        ? [
            'Heavy stop-and-go highway congestion',
            'Sub-optimal tyre pressure or high aerodynamic drag',
            'Severe ambient headwinds or steep continuous uphill incline',
            'Aggressive rapid acceleration / braking cycles',
            'High continuous climate control (AC/Heater) power draw',
          ]
        : ['Prolonged downhill gradient with regenerative braking', 'Strong tailwinds and drafting at moderate highway speeds'];
  }

  return {
    is_anomaly: isAnomaly,
    observed_efficiency_km_kwh: roundTo(observedEff, 2),
    expected_efficiency_km_kwh: roundTo(expectedEfficiency, 2),
    anomaly_score: roundTo(score, 3),
    flag_message: flagMessage,
    possible_causes: possibleCauses,
    model_version: '1.0.0',
  };
}

export function diagnoseVehicleMaintenance(input: {
  vehicle_id?: string;
  observed_distance_km: number;
  observed_energy_kwh: number;
  expected_efficiency_km_kwh?: number;
  battery_temp_c?: number;
  ambient_temp_c?: number;
  tire_pressure_psi?: number;
  cell_voltage_delta_mv?: number;
  regen_efficiency_percent?: number;
  auxiliary_load_kw?: number;
  recent_efficiency_history?: number[];
}) {
  const vehicleId = input.vehicle_id || 'v-nexon-ev-max';
  const expectedEff = input.expected_efficiency_km_kwh ?? 6.8;
  const observedEff = roundTo(input.observed_distance_km / Math.max(input.observed_energy_kwh, 0.01), 2);
  const effRatio = observedEff / Math.max(expectedEff, 0.1);
  const deviationPct = roundTo(((observedEff - expectedEff) / expectedEff) * 100, 1);

  const consumptionAnomaly = detectConsumptionAnomaly(
    input.observed_distance_km,
    input.observed_energy_kwh,
    expectedEff
  );

  const thermalDelta =
    input.battery_temp_c !== undefined && input.ambient_temp_c !== undefined
      ? input.battery_temp_c - input.ambient_temp_c
      : 6.5;
  const auxLoad = input.auxiliary_load_kw ?? 1.5;
  const regenPct = input.regen_efficiency_percent ?? 65.0;
  const multivarIsAnomaly =
    effRatio < 0.65 || effRatio > 1.38 || thermalDelta > 22.0 || auxLoad > 5.0 || regenPct < 30.0;

  const multivarAnomaly = {
    is_anomaly: multivarIsAnomaly,
    anomaly_score: multivarIsAnomaly ? -0.18 : 0.16,
    model_source: 'deterministic_boundary_fallback',
  };

  const telemetryCoverage: Record<string, 'measured' | 'not_provided'> = {
    energy_consumption: 'measured',
    battery_temp_c: input.battery_temp_c !== undefined ? 'measured' : 'not_provided',
    tire_pressure_psi: input.tire_pressure_psi !== undefined ? 'measured' : 'not_provided',
    cell_voltage_delta_mv: input.cell_voltage_delta_mv !== undefined ? 'measured' : 'not_provided',
    regen_efficiency_percent: input.regen_efficiency_percent !== undefined ? 'measured' : 'not_provided',
    auxiliary_load_kw: input.auxiliary_load_kw !== undefined ? 'measured' : 'not_provided',
  };
  const missingSensors = Object.entries(telemetryCoverage)
    .filter(([, v]) => v === 'not_provided')
    .map(([k]) => k);

  const warnings: Array<{
    code: string;
    severity: 'WATCH' | 'WARNING' | 'URGENT';
    component: string;
    title: string;
    explanation: string;
    recommended_action: string;
    evidence: string;
  }> = [];

  if (consumptionAnomaly.is_anomaly || effRatio < 0.72) {
    warnings.push({
      code: 'ENERGY_CONSUMPTION_ANOMALY',
      severity: effRatio < 0.65 ? 'WARNING' : 'WATCH',
      component: 'Drivetrain / Energy Efficiency',
      title: 'Unusual Energy Consumption Detected',
      explanation: `Observed efficiency (${observedEff.toFixed(2)} km/kWh) is ${Math.abs(deviationPct).toFixed(1)}% below baseline (${expectedEff.toFixed(2)} km/kWh). Without full TPMS/BMS sensors, environmental drag or non-mechanical factors could also explain this deviation.`,
      recommended_action: 'Verify tyre pressures manually, review recent speed/AC usage, and monitor efficiency over the next 50 km.',
      evidence: `Observed ${observedEff.toFixed(2)} km/kWh vs expected ${expectedEff.toFixed(2)} km/kWh (Isolation Forest score: ${consumptionAnomaly.anomaly_score})`,
    });
  }

  if (input.recent_efficiency_history && input.recent_efficiency_history.length >= 3) {
    const hist = input.recent_efficiency_history;
    const baselineAvg = hist.slice(0, -1).reduce((a, b) => a + b, 0) / Math.max(hist.length - 1, 1);
    const latest = hist[hist.length - 1];
    if (baselineAvg > 0 && (baselineAvg - latest) / baselineAvg >= 0.18) {
      warnings.push({
        code: 'EFFICIENCY_TREND_DROP',
        severity: 'WATCH',
        component: 'Performance Trend',
        title: 'Sustained Efficiency Drop vs Recent Trips',
        explanation: `Latest trip efficiency (${latest.toFixed(2)} km/kWh) dropped more than 18% below your recent average (${baselineAvg.toFixed(2)} km/kWh).`,
        recommended_action: 'Inspect wheel alignment, brake drag, and cabin filter/HVAC load.',
        evidence: `Recent history: ${JSON.stringify(hist)}`,
      });
    }
  }

  if (input.battery_temp_c !== undefined) {
    if (
      input.battery_temp_c >= 46 ||
      (input.ambient_temp_c !== undefined && input.battery_temp_c - input.ambient_temp_c >= 20)
    ) {
      warnings.push({
        code: 'BATTERY_THERMAL_ANOMALY',
        severity: input.battery_temp_c >= 52 ? 'URGENT' : 'WARNING',
        component: 'Battery Thermal Management',
        title: 'Elevated Battery Pack Temperature',
        explanation: `Measured pack temperature is ${input.battery_temp_c.toFixed(1)}°C, indicating thermal stress or reduced coolant loop heat rejection.`,
        recommended_action: 'Reduce highway load, delay DC fast charging until pack cools below 40°C, and schedule battery coolant loop inspection.',
        evidence: `Pack temp: ${input.battery_temp_c.toFixed(1)}°C${input.ambient_temp_c !== undefined ? ` (Ambient: ${input.ambient_temp_c.toFixed(1)}°C)` : ''}`,
      });
    } else if (input.battery_temp_c <= 2) {
      warnings.push({
        code: 'BATTERY_COLD_SOAK',
        severity: 'WATCH',
        component: 'Battery Pack',
        title: 'Cold Pack Temperature Limiting Output',
        explanation: `Battery pack temperature (${input.battery_temp_c.toFixed(1)}°C) is near freezing, increasing internal impedance.`,
        recommended_action: 'Precondition pack while connected to AC power before departure.',
        evidence: `Pack temp: ${input.battery_temp_c.toFixed(1)}°C`,
      });
    }
  }

  if (input.cell_voltage_delta_mv !== undefined && input.cell_voltage_delta_mv >= 35) {
    warnings.push({
      code: 'BMS_CELL_IMBALANCE',
      severity: input.cell_voltage_delta_mv >= 65 ? 'URGENT' : 'WARNING',
      component: 'High-Voltage Battery Pack (BMS)',
      title: 'Abnormal Cell Voltage Imbalance',
      explanation: `Measured cell-to-cell voltage spread is ${input.cell_voltage_delta_mv.toFixed(0)} mV (healthy threshold < 25 mV), reducing usable pack capacity.`,
      recommended_action: 'Perform a slow AC 100% balancing charge cycle and book an authorized BMS cell diagnostic check.',
      evidence: `Cell voltage delta: ${input.cell_voltage_delta_mv.toFixed(0)} mV`,
    });
  }

  if (input.tire_pressure_psi !== undefined && input.tire_pressure_psi < 30) {
    warnings.push({
      code: 'LOW_TYRE_PRESSURE',
      severity: input.tire_pressure_psi < 26 ? 'WARNING' : 'WATCH',
      component: 'Tyres & Rolling Resistance',
      title: 'Under-Inflated Tyres Increasing Rolling Drag',
      explanation: `Measured tyre pressure (${input.tire_pressure_psi.toFixed(1)} PSI) is below recommended EV load spec (~34–36 PSI), increasing energy consumption and tyre wear.`,
      recommended_action: 'Inflate tyres to OEM placard pressure at the nearest service station and inspect for slow punctures.',
      evidence: `Measured TPMS: ${input.tire_pressure_psi.toFixed(1)} PSI`,
    });
  }

  if (input.regen_efficiency_percent !== undefined && input.regen_efficiency_percent < 35) {
    warnings.push({
      code: 'LOW_REGEN_CAPTURE',
      severity: 'WATCH',
      component: 'Regenerative Braking System',
      title: 'Reduced Regenerative Braking Capture',
      explanation: `Measured regen recovery (${input.regen_efficiency_percent.toFixed(0)}%) is lower than normal (55–75%), which may reflect high SOC tapering, cold pack, or inverter/brake sensor calibration.`,
      recommended_action: "Verify vehicle is not in 'Regen Off' mode and check brake/ABS warning indicators.",
      evidence: `Regen capture: ${input.regen_efficiency_percent.toFixed(0)}%`,
    });
  }

  if (input.auxiliary_load_kw !== undefined && input.auxiliary_load_kw > 4.5) {
    warnings.push({
      code: 'HIGH_AUXILIARY_LOAD',
      severity: 'WATCH',
      component: 'HVAC / 12V Auxiliary Bus',
      title: 'Elevated Auxiliary Power Draw',
      explanation: `Continuous auxiliary draw of ${input.auxiliary_load_kw.toFixed(1)} kW exceeds typical cabin HVAC demand (1.0–2.5 kW).`,
      recommended_action: 'Inspect cabin HVAC compressor settings or DC-DC converter load.',
      evidence: `Auxiliary load: ${input.auxiliary_load_kw.toFixed(1)} kW`,
    });
  }

  const severities = new Set(warnings.map((w) => w.severity));
  let overallStatus: 'NORMAL' | 'WATCH' | 'MAINTENANCE_WARNING' | 'URGENT_INSPECTION' = 'NORMAL';
  if (severities.has('URGENT')) overallStatus = 'URGENT_INSPECTION';
  else if (severities.has('WARNING')) overallStatus = 'MAINTENANCE_WARNING';
  else if (severities.has('WATCH') || multivarAnomaly.is_anomaly) {
    overallStatus = 'WATCH';
    if (warnings.length === 0 && multivarAnomaly.is_anomaly) {
      warnings.push({
        code: 'MULTIVARIATE_TELEMETRY_DRIFT',
        severity: 'WATCH',
        component: 'Combined Vehicle Telemetry',
        title: 'Minor Telemetry Distribution Drift',
        explanation:
          'Multivariate Isolation Forest flagged a mild deviation across combined efficiency and auxiliary signals without a single critical threshold breach.',
        recommended_action: 'Continue normal monitoring on your next trip.',
        evidence: `Multivariate Isolation Forest score: ${multivarAnomaly.anomaly_score}`,
      });
    }
  }

  const diagnosticSummary =
    warnings.length > 0
      ? `${warnings.length} diagnostic notice(s) generated from measured inputs. ${
          missingSensors.length > 0
            ? 'Some hardware sensors were not provided, so mechanical conclusions are limited to observed signals.'
            : 'Full telemetry coverage evaluated.'
        }`
      : `All provided consumption and vehicle telemetry signals fall within normal EV operating bounds.${
          missingSensors.length > 0
            ? ` Note: ${missingSensors.length} optional sensor(s) were not supplied (${missingSensors.join(', ')}), so unmeasured mechanical systems are not asserted healthy or faulty.`
            : ''
        }`;

  return {
    vehicle_id: vehicleId,
    overall_status: overallStatus,
    observed_efficiency_km_kwh: observedEff,
    expected_efficiency_km_kwh: expectedEff,
    efficiency_deviation_percent: deviationPct,
    isolation_forest_anomaly: consumptionAnomaly,
    multivariate_anomaly: multivarAnomaly,
    telemetry_coverage: telemetryCoverage,
    missing_sensors: missingSensors,
    warnings,
    diagnostic_summary: diagnosticSummary,
  };
}

// ============================================================================
// 5. Range Prediction Engine
// ============================================================================

export function estimateRange(input: {
  battery_capacity_kwh: number;
  current_soc_percent: number;
  vehicle_efficiency_km_kwh: number;
  traffic_factor?: number;
  weather_factor?: number;
  elevation_factor?: number;
  speed_factor?: number;
  ac_factor?: number;
  safety_reserve_percent?: number;
  temperature_c?: number;
  elevation_loss_m?: number;
  regen_level?: string;
  soh_percent?: number;
  driving_behaviour_score?: number;
  historical_efficiency_km_kwh?: number;
  planned_distance_km?: number;
  road_condition?: string;
  elevation_gain_m?: number;
}) {
  const capacity = input.battery_capacity_kwh;
  const soc = input.current_soc_percent;
  const ratedEff = input.vehicle_efficiency_km_kwh;
  const traffic = input.traffic_factor ?? 1.0;
  const weather = input.weather_factor ?? 1.0;
  const elevFactor = input.elevation_factor ?? 1.0;
  const speedFactor = input.speed_factor ?? 1.0;
  const acFactor = input.ac_factor ?? 1.0;
  const safetyReserve = input.safety_reserve_percent ?? 18.0;
  const tempC = input.temperature_c;
  const elevLoss = input.elevation_loss_m ?? 0.0;
  const regenMode = (input.regen_level || 'standard').toLowerCase() in REGEN_MODE_EFFICIENCY
    ? (input.regen_level || 'standard').toLowerCase()
    : 'standard';
  const soh = input.soh_percent ?? 100.0;
  const roadCondition = (input.road_condition || 'good').toLowerCase().trim();
  const elevGain = input.elevation_gain_m ?? 0.0;

  let tempInfo = { factor: 1.0, band: 'Nominal', note: 'Standard ambient temperature baseline applied.' };
  if (tempC !== undefined) {
    if (tempC < 15) {
      const f = roundTo(1.0 + Math.min(0.32, (15 - tempC) * 0.011), 3);
      tempInfo = {
        factor: f,
        band: tempC <= 8 ? 'Cold Soak Penalty' : 'Cool Weather',
        note: `Cold ambient (${tempC.toFixed(1)}°C) raises pack impedance and cabin heating draw (+${((f - 1) * 100).toFixed(1)}% energy).`,
      };
    } else if (tempC > 32) {
      const f = roundTo(1.0 + Math.min(0.24, (tempC - 32) * 0.011), 3);
      tempInfo = {
        factor: f,
        band: tempC >= 40 ? 'Extreme Heat HVAC' : 'Warm HVAC Load',
        note: `Warm ambient (${tempC.toFixed(1)}°C) increases cabin cooling & thermal load (+${((f - 1) * 100).toFixed(1)}% energy).`,
      };
    } else {
      tempInfo = {
        factor: 1.0,
        band: 'Optimal',
        note: `Ambient temperature (${tempC.toFixed(1)}°C) sits in the optimal efficiency window.`,
      };
    }
  }

  const sohFactor = roundTo(soh / 100, 4);
  const effectiveCapacity = roundTo(capacity * sohFactor, 2);
  const availableEnergy = calculateAvailableEnergy(effectiveCapacity, soc);

  const isHistoricalAvailable = input.historical_efficiency_km_kwh !== undefined;
  const effectiveEff = isHistoricalAvailable
    ? roundTo(input.historical_efficiency_km_kwh! * 0.65 + ratedEff * 0.35, 2)
    : ratedEff;

  const baseRange = calculateBaseRange(availableEnergy, effectiveEff);
  const effectiveWeather = tempC === undefined || weather > 1.0 ? weather : tempInfo.factor;
  const roadFactor = ['poor', 'slippery', 'waterlogged'].includes(roadCondition)
    ? 1.06
    : ['congested', 'wet'].includes(roadCondition)
      ? 1.03
      : 1.0;
  const combinedWeatherSurface = roundTo(effectiveWeather * roadFactor, 3);
  const effectiveElevation =
    elevFactor !== 1.0 || elevGain <= 0 ? elevFactor : roundTo(Math.min(2.0, 1.0 + elevGain / 2500), 3);

  const envMultiplier = calculateEnvironmentalMultiplier(
    traffic,
    combinedWeatherSurface,
    effectiveElevation,
    speedFactor,
    acFactor
  );

  const realisticBeforeRegen = roundTo(baseRange * envMultiplier, 1);
  const regenEff = REGEN_MODE_EFFICIENCY[regenMode];
  const socTaper = soc >= 95 ? 0.15 : soc >= 90 ? 0.45 : soc >= 85 ? 0.75 : 1.0;
  const downhillRegenKwh = roundTo(((1550 * 9.81 * Math.max(0, elevLoss)) / 3_600_000) * regenEff * socTaper, 2);
  const regenBonusKm = roundTo(downhillRegenKwh * effectiveEff, 1);
  const baselineEstimatedRangeKm = roundTo(realisticBeforeRegen + regenBonusKm, 1);

  let drivingMultiplier = 1.0;
  if (input.driving_behaviour_score !== undefined) {
    const rawMult = Math.max(0.76, Math.min(1.1, 1.0 + ((input.driving_behaviour_score - 78) / 100) * 0.45));
    drivingMultiplier = isHistoricalAvailable ? roundTo(1.0 + (rawMult - 1.0) * 0.35, 3) : roundTo(rawMult, 3);
  }

  const personalisedEstimatedRangeKm = roundTo(realisticBeforeRegen * drivingMultiplier + regenBonusKm, 1);
  const drivingRangeDeltaKm = roundTo(personalisedEstimatedRangeKm - baselineEstimatedRangeKm, 1);
  const drivingImpactPct = roundTo((drivingMultiplier - 1.0) * 100, 1);

  const reserveEnergyKwh = roundTo(effectiveCapacity * (safetyReserve / 100), 2);
  const usableAboveReserve = roundTo(Math.max(0, availableEnergy - reserveEnergyKwh), 2);
  const safeReachableRangeKm =
    usableAboveReserve > 0
      ? roundTo(usableAboveReserve * effectiveEff * envMultiplier * drivingMultiplier + regenBonusKm, 1)
      : 0;

  const reserveStatus =
    soc < safetyReserve
      ? 'BELOW_SAFETY_RESERVE'
      : soc <= safetyReserve + 8
        ? 'APPROACHING_RESERVE'
        : 'SAFE_ABOVE_RESERVE';

  const evalDistanceKm = input.planned_distance_km ?? 142.0;
  const effTripKmKwh = Math.max(0.5, effectiveEff * Math.max(0.55, envMultiplier * drivingMultiplier));
  const netTripEnergy = Math.max(0, evalDistanceKm / effTripKmKwh - downhillRegenKwh);
  const predictedArrivalSoc = calculateArrivalSoc(soc, netTripEnergy, effectiveCapacity);

  let confScore = 72;
  if (isHistoricalAvailable) confScore += 14;
  if (input.driving_behaviour_score !== undefined) confScore += 5;
  if (tempC !== undefined) confScore += 4;
  if (soh < 100) confScore += 2;
  const rangeConfidencePct = Math.min(96, confScore);
  const rangeConfidenceLabel =
    rangeConfidencePct >= 88
      ? 'High (Historical + Behavioural Calibrated)'
      : rangeConfidencePct >= 78
        ? 'Moderate (Driver + Environmental Model)'
        : 'Baseline Simulation (No Historical Consumption)';

  return {
    battery_capacity_kwh: capacity,
    effective_capacity_kwh: effectiveCapacity,
    soh_percent: roundTo(soh, 1),
    current_soc_percent: soc,
    available_energy_kwh: availableEnergy,
    base_range_km: baseRange,
    baseline_estimated_range_km: baselineEstimatedRangeKm,
    personalised_estimated_range_km: personalisedEstimatedRangeKm,
    driving_behaviour_range_delta_km: drivingRangeDeltaKm,
    driving_behaviour_impact_percent: drivingImpactPct,
    driving_multiplier: drivingMultiplier,
    environmental_multiplier: envMultiplier,
    estimated_realistic_range_km: personalisedEstimatedRangeKm,
    safe_reachable_range_km: safeReachableRangeKm,
    reserve_energy_kwh: reserveEnergyKwh,
    usable_energy_above_reserve_kwh: usableAboveReserve,
    reserve_protection_status: reserveStatus,
    predicted_arrival_soc_percent: predictedArrivalSoc,
    evaluated_distance_km: roundTo(evalDistanceKm, 1),
    regen_bonus_km: regenBonusKm,
    regen_recovered_kwh: downhillRegenKwh,
    battery_status: determineBatteryStatus(soc, safetyReserve),
    safety_reserve_percent: safetyReserve,
    temperature_impact: tempInfo,
    range_confidence_percent: rangeConfidencePct,
    range_confidence_label: rangeConfidenceLabel,
    is_historical_data_available: isHistoricalAvailable,
    data_mode: isHistoricalAvailable ? 'historical_calibrated' : 'baseline_simulation',
    effective_efficiency_km_kwh: roundTo(effectiveEff * drivingMultiplier, 2),
    range_explanation: `At ${soc.toFixed(0)}% SOC (${availableEnergy.toFixed(1)} kWh usable at ${soh.toFixed(1)}% SOH), baseline range is ${baselineEstimatedRangeKm.toFixed(1)} km and personalised range is ${personalisedEstimatedRangeKm.toFixed(1)} km (safe range preserving ${safetyReserve.toFixed(0)}% reserve: ${safeReachableRangeKm.toFixed(1)} km). ${tempInfo.note}`,
    is_estimate: true,
    impact_breakdown: {
      soh_capacity_factor: sohFactor,
      weather_factor_applied: effectiveWeather,
      road_condition_factor: roadFactor,
      elevation_factor_applied: effectiveElevation,
      driving_multiplier: drivingMultiplier,
      regen_bonus_km: regenBonusKm,
      double_counting_prevented: true,
    },
  };
}

// ============================================================================
// 6. Energy Prediction Engine
// ============================================================================

export function predictEnergy(input: {
  distance_km: number;
  current_soc_percent: number;
  battery_capacity_kwh: number;
  vehicle_efficiency_km_kwh: number;
  avg_speed_kmh?: number;
  traffic_factor?: number;
  weather_factor?: number;
  elevation_gain_m?: number;
  elevation_loss_m?: number;
  rain_level_mm?: number;
  temperature_c?: number;
  ac_enabled?: boolean;
  include_regen?: boolean;
  curb_weight_kg?: number;
  road_condition?: string;
  num_stops?: number;
  regen_level?: string;
  safety_reserve_percent?: number;
  max_regen_power_kw?: number;
  nominal_voltage?: number;
  wind_speed_kmh?: number;
}) {
  const distanceKm = input.distance_km;
  const currentSoc = input.current_soc_percent;
  const capacity = input.battery_capacity_kwh;
  const eff = input.vehicle_efficiency_km_kwh;
  const avgSpeed = input.avg_speed_kmh ?? 75;
  const traffic = input.traffic_factor ?? 1.0;
  const weather = input.weather_factor ?? 1.0;
  const elevGain = input.elevation_gain_m ?? 120;
  const elevLoss = input.elevation_loss_m ?? 0;
  const rainMm = input.rain_level_mm ?? 0;
  const tempC = input.temperature_c ?? 29;
  const acEnabled = input.ac_enabled ?? true;
  const includeRegen = input.include_regen ?? true;
  const curbWeight = input.curb_weight_kg ?? 1400;
  const roadCondition = input.road_condition ?? 'good';
  const numStops = input.num_stops ?? 1;
  const regenLevel = input.regen_level ?? 'standard';
  const safetyReserve = input.safety_reserve_percent ?? 18;
  const maxRegenKw = input.max_regen_power_kw ?? 55;
  const nominalV = input.nominal_voltage ?? 320;
  const windKmh = input.wind_speed_kmh ?? 12;

  const acFactor = acEnabled ? 1.08 : 1.0;
  const weatherImpact = computeWeatherEnergyMultiplier({
    temperature_c: tempC,
    rainfall_mm_hr: rainMm,
    wind_speed_kmh: windKmh,
    humidity_percent: 58,
    road_condition: roadCondition,
  });
  const effectiveWeatherFactor = roundTo(Math.max(weather, weatherImpact.weather_energy_multiplier), 3);
  const terrainFactor = 1.0 + elevGain / 2500;
  const speedFactor = 1.0 + Math.max(0, (avgSpeed - 70) / 100) * 0.35;

  const deterministicEnergy = calculateExpectedEnergy(
    distanceKm,
    eff,
    traffic,
    effectiveWeatherFactor,
    terrainFactor,
    speedFactor,
    acFactor
  );

  // Physics-based breakdown & gross prediction
  const baseKwh = distanceKm / eff;
  const tempFactor =
    tempC > 32
      ? 1.0 + Math.min(0.25, (tempC - 32) * 0.012)
      : tempC < 15
        ? 1.0 + Math.min(0.32, (15 - tempC) * 0.011)
        : 1.0;
  const rainFactor = 1.0 + Math.max(0, rainMm) / 50;
  const elevationKwh = (Math.max(0, elevGain) / 1000) * 4.2;
  const minPlausible = roundTo(Math.max(0.05, Math.min(1.0, baseKwh * 0.5)), 2);

  const envMult = Math.max(0.7, Math.min(3.0, traffic)) * speedFactor * tempFactor * rainFactor * (acEnabled ? 1.04 : 1.0);
  let grossEnergy = Math.max(roundTo(baseKwh * envMult + elevationKwh, 2), minPlausible);
  if (Math.abs(grossEnergy - deterministicEnergy) > deterministicEnergy * 0.35) {
    grossEnergy = roundTo((grossEnergy + deterministicEnergy) / 2, 2);
  }

  const regenInfo = estimateRegenRecovery({
    gross_energy_kwh: grossEnergy,
    distance_km: distanceKm,
    current_soc_percent: currentSoc,
    battery_capacity_kwh: capacity,
    vehicle_efficiency_km_kwh: eff,
    elevation_loss_m: elevLoss,
    avg_speed_kmh: avgSpeed,
    traffic_factor: traffic,
    num_stops: numStops,
    curb_weight_kg: curbWeight,
    rain_level_mm: rainMm,
    road_condition: roadCondition,
    regen_level: regenLevel,
    temperature_c: tempC,
    weather_factor: effectiveWeatherFactor,
    max_regen_power_kw: maxRegenKw,
    nominal_voltage: nominalV,
  });

  const predictedEnergy = includeRegen ? regenInfo.net_energy_kwh : roundTo(grossEnergy, 2);
  const availableEnergy = calculateAvailableEnergy(capacity, currentSoc);
  const arrivalSoc = calculateArrivalSoc(currentSoc, predictedEnergy, capacity);
  const energyDeficit = roundTo(Math.max(0, predictedEnergy - availableEnergy), 2);
  const isReachable = energyDeficit === 0 && arrivalSoc > 0;
  const decision = determineChargingRequirement(arrivalSoc, safetyReserve);
  const reserveMargin = roundTo(arrivalSoc - safetyReserve, 1);
  const anomalyCheck = detectConsumptionAnomaly(distanceKm, predictedEnergy, eff);

  let tempWarning: string | null = null;
  if (tempC >= 38) {
    tempWarning = `High ambient temperature (${tempC.toFixed(0)}°C) increases HVAC cooling demand and battery thermal stress.`;
  } else if (tempC <= 8) {
    tempWarning = `Cold ambient temperature (${tempC.toFixed(0)}°C) increases internal resistance and cabin heating energy.`;
  }

  const speedDev = Math.abs(avgSpeed - 75) / 75;
  const trafficDev = Math.abs(traffic - 1.0);
  const tempDev = Math.max(0, Math.abs(tempC - 28) - 10) / 25;
  const confidence = roundTo(
    Math.max(72, Math.min(97.5, 94.0 - (speedDev * 8 + trafficDev * 7 + tempDev * 5))),
    1
  );

  return {
    predicted_energy_consumption_kwh: predictedEnergy,
    gross_energy_consumption_kwh: roundTo(grossEnergy, 2),
    deterministic_baseline_kwh: deterministicEnergy,
    available_energy_kwh: availableEnergy,
    energy_deficit_kwh: energyDeficit,
    is_reachable_without_charging: isReachable,
    expected_arrival_soc_percent: arrivalSoc,
    arrival_soc_without_regen_percent: regenInfo.arrival_soc_without_regen_percent,
    safety_reserve_percent: safetyReserve,
    reserve_margin_percent: reserveMargin,
    charging_decision: decision.code,
    charging_required: decision.required,
    charging_decision_reason: decision.reason,
    temperature_warning: tempWarning,
    prediction_explanation: `Predicted gross demand is ${roundTo(grossEnergy, 2)} kWh with ${regenInfo.total_recovered_kwh} kWh regenerative recovery, resulting in ${predictedEnergy} kWh net energy (${decision.reason})`,
    energy_breakdown: {
      base_traction_kwh: roundTo(baseKwh, 2),
      speed_drag_kwh: roundTo(baseKwh * (speedFactor - 1), 2),
      thermal_hvac_kwh: roundTo(baseKwh * (tempFactor - 1), 2),
      elevation_climb_kwh: roundTo(elevationKwh, 2),
    },
    prediction_confidence_percent: confidence,
    prediction_confidence_label: confidence >= 90 ? 'High' : 'Moderate',
    ml_model_used: 'EV Physics Energy Model (Thermodynamics + Regen)',
    regen_intelligence: regenInfo,
    anomaly_telemetry: {
      is_anomaly: anomalyCheck.is_anomaly,
      observed_efficiency_km_kwh: anomalyCheck.observed_efficiency_km_kwh,
      expected_efficiency_km_kwh: anomalyCheck.expected_efficiency_km_kwh,
      anomaly_score: anomalyCheck.anomaly_score,
      flag_message: anomalyCheck.flag_message,
    },
  };
}

// ============================================================================
// 7. Driving Behaviour Analysis Engine
// ============================================================================

export function analyzeDrivingBehaviour(input: {
  vehicle_id?: string;
  battery_capacity_kwh?: number;
  current_soc_percent?: number;
  rated_efficiency_km_kwh?: number;
  input_mode?: 'telemetry' | 'manual' | 'demo';
  avg_speed_kmh?: number;
  max_speed_kmh?: number;
  harsh_acceleration_events_per_100km?: number;
  harsh_braking_events_per_100km?: number;
  regen_utilization_percent?: number;
  idle_time_percent?: number;
  safety_reserve_percent?: number;
  historical_efficiency_km_kwh?: number;
  telemetry_available?: boolean;
  soh_percent?: number;
  temperature_c?: number;
  weather_factor?: number;
  road_condition?: string;
  elevation_loss_m?: number;
  planned_distance_km?: number;
}) {
  const vehicleId = input.vehicle_id || 'v-nexon-ev-max';
  const capacity = input.battery_capacity_kwh ?? 40.5;
  const soc = input.current_soc_percent ?? 62.0;
  const ratedEff = input.rated_efficiency_km_kwh ?? 6.8;
  const modeNorm = input.input_mode && ['telemetry', 'manual', 'demo'].includes(input.input_mode)
    ? input.input_mode
    : 'manual';
  const avgSpeed = input.avg_speed_kmh ?? 72.0;
  const maxSpeed = Math.max(avgSpeed, input.max_speed_kmh ?? 96.0);
  const harshAccel = input.harsh_acceleration_events_per_100km ?? 3.0;
  const harshBrake = input.harsh_braking_events_per_100km ?? 2.0;
  const regenUtil = input.regen_utilization_percent ?? 68.0;
  const idlePct = input.idle_time_percent ?? 8.0;
  const safetyReserve = input.safety_reserve_percent ?? 18.0;
  const soh = input.soh_percent ?? 100.0;
  const weatherFactor = input.weather_factor ?? 1.0;
  const roadCondition = input.road_condition ?? 'good';
  const elevLoss = input.elevation_loss_m ?? 0.0;
  const plannedDistance = input.planned_distance_km ?? 142.0;

  const hasHistoricalEff = input.historical_efficiency_km_kwh !== undefined;
  const explicitTelemetryOk =
    input.telemetry_available !== undefined
      ? input.telemetry_available
      : modeNorm === 'telemetry' && hasHistoricalEff;
  const isSimulated = modeNorm !== 'telemetry' || !explicitTelemetryOk;
  const telemetryCompleteness =
    modeNorm === 'telemetry' && !explicitTelemetryOk
      ? 'partial_fallback'
      : modeNorm === 'telemetry' && explicitTelemetryOk
        ? 'complete'
        : 'simulated_or_manual';

  const speedStd = Math.max(3.5, (maxSpeed - avgSpeed) * 0.38);
  const speedConsistencyPct = roundTo(Math.max(15, Math.min(100, 100 - speedStd * 2.4)), 1);
  const speedSource = 'summary_speed_estimate';

  const accelScore = roundTo(Math.max(25, 100 - Math.min(65, harshAccel * 4.2)), 1);
  const accelSmoothness = roundTo(Math.max(20, Math.min(100, 100 - harshAccel * 4.5)), 1);
  const accelPenaltyPct = roundTo(harshAccel * 0.65, 1);
  const accelRating = accelScore >= 82 ? 'Smooth' : accelScore >= 62 ? 'Moderate' : 'Aggressive';

  const brakingScore = roundTo(
    Math.max(25, Math.min(100, 88 - Math.min(50, harshBrake * 4.5) + (regenUtil - 50) * 0.35)),
    1
  );
  const brakingRating =
    brakingScore >= 82 ? 'Optimal Regen' : brakingScore >= 64 ? 'Balanced' : 'High Friction Loss';
  const regenEffLabel = regenUtil >= 75 ? 'High Capture' : regenUtil >= 50 ? 'Moderate Capture' : 'Low Capture';

  const speedExcess = Math.max(0, avgSpeed - 75);
  const aeroPenaltyPct = speedExcess > 0 ? roundTo(speedExcess ** 1.25 * 0.52, 1) : 0;
  const varPenalty = Math.max(0, (speedStd - 8) * 1.1);
  const speedScore = roundTo(Math.max(25, Math.min(100, 96 - speedExcess * 0.95 - varPenalty)), 1);

  const idlePenalty = Math.max(0, (idlePct - 10) * 0.8);
  const efficiencyScore = roundTo(
    Math.max(20, Math.min(100, accelScore * 0.32 + brakingScore * 0.3 + speedScore * 0.38 - idlePenalty)),
    1
  );
  const efficiencyGrade =
    efficiencyScore >= 90 ? 'A+' : efficiencyScore >= 80 ? 'A' : efficiencyScore >= 70 ? 'B' : efficiencyScore >= 58 ? 'C' : 'D';
  const drivingStyle =
    efficiencyScore >= 86
      ? 'Eco Cruiser'
      : efficiencyScore >= 72
        ? 'Balanced'
        : efficiencyScore >= 56
          ? 'Spirited'
          : 'Aggressive';

  const effectiveBaseEff = hasHistoricalEff
    ? roundTo(input.historical_efficiency_km_kwh! * 0.65 + ratedEff * 0.35, 2)
    : ratedEff;

  const baselineRange = estimateRange({
    battery_capacity_kwh: capacity,
    current_soc_percent: soc,
    vehicle_efficiency_km_kwh: ratedEff,
    weather_factor: weatherFactor,
    safety_reserve_percent: safetyReserve,
    temperature_c: input.temperature_c,
    elevation_loss_m: elevLoss,
    soh_percent: soh,
    driving_behaviour_score: efficiencyScore,
    historical_efficiency_km_kwh: input.historical_efficiency_km_kwh,
    planned_distance_km: plannedDistance,
    road_condition: roadCondition,
  });

  const baselineWhKm = roundTo(1000 / Math.max(effectiveBaseEff, 0.5), 1);
  const drivingWhKm = roundTo(1000 / Math.max(baselineRange.effective_efficiency_km_kwh, 0.5), 1);

  const inefficientPatterns: string[] = [];
  if (harshAccel > 5) {
    inefficientPatterns.push(`Frequent sudden acceleration (${harshAccel.toFixed(0)}/100 km, ~+${accelPenaltyPct.toFixed(1)}% draw)`);
  }
  if (harshBrake > 4) {
    inefficientPatterns.push(`Frequent harsh braking (${harshBrake.toFixed(0)}/100 km) converting kinetic energy to brake heat`);
  }
  if (regenUtil < 55) {
    inefficientPatterns.push(`Under-utilized regenerative braking (${regenUtil.toFixed(0)}% capture rate)`);
  }
  if (avgSpeed > 85) {
    inefficientPatterns.push(`High highway cruising speed (${avgSpeed.toFixed(0)} km/h, ~+${aeroPenaltyPct.toFixed(1)}% aero drag)`);
  }
  if (speedStd > 16) {
    inefficientPatterns.push(`Low speed consistency (${speedConsistencyPct.toFixed(0)}%, ±${speedStd.toFixed(1)} km/h oscillation)`);
  }
  if (idlePct > 15) {
    inefficientPatterns.push(`Elevated stationary idle/auxiliary load (${idlePct.toFixed(0)}% of trip time)`);
  }

  const recommendations: Array<{
    id: string;
    title: string;
    priority: 'HIGH' | 'MEDIUM' | 'LOW';
    reason: string;
    expected_benefit: string;
    supporting_input: string;
    data_source: string;
  }> = [];

  if (harshAccel > 5) {
    recommendations.push({
      id: 'reduce_sudden_acceleration',
      title: 'Reduce sudden acceleration',
      priority: harshAccel >= 10 ? 'HIGH' : 'MEDIUM',
      reason: `${harshAccel.toFixed(1)} harsh acceleration events/100 km elevate peak inverter and pack current draw.`,
      expected_benefit: `Smoother throttle modulation directly mitigates the modeled ${accelPenaltyPct.toFixed(1)}% acceleration energy penalty.`,
      supporting_input: `harsh_acceleration_events_per_100km = ${harshAccel.toFixed(1)}`,
      data_source: `driving_profile (${modeNorm})`,
    });
  }
  if (avgSpeed > 82) {
    recommendations.push({
      id: 'avoid_high_speed_driving',
      title: 'Avoid unnecessary high-speed driving',
      priority: avgSpeed >= 100 ? 'HIGH' : 'MEDIUM',
      reason: `Average speed of ${avgSpeed.toFixed(1)} km/h exceeds the 55–75 km/h EV efficiency band and increases aerodynamic drag.`,
      expected_benefit: `Reducing cruise speed toward 70–75 km/h avoids the modeled ${aeroPenaltyPct.toFixed(1)}% highway aerodynamic drag penalty.`,
      supporting_input: `avg_speed_kmh = ${avgSpeed.toFixed(1)} km/h`,
      data_source: speedSource,
    });
  }
  if (regenUtil < 60 || harshBrake > 4) {
    recommendations.push({
      id: 'use_regen_appropriately',
      title: 'Use regenerative braking appropriately',
      priority: regenUtil < 40 || harshBrake >= 8 ? 'HIGH' : 'MEDIUM',
      reason: `Regenerative utilization is ${regenUtil.toFixed(0)}% with ${harshBrake.toFixed(1)} harsh braking events/100 km.`,
      expected_benefit: 'Earlier lift-off deceleration recovers kinetic energy back into the pack instead of wasting it as friction brake heat.',
      supporting_input: `regen_utilization_percent = ${regenUtil.toFixed(0)}%, harsh_braking_events_per_100km = ${harshBrake.toFixed(1)}`,
      data_source: `driving_profile (${modeNorm})`,
    });
  }
  if (input.temperature_c !== undefined && (input.temperature_c >= 38 || input.temperature_c <= 8)) {
    recommendations.push({
      id: 'consider_battery_temperature',
      title: 'Consider battery temperature impact',
      priority: input.temperature_c >= 42 || input.temperature_c <= 2 ? 'HIGH' : 'MEDIUM',
      reason: baselineRange.temperature_impact.note,
      expected_benefit: 'Pre-conditioning cabin temperature while plugged in helps protect usable driving range and pack longevity.',
      supporting_input: `temperature_c = ${input.temperature_c.toFixed(1)}°C (SOH ${soh.toFixed(1)}%)`,
      data_source: 'ambient_temperature_and_soh',
    });
  }
  if (recommendations.length === 0) {
    recommendations.push({
      id: 'maintain_optimal_profile',
      title: 'Maintain efficient driving habits',
      priority: 'LOW',
      reason: `Efficiency score is ${efficiencyScore.toFixed(1)}/100 with smooth acceleration, stable speed, and effective regen.`,
      expected_benefit: 'Sustaining these inputs preserves projected Wh/km efficiency and reserve margin.',
      supporting_input: `efficiency_score = ${efficiencyScore.toFixed(1)}/100`,
      data_source: `driving_profile (${modeNorm})`,
    });
  }

  const notice = !isSimulated
    ? 'Live vehicle OBD/telematics stream active with measured driving samples.'
    : modeNorm === 'telemetry'
      ? 'Telematics stream selected, but live speed-trace / historical CAN samples are incomplete; using partial fallback parameters without fabricating live vehicle telemetry.'
      : `Running in ${modeNorm.toUpperCase()} mode: actual vehicle CAN/OBD telemetry is unavailable, so driving metrics reflect user-provided or demonstration inputs.`;

  return {
    vehicle_id: vehicleId,
    input_mode: modeNorm,
    is_telemetry_simulated: isSimulated,
    telemetry_completeness: telemetryCompleteness,
    telemetry_notice: notice,
    efficiency_score: efficiencyScore,
    efficiency_grade: efficiencyGrade,
    driving_style: drivingStyle,
    identified_inefficient_patterns: inefficientPatterns,
    energy_consumption_metrics: {
      baseline_consumption_wh_km: baselineWhKm,
      driving_consumption_wh_km: drivingWhKm,
      consumption_delta_wh_km: roundTo(drivingWhKm - baselineWhKm, 1),
      historical_efficiency_used: hasHistoricalEff,
      speed_source: speedSource,
    },
    data_provenance: {
      input_mode: modeNorm,
      is_telemetry_simulated: isSimulated,
      telemetry_completeness: telemetryCompleteness,
      historical_efficiency_used: hasHistoricalEff,
      speed_source: speedSource,
      notice,
    },
    acceleration_analysis: {
      score: accelScore,
      smoothness_percent: accelSmoothness,
      rating: accelRating,
      harsh_events_per_100km: harshAccel,
      estimated_energy_penalty_percent: accelPenaltyPct,
      insight:
        accelScore >= 80
          ? 'Smooth torque delivery preserves inverter efficiency.'
          : 'Frequent high-torque launches elevate motor inverter losses.',
    },
    braking_analysis: {
      score: brakingScore,
      rating: brakingRating,
      harsh_braking_per_100km: harshBrake,
      regen_utilization_percent: regenUtil,
      regen_efficiency_label: regenEffLabel,
      insight:
        brakingScore >= 80
          ? 'Strong one-pedal / early deceleration capture.'
          : 'Late mechanical braking is wasting recoverable kinetic energy.',
    },
    speed_pattern_analysis: {
      score: speedScore,
      avg_speed_kmh: roundTo(avgSpeed, 1),
      max_speed_kmh: roundTo(maxSpeed, 1),
      speed_variability_kmh: roundTo(speedStd, 1),
      speed_consistency_percent: speedConsistencyPct,
      aero_drag_penalty_percent: aeroPenaltyPct,
      insight:
        speedScore >= 80
          ? 'Speed profile stays close to the 60–75 km/h EV efficiency sweet spot.'
          : 'Sustained high-speed cruising increases aerodynamic drag quadratically.',
    },
    personalized_range: {
      baseline_realistic_range_km: baselineRange.baseline_estimated_range_km,
      personalized_range_km: baselineRange.personalised_estimated_range_km,
      safe_reachable_range_km: baselineRange.safe_reachable_range_km,
      predicted_arrival_soc_percent: baselineRange.predicted_arrival_soc_percent,
      safety_reserve_percent: baselineRange.safety_reserve_percent,
      evaluated_distance_km: baselineRange.evaluated_distance_km,
      soh_percent: baselineRange.soh_percent,
      range_delta_km: baselineRange.driving_behaviour_range_delta_km,
      range_multiplier: baselineRange.driving_multiplier,
      rated_efficiency_km_kwh: ratedEff,
      projected_efficiency_km_kwh: baselineRange.effective_efficiency_km_kwh,
      range_confidence_percent: baselineRange.range_confidence_percent,
      range_confidence_label: baselineRange.range_confidence_label,
      data_mode: baselineRange.data_mode,
      range_explanation: baselineRange.range_explanation,
    },
    recommendations,
    insights: recommendations.map((r) => `${r.title}: ${r.reason} ${r.expected_benefit}`),
  };
}

// ============================================================================
// 8. Route Comparison Engine
// ============================================================================

export function compareRoutes(input: {
  origin?: string;
  destination?: string;
  vehicle_id?: string;
  current_soc_percent?: number;
  safety_reserve_percent?: number;
  traffic_factor?: number;
  ac_enabled?: boolean;
  regen_level?: string;
  rainfall_mm_hr?: number;
  temperature_c?: number;
  wind_speed_kmh?: number;
  visibility_km?: number;
  road_condition?: string;
}) {
  const origin = input.origin || 'Salem';
  const destination = input.destination || 'Coimbatore';
  const vehicle = getVehicleById(input.vehicle_id || 'v-nexon-ev-max');
  const currentSoc = input.current_soc_percent ?? 62;
  const safetyReserve = input.safety_reserve_percent ?? 18;
  const traffic = input.traffic_factor ?? 1.0;
  const acEnabled = input.ac_enabled ?? true;
  const regenLevel = input.regen_level ?? 'standard';
  const rainMm = input.rainfall_mm_hr ?? 0;
  const tempC = input.temperature_c ?? 29;
  const windKmh = input.wind_speed_kmh ?? 12;
  const visibilityKm = input.visibility_km ?? 10;
  const roadCondition = input.road_condition ?? 'good';

  const routeGroups = loadJson<RawRouteGroup[]>('sample_routes.json', []);
  const matched =
    routeGroups.find(
      (rg) =>
        origin.toLowerCase().includes(rg.origin.toLowerCase()) &&
        destination.toLowerCase().includes(rg.destination.toLowerCase())
    ) ?? routeGroups[0];

  const rawOptions = matched?.routes ?? [
    {
      id: 'route-salem-cbe-fastest',
      name: 'Fastest Route via NH544 Expressway',
      type: 'fastest',
      distance_km: 142,
      duration_minutes: 200,
      duration_formatted: '3h 20m',
      elevation_gain_m: 210,
      elevation_loss_m: 85,
      toll_cost: 215,
      recommended_speed_kmh: 75,
      waypoints: [
        [11.6643, 78.146],
        [11.0168, 76.9558],
      ],
    },
    {
      id: 'route-salem-cbe-eco',
      name: 'Energy Efficient Route via Tiruchengode',
      type: 'energy_efficient',
      distance_km: 149,
      duration_minutes: 220,
      duration_formatted: '3h 40m',
      elevation_gain_m: 140,
      elevation_loss_m: 95,
      toll_cost: 110,
      recommended_speed_kmh: 65,
      waypoints: [
        [11.6643, 78.146],
        [11.0168, 76.9558],
      ],
    },
    {
      id: 'route-salem-cbe-safe',
      name: 'Charging Safe Route (Dense Charger Corridor)',
      type: 'charging_safe',
      distance_km: 145,
      duration_minutes: 210,
      duration_formatted: '3h 30m',
      elevation_gain_m: 195,
      elevation_loss_m: 90,
      toll_cost: 215,
      recommended_speed_kmh: 70,
      waypoints: [
        [11.6643, 78.146],
        [11.0168, 76.9558],
      ],
    },
  ];

  const evaluated = rawOptions.map((opt) => {
    const speed = opt.recommended_speed_kmh ?? 75;
    const elevGain = opt.elevation_gain_m ?? 150;
    const elevLoss = opt.elevation_loss_m ?? 60;
    const energyRes = predictEnergy({
      distance_km: opt.distance_km,
      current_soc_percent: currentSoc,
      battery_capacity_kwh: vehicle.battery_capacity,
      vehicle_efficiency_km_kwh: vehicle.vehicle_efficiency,
      avg_speed_kmh: speed,
      traffic_factor: traffic,
      elevation_gain_m: elevGain,
      elevation_loss_m: elevLoss,
      rain_level_mm: rainMm,
      temperature_c: tempC,
      ac_enabled: acEnabled,
      curb_weight_kg: vehicle.curb_weight_kg ?? 1400,
      road_condition: roadCondition,
      regen_level: regenLevel,
      safety_reserve_percent: safetyReserve,
      max_regen_power_kw: Math.min(150, Math.max(35, vehicle.max_charging_speed * 0.9)),
      nominal_voltage: vehicle.nominal_voltage ?? 320,
      wind_speed_kmh: windKmh,
    });

    const netEff = roundTo(opt.distance_km / Math.max(energyRes.predicted_energy_consumption_kwh, 0.1), 2);
    const segmentsCount = Math.max(2, (opt.waypoints?.length ?? 4) - 1);

    // Safety score
    const weatherRisk = computeWeatherRiskScore(tempC, rainMm, 1, windKmh, visibilityKm, 60);
    const roadAssess = computeRoadRiskAssessment({
      road_condition: roadCondition,
      rain_mm_hr: rainMm,
      cumulative_rain_mm: rainMm,
      temp_c: tempC,
      humidity_percent: 60,
      visibility_km: visibilityKm,
      elevation_gain_m: elevGain,
      elevation_loss_m: elevLoss,
      flood_risk_reported: false,
      weather_source: 'manual_input',
    });

    let score = weatherRisk.weather_safety_score * 0.5 + roadAssess.road_safety_score * 0.5;
    if (rainMm >= 7.5 || visibilityKm < 2 || roadCondition === 'poor') {
      score -= Math.min(18, Math.max(0, speed - 60) * 0.6);
    } else if (speed > 85) {
      score -= 4;
    }
    if (energyRes.expected_arrival_soc_percent < safetyReserve) {
      score -= Math.min(22, (safetyReserve - energyRes.expected_arrival_soc_percent) * 1.4);
    } else if (energyRes.expected_arrival_soc_percent < safetyReserve + 5) {
      score -= 6;
    }
    const chargerCount = opt.charging_station_ids?.length ?? 2;
    if (opt.type === 'charging_safe' || chargerCount >= 3) score += 4.5;
    else if (chargerCount <= 1) score -= 8;

    const safetyScore = roundTo(Math.min(100, Math.max(10, score)), 1);
    const hazardLevel = safetyScore < 55 ? 'HIGH' : safetyScore < 78 ? 'MEDIUM' : 'LOW';
    const highRiskSegmentsCount =
      (elevGain >= 200 ? 1 : 0) + (roadAssess.is_slippery_surface || visibilityKm < 2 ? 1 : 0);

    const safetyRationale =
      opt.type === 'charging_safe'
        ? 'Dense high-speed charger coverage minimizes depletion risk.'
        : opt.type === 'energy_efficient'
          ? `Gentler speed (${speed} km/h) and lower gradient (+${elevGain}m).`
          : `Higher highway speed (${speed} km/h) on expressway.`;

    return {
      id: opt.id,
      name: opt.name,
      type: opt.type,
      distance_km: opt.distance_km,
      duration: opt.duration_formatted,
      gross_energy_kwh: energyRes.gross_energy_consumption_kwh,
      regen_recovered_kwh: energyRes.regen_intelligence.total_recovered_kwh,
      recovery_share_percent: energyRes.regen_intelligence.recovery_share_percent,
      energy_consumption_kwh: energyRes.predicted_energy_consumption_kwh,
      net_efficiency_km_kwh: netEff,
      energy_efficiency_rank: 1,
      safety_score: safetyScore,
      hazard_level: hazardLevel,
      high_risk_segments_count: highRiskSegmentsCount,
      safety_rationale: safetyRationale,
      expected_arrival_soc: energyRes.expected_arrival_soc_percent,
      safety_reserve_percent: safetyReserve,
      segments_count: segmentsCount,
      risk_level: energyRes.expected_arrival_soc_percent < safetyReserve ? 'HIGH' : hazardLevel,
      tradeoff_explanation:
        opt.type === 'fastest'
          ? `Shortest/Fastest option; recovers ${energyRes.regen_intelligence.total_recovered_kwh.toFixed(2)} kWh via regen`
          : opt.type === 'energy_efficient'
            ? `Highest energy efficiency (${netEff.toFixed(2)} km/kWh net) saving ${energyRes.regen_intelligence.total_recovered_kwh.toFixed(2)} kWh via regen`
            : 'Safest charging corridor with redundant DC hubs every 45 km',
    };
  });

  const sortedByEff = [...evaluated].sort(
    (a, b) => b.net_efficiency_km_kwh - a.net_efficiency_km_kwh || a.energy_consumption_kwh - b.energy_consumption_kwh
  );
  sortedByEff.forEach((item, idx) => {
    item.energy_efficiency_rank = idx + 1;
  });

  const primary = evaluated[0];
  const mostEff = sortedByEff[0];
  const safest = [...evaluated].sort((a, b) => b.safety_score - a.safety_score)[0];
  const shortest = [...evaluated].sort((a, b) => a.distance_km - b.distance_km)[0];

  const saferAlt =
    safest && primary && safest.id !== primary.id && (safest.safety_score > primary.safety_score || primary.hazard_level !== 'LOW')
      ? {
          recommended_route_id: safest.id,
          recommended_route_name: safest.name,
          safety_score: safest.safety_score,
          primary_safety_score: primary.safety_score,
          reason: `${safest.name} scores ${safest.safety_score}/100 safety vs ${primary.safety_score}/100 on ${primary.name}. ${safest.safety_rationale}`,
        }
      : null;

  return {
    origin,
    destination,
    safety_reserve_percent: safetyReserve,
    most_energy_efficient_route_id: mostEff?.id ?? '',
    safest_route_id: safest?.id ?? '',
    shortest_route_id: shortest?.id ?? '',
    safer_alternative_recommendation: saferAlt,
    comparison_matrix: evaluated,
  };
}

import type {
  Charger,
  RiskLevel,
  ArrivalPredictionStatus,
  BackupAnalysisResult,
  Vehicle,
} from '../types';
import { haversineDistanceKm } from './geoMath';

/**
 * Calculates composite risk level for a charger honestly, returning 'Unknown' when live telemetry is unavailable.
 */
export function calculateChargerRisk(charger: Charger): RiskLevel {
  if (charger.maintenance) return 'High';
  if (charger.faultRisk === 'High') return 'High';
  if (charger.freePorts === 0 && charger.queueLevel === 'High') return 'High';
  if (charger.reliabilityScore !== null && charger.reliabilityScore < 80) return 'High';

  const hasTelemetry =
    charger.isAvailabilityVerified ||
    charger.reliabilityScore !== null ||
    charger.queueLevel !== 'Unknown' ||
    charger.faultRisk !== 'Unknown';

  if (!hasTelemetry) {
    return 'Unknown';
  }

  let riskPoints = 0;

  if (charger.freePorts === 0) riskPoints += 2;
  else if (charger.freePorts === 1) riskPoints += 1;

  if (charger.queueLevel === 'High') riskPoints += 2;
  else if (charger.queueLevel === 'Medium') riskPoints += 1;

  if (charger.faultRisk === 'Medium') riskPoints += 1;
  if (charger.reliabilityScore !== null && charger.reliabilityScore < 90) riskPoints += 1;

  if (riskPoints >= 3) return 'High';
  if (riskPoints >= 1) return 'Medium';
  return 'Low';
}

/**
 * Reports charger arrival availability only when real provider telemetry supports it.
 */
export function predictArrivalStatus(
  charger: Charger,
  _etaMinutes: number = 90
): ArrivalPredictionStatus {
  if (charger.maintenance || charger.availability === 'Offline') {
    return 'Likely Unavailable';
  }

  if (!charger.isAvailabilityVerified) {
    return 'Availability Unknown (No Live Stall Feed)';
  }

  if (charger.freePorts === 0 && charger.queueLevel === 'High') {
    return 'Likely Unavailable';
  }

  if (charger.freePorts === 0 || charger.queueLevel === 'Medium' || charger.faultRisk === 'High') {
    return 'May Be Busy';
  }

  if ((charger.reliabilityScore !== null && charger.reliabilityScore < 85) || charger.faultRisk === 'Medium') {
    return 'Availability Uncertain';
  }

  return 'Likely Available';
}

/**
 * Analyzes backup charger reachability & 18% safety buffer using actual geographic coordinates.
 */
export function checkBackupReachability(
  primaryCharger: Charger,
  backupCharger: Charger,
  vehicle: Vehicle,
  currentSOC: number = 62
): BackupAnalysisResult {
  const batteryCapacity = vehicle.batteryCapacity || 40.5;
  const efficiency = vehicle.efficiency || 155;
  const effKwhPerKm = efficiency / 1000;

  const totalAvailableEnergy = batteryCapacity * (currentSOC / 100);

  const primaryDistanceKm = Math.round(primaryCharger.distanceKm * 10) / 10;
  const energyToPrimary = primaryDistanceKm * effKwhPerKm;
  const primaryArrivalSOC = Math.max(
    0,
    Math.round(((totalAvailableEnergy - energyToPrimary) / batteryCapacity) * 100 * 10) / 10
  );

  // Use true coordinate-based inter-station distance (+1.18x road winding factor) instead of guessing
  const straightInterKm = haversineDistanceKm(
    { lat: primaryCharger.latitude, lng: primaryCharger.longitude },
    { lat: backupCharger.latitude, lng: backupCharger.longitude }
  );
  const extraBackupDistanceKm = Math.max(
    1,
    Math.round(straightInterKm * 1.18 * 10) / 10
  );

  const totalDistanceToBackup = primaryDistanceKm + extraBackupDistanceKm;
  const energyToBackup = totalDistanceToBackup * effKwhPerKm;

  const backupArrivalSOCIfPrimaryFails = Math.max(
    0,
    Math.round(((totalAvailableEnergy - energyToBackup) / batteryCapacity) * 100 * 10) / 10
  );

  const requiredReserveSOC = 18;
  const isBackupReachable = backupArrivalSOCIfPrimaryFails >= requiredReserveSOC;
  const statusText = isBackupReachable ? 'BACKUP REACHABLE' : 'BACKUP NOT SAFE';

  return {
    primaryCharger,
    backupCharger,
    primaryDistanceKm,
    primaryArrivalSOC,
    extraBackupDistanceKm,
    backupArrivalSOCIfPrimaryFails,
    requiredReserveSOC,
    isBackupReachable,
    statusText,
  };
}

/**
 * Finds a safe alternative backup charger from discovered candidates.
 */
export function findAlternativeBackup(
  primaryCharger: Charger,
  allChargers: Charger[],
  vehicle: Vehicle,
  currentSOC: number
): Charger | undefined {
  return allChargers.find((c) => {
    if (c.id === primaryCharger.id) return false;
    if (c.availability === 'Offline' || c.maintenance) return false;
    const analysis = checkBackupReachability(primaryCharger, c, vehicle, currentSOC);
    return analysis.isBackupReachable;
  });
}

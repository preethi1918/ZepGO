import type { Vehicle, Charger, User, TripHistoryRecord } from '../types';

const TOKEN_KEY = 'zepgo_auth_token';
const CURRENT_UID_KEY = 'zepgo_current_uid';
const SIMULATED_TRIP_KEY = 'zepgo_sim_trip_preview';

function getScopedPrefix(uidOverride?: string | null): string {
  try {
    const uid = uidOverride ?? localStorage.getItem(CURRENT_UID_KEY);
    return uid ? `zepgo_u_${uid}_` : 'zepgo_anon_';
  } catch {
    return 'zepgo_anon_';
  }
}

/**
 * Optional EV hardware spec templates users can import into their own garage.
 * Never auto-assigned to any account or treated as live BMS telemetry.
 */
export const EV_PRESET_TEMPLATES: Array<Omit<Vehicle, 'id' | 'status'>> = [
  {
    brand: 'Tata',
    model: 'Nexon EV Max',
    soc: 75,
    batteryCapacity: 40.5,
    efficiency: 147,
    connectorType: 'CCS2',
    maxChargingSpeed: 120,
    currentLocation: 'Manual Input',
    vehicleStatus: 'Normal',
    isPreset: true,
    socSource: 'user_entered',
  },
  {
    brand: 'MG',
    model: 'ZS EV Exclusive',
    soc: 75,
    batteryCapacity: 50.3,
    efficiency: 156,
    connectorType: 'CCS2',
    maxChargingSpeed: 80,
    currentLocation: 'Manual Input',
    vehicleStatus: 'Normal',
    isPreset: true,
    socSource: 'user_entered',
  },
  {
    brand: 'Mahindra',
    model: 'XUV400 EL',
    soc: 75,
    batteryCapacity: 39.4,
    efficiency: 154,
    connectorType: 'CCS2',
    maxChargingSpeed: 50,
    currentLocation: 'Manual Input',
    vehicleStatus: 'Normal',
    isPreset: true,
    socSource: 'user_entered',
  },
  {
    brand: 'Hyundai',
    model: 'Ioniq 5 AWD',
    soc: 80,
    batteryCapacity: 72.6,
    efficiency: 169,
    connectorType: 'CCS2',
    maxChargingSpeed: 350,
    currentLocation: 'Manual Input',
    vehicleStatus: 'Normal',
    isPreset: true,
    socSource: 'user_entered',
  },
];

export const calculateEstimatedRange = (batteryCapacity: number, soc: number, efficiency: number): number => {
  if (!efficiency || efficiency <= 0 || !batteryCapacity || batteryCapacity <= 0) return 0;
  const usableKwh = batteryCapacity * (soc / 100);
  const rangeKm = usableKwh / (efficiency / 1000);
  return Math.round(rangeKm);
};

export const storage = {
  getAuthToken: (): string | null => {
    try {
      return localStorage.getItem(TOKEN_KEY);
    } catch {
      return null;
    }
  },

  setAuthToken: (token: string | null): void => {
    try {
      if (token) {
        localStorage.setItem(TOKEN_KEY, token);
      } else {
        localStorage.removeItem(TOKEN_KEY);
      }
    } catch {
      // Ignore storage error
    }
  },

  getCurrentUid: (): string | null => {
    try {
      return localStorage.getItem(CURRENT_UID_KEY);
    } catch {
      return null;
    }
  },

  setCurrentUserSession: (user: User, token?: string): void => {
    try {
      if (token) localStorage.setItem(TOKEN_KEY, token);
      localStorage.setItem(CURRENT_UID_KEY, user.id);
      localStorage.setItem(`${getScopedPrefix(user.id)}user`, JSON.stringify(user));
    } catch (e) {
      console.error('Failed to persist user session', e);
    }
  },

  isAuthenticated: (): boolean => {
    try {
      return Boolean(localStorage.getItem(TOKEN_KEY) && localStorage.getItem(CURRENT_UID_KEY));
    } catch {
      return false;
    }
  },

  getUserData: (): User | null => {
    try {
      const uid = localStorage.getItem(CURRENT_UID_KEY);
      if (!uid) return null;
      const raw = localStorage.getItem(`${getScopedPrefix(uid)}user`);
      return raw ? (JSON.parse(raw) as User) : null;
    } catch {
      return null;
    }
  },

  getGarageVehicles: (): Vehicle[] => {
    try {
      const uid = localStorage.getItem(CURRENT_UID_KEY);
      if (!uid) return [];
      const data = localStorage.getItem(`${getScopedPrefix(uid)}garage`);
      return data ? (JSON.parse(data) as Vehicle[]) : [];
    } catch {
      return [];
    }
  },

  setGarageVehicles: (vehicles: Vehicle[]): void => {
    try {
      const uid = localStorage.getItem(CURRENT_UID_KEY);
      if (!uid) return;
      const prefix = getScopedPrefix(uid);
      localStorage.setItem(`${prefix}garage`, JSON.stringify(vehicles));
      const active = vehicles.find((v) => v.status === 'Active') || vehicles[0] || null;
      if (active) {
        localStorage.setItem(`${prefix}active_vehicle`, JSON.stringify(active));
      } else {
        localStorage.removeItem(`${prefix}active_vehicle`);
      }
    } catch (e) {
      console.error('Failed to save garage fleet', e);
    }
  },

  getVehicleData: (): Vehicle | null => {
    try {
      const uid = localStorage.getItem(CURRENT_UID_KEY);
      if (!uid) return null;
      const prefix = getScopedPrefix(uid);
      const garage = storage.getGarageVehicles();
      const rawActive = localStorage.getItem(`${prefix}active_vehicle`);
      if (rawActive) {
        const parsed = JSON.parse(rawActive) as Vehicle;
        if (garage.length === 0 || garage.some((v) => v.id === parsed.id)) {
          return parsed;
        }
      }
      return garage.find((v) => v.status === 'Active') || garage[0] || null;
    } catch {
      return null;
    }
  },

  setVehicleData: (patch: Partial<Vehicle>): Vehicle | null => {
    try {
      const uid = localStorage.getItem(CURRENT_UID_KEY);
      if (!uid) return null;
      const prefix = getScopedPrefix(uid);
      const current = storage.getVehicleData();
      if (!current) return null;
      const updated: Vehicle = { ...current, ...patch, updatedAt: new Date().toISOString() };
      localStorage.setItem(`${prefix}active_vehicle`, JSON.stringify(updated));
      const garage = storage.getGarageVehicles();
      if (garage.length > 0) {
        const nextGarage = garage.map((v) => (v.id === updated.id ? updated : v));
        localStorage.setItem(`${prefix}garage`, JSON.stringify(nextGarage));
      }
      return updated;
    } catch {
      return null;
    }
  },

  setActiveVehicle: (vehicleId: string): Vehicle | null => {
    const list = storage.getGarageVehicles();
    if (list.length === 0) return null;
    const updated = list.map((v) => ({
      ...v,
      status: (v.id === vehicleId ? 'Active' : 'Idle') as 'Active' | 'Connected' | 'Idle',
    }));
    storage.setGarageVehicles(updated);
    return updated.find((v) => v.id === vehicleId) || updated[0] || null;
  },

  getTripHistory: (): TripHistoryRecord[] => {
    try {
      const uid = localStorage.getItem(CURRENT_UID_KEY);
      if (!uid) return [];
      const raw = localStorage.getItem(`${getScopedPrefix(uid)}trips`);
      return raw ? (JSON.parse(raw) as TripHistoryRecord[]) : [];
    } catch {
      return [];
    }
  },

  setTripHistory: (trips: TripHistoryRecord[]): void => {
    try {
      const uid = localStorage.getItem(CURRENT_UID_KEY);
      if (!uid) return;
      localStorage.setItem(`${getScopedPrefix(uid)}trips`, JSON.stringify(trips));
    } catch {
      // Ignore storage error
    }
  },

  getPrimaryCharger: (): Charger | null => {
    try {
      const uid = localStorage.getItem(CURRENT_UID_KEY);
      if (!uid) return null;
      const data = localStorage.getItem(`${getScopedPrefix(uid)}primary_charger`);
      return data ? (JSON.parse(data) as Charger) : null;
    } catch {
      return null;
    }
  },

  setPrimaryCharger: (charger: Charger): void => {
    try {
      const uid = localStorage.getItem(CURRENT_UID_KEY);
      if (!uid) return;
      localStorage.setItem(`${getScopedPrefix(uid)}primary_charger`, JSON.stringify(charger));
    } catch (e) {
      console.error('Failed to save primary charger', e);
    }
  },

  getBackupCharger: (): Charger | null => {
    try {
      const uid = localStorage.getItem(CURRENT_UID_KEY);
      if (!uid) return null;
      const data = localStorage.getItem(`${getScopedPrefix(uid)}backup_charger`);
      return data ? (JSON.parse(data) as Charger) : null;
    } catch {
      return null;
    }
  },

  setBackupCharger: (charger: Charger): void => {
    try {
      const uid = localStorage.getItem(CURRENT_UID_KEY);
      if (!uid) return;
      localStorage.setItem(`${getScopedPrefix(uid)}backup_charger`, JSON.stringify(charger));
    } catch (e) {
      console.error('Failed to save backup charger', e);
    }
  },

  getDiscoveredChargers: (): Charger[] => {
    try {
      const uid = localStorage.getItem(CURRENT_UID_KEY);
      if (!uid) return [];
      const raw = sessionStorage.getItem(`${getScopedPrefix(uid)}discovered_chargers`);
      return raw ? (JSON.parse(raw) as Charger[]) : [];
    } catch {
      return [];
    }
  },

  setDiscoveredChargers: (chargers: Charger[]): void => {
    try {
      const uid = localStorage.getItem(CURRENT_UID_KEY);
      if (!uid) return;
      sessionStorage.setItem(`${getScopedPrefix(uid)}discovered_chargers`, JSON.stringify(chargers));
    } catch {
      // Ignore storage failures
    }
  },

  getSafetyReserve: (): number => {
    try {
      const user = storage.getUserData();
      if (user?.preferences?.safety_reserve_percent) {
        return user.preferences.safety_reserve_percent;
      }
      const uid = localStorage.getItem(CURRENT_UID_KEY);
      if (!uid) return 18;
      const val = localStorage.getItem(`${getScopedPrefix(uid)}safety_reserve`);
      return val ? Number(val) : 18;
    } catch {
      return 18;
    }
  },

  setSafetyReserve: (reserve: number): void => {
    try {
      const uid = localStorage.getItem(CURRENT_UID_KEY);
      if (!uid) return;
      localStorage.setItem(`${getScopedPrefix(uid)}safety_reserve`, String(reserve));
    } catch (e) {
      console.error('Failed to save safety reserve', e);
    }
  },

  // Per-user scoped active planned trip
  getActiveTrip: <T = unknown>(): T | null => {
    try {
      const uid = localStorage.getItem(CURRENT_UID_KEY);
      if (!uid) return null;
      const raw = localStorage.getItem(`${getScopedPrefix(uid)}active_trip`);
      return raw ? (JSON.parse(raw) as T) : null;
    } catch {
      return null;
    }
  },

  setActiveTrip: (trip: unknown | null): void => {
    try {
      const uid = localStorage.getItem(CURRENT_UID_KEY);
      if (!uid) return;
      const key = `${getScopedPrefix(uid)}active_trip`;
      if (trip) {
        localStorage.setItem(key, JSON.stringify(trip));
      } else {
        localStorage.removeItem(key);
      }
    } catch {
      // Ignore storage errors
    }
  },

  // Simulation-only scratch storage — kept strictly isolated from user telemetry
  setSimulatedTripPreview: (payload: unknown): void => {
    try {
      sessionStorage.setItem(SIMULATED_TRIP_KEY, JSON.stringify(payload));
    } catch {
      // Ignore
    }
  },

  getSimulatedTripPreview: <T = unknown>(): T | null => {
    try {
      const raw = sessionStorage.getItem(SIMULATED_TRIP_KEY);
      return raw ? (JSON.parse(raw) as T) : null;
    } catch {
      return null;
    }
  },

  clearAuth: (): void => {
    try {
      const uid = localStorage.getItem(CURRENT_UID_KEY);
      if (uid) {
        const prefix = getScopedPrefix(uid);
        sessionStorage.removeItem(`${prefix}discovered_chargers`);
      }
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(CURRENT_UID_KEY);
      sessionStorage.removeItem(SIMULATED_TRIP_KEY);
      // Clean legacy unscoped keys if any existed from before isolation fix
      [
        'zepgo_authenticated',
        'zepgo_user_data',
        'zepgo_vehicle_data',
        'zepgo_garage_fleet',
        'zepgo_primary_charger',
        'zepgo_backup_charger',
        'zepgo_safety_reserve',
        'zepgo_active_trip',
      ].forEach((k) => localStorage.removeItem(k));
    } catch (e) {
      console.error('Failed to clear auth storage', e);
    }
  },
};

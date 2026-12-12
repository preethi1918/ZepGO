export interface UserPreferences {
  route_preference: string;
  charging_preference: string;
  safety_reserve_percent: number;
  units: 'km' | 'mi';
  preferred_connector: string;
  offline_cache_mode: boolean;
  notifications: {
    batteryAlerts: boolean;
    chargerQueueAlerts: boolean;
    trafficAlerts: boolean;
    backupChargerAlerts: boolean;
  };
}

export interface User {
  id: string;
  email: string;
  name: string;
  phone?: string;
  role?: string;
  active_vehicle_id?: string | null;
  preferences?: UserPreferences;
  avatarUrl?: string;
  created_at?: string;
  updated_at?: string;
}

export interface Vehicle {
  id: string;
  brand: string;
  model: string;
  soc: number; // User-entered or BMS State of Charge in %
  batteryCapacity: number; // Usable battery capacity in kWh
  efficiency: number; // Consumption efficiency in Wh/km
  connectorType: string; // e.g. "CCS2"
  maxChargingSpeed: number; // Peak charging speed in kW
  status: 'Active' | 'Connected' | 'Idle';
  currentLocation: string;
  vehicleStatus: 'Normal' | 'Warning' | 'Maintenance';
  isPreset?: boolean;
  socSource?: 'user_entered' | 'bms';
  updatedAt?: string;
}

export interface TripHistoryRecord {
  id: string;
  date: string;
  origin: string;
  destination: string;
  distanceKm: number;
  travelTime: string;
  energyConsumedKwh: number;
  efficiencyWhKm: number;
  chargingTimeMin: number;
  chargingCost: number;
  startingSOC: number;
  arrivalSOC: number;
  chargerUsed?: string;
  vehicleModel: string;
  routeProvider?: string;
  isLiveRoute?: boolean;
  createdAt?: string;
}

export interface RegisterPayload {
  name: string;
  email: string;
  password: string;
  phone?: string;
  initialVehicle?: Partial<Vehicle>;
}

export interface AuthState {
  isAuthenticated: boolean;
  user: User | null;
  isLoading: boolean;
  authError: string | null;
}

export interface AuthContextType extends AuthState {
  vehicles: Vehicle[];
  activeVehicle: Vehicle | null;
  trips: TripHistoryRecord[];
  safetyReserve: number;
  login: (email: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  register: (payload: RegisterPayload) => Promise<{ ok: boolean; error?: string }>;
  logout: () => Promise<void>;
  requestPasswordReset: (email: string) => Promise<{ ok: boolean; message: string; verificationCodePreview?: string }>;
  resetPassword: (email: string, code: string, newPassword: string) => Promise<{ ok: boolean; message: string }>;
  updateProfile: (patch: {
    name?: string;
    phone?: string;
    preferences?: Partial<UserPreferences>;
  }) => Promise<{ ok: boolean; error?: string }>;
  addVehicle: (input: Partial<Vehicle>) => Promise<Vehicle[]>;
  updateVehicle: (vehicleId: string, patch: Partial<Vehicle>) => Promise<Vehicle[]>;
  setActiveVehicle: (vehicleId: string) => Promise<Vehicle[]>;
  removeVehicle: (vehicleId: string) => Promise<Vehicle[]>;
  logTrip: (trip: Omit<TripHistoryRecord, 'id' | 'createdAt'>) => Promise<TripHistoryRecord[]>;
  deleteTrip: (tripId: string) => Promise<TripHistoryRecord[]>;
  refreshWorkspace: () => Promise<void>;
  clearAuthError: () => void;
}

export type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

export type BadgeVariant = 'success' | 'info' | 'warning' | 'neutral' | 'error';

export type TripPreference = 'Fastest' | 'Energy Efficient' | 'Avoid Tolls' | 'Maximum Safety Margin';

export type TrafficCondition = 'normal' | 'moderate' | 'heavy' | 'congested';
export type WeatherCondition = 'normal' | 'clear' | 'rain' | 'extreme';
export type RoadCondition = 'good' | 'congested' | 'poor';

export interface EnvironmentalConditions {
  traffic: TrafficCondition;
  weather: WeatherCondition;
  road: RoadCondition;
}

export type DataCategory =
  | 'live_provider_data'
  | 'user_entered_data'
  | 'ai_predicted_data'
  | 'simulated_fallback_data';

export interface GeoLocationPoint {
  lat: number;
  lng: number;
  label: string;
  address?: string;
  placeId?: string;
  source?: 'gps' | 'google_places' | 'google_geocoder' | 'osm_fallback' | 'manual_coords' | 'user_input';
  accuracyMeters?: number;
}

export interface RouteStep {
  instruction: string;
  maneuver?: string;
  distanceMeters: number;
  durationMillis: number;
  startLocation: { lat: number; lng: number };
  endLocation: { lat: number; lng: number };
}

export interface LiveRouteOption {
  id: string;
  name: string;
  category: 'FASTEST' | 'ENERGY_EFFICIENT' | 'SAFEST';
  provider: string;
  dataCategory: DataCategory;
  distanceKm: number;
  durationMinutes: number;
  durationText: string;
  staticDurationMinutes?: number;
  hasTrafficData: boolean;
  path: Array<{ lat: number; lng: number }>;
  steps: RouteStep[];
  warnings: string[];
  elevationGainM?: number;
  elevationLossM?: number;
  elevationProvider?: string;
  predictedEnergyKwh?: number;
  predictedArrivalSoc?: number;
  safetyScore?: number;
  aiRankingReason?: string;
}

export interface RouteData {
  origin: string;
  destination: string;
  distanceKm: number;
  travelTimeText: string;
  durationMinutes?: number;
  stops?: string[];
  originCoords?: { lat: number; lng: number };
  destinationCoords?: { lat: number; lng: number };
  path?: Array<{ lat: number; lng: number }>;
  steps?: RouteStep[];
  elevationGainM?: number;
  elevationLossM?: number;
  routeProvider?: string;
  isLiveRoute?: boolean;
  hasTrafficData?: boolean;
}

export interface RangeUncertainty {
  bestCaseKm: number;
  expectedKm: number;
  conservativeKm: number;
}

export type ChargingDecision = 'NO_CHARGING_REQUIRED' | 'CHARGING_RECOMMENDED' | 'UNSAFE_ACTION_REQUIRED';

export interface TripCalculationResult {
  route: RouteData;
  preference: TripPreference;
  conditions: EnvironmentalConditions;
  departureTime: string;
  baseEnergyRequiredKwh: number;
  adjustedEnergyRequiredKwh: number;
  trafficImpactPercent: number;
  weatherImpactPercent: number;
  roadImpactPercent: number;
  totalPenaltyPercent: number;
  adjustedEfficiencyWhPerKm: number;
  startingSOC: number;
  arrivalSOC: number;
  availableEnergyKwh: number;
  remainingEnergyKwh: number;
  reserveEnergyKwh: number;
  reservePercent: number;
  reserveReason: string;
  safetyMarginPercent: number;
  realisticRangeKm: number;
  safeReachableRangeKm: number;
  shortfallKm: number;
  kwhNeeded: number;
  decision: ChargingDecision;
  decisionTitle: string;
  decisionText: string;
  rangeUncertainty: RangeUncertainty;
  vehicleSnapshot: Vehicle;
  socSource?: 'user_entered_data' | 'simulated_fallback_data';
  alternativeRoutes?: LiveRouteOption[];
}

export type QueueLevel = 'Low' | 'Medium' | 'High' | 'Unknown';
export type RiskLevel = 'Low' | 'Medium' | 'High' | 'Unknown';
export type ArrivalPredictionStatus =
  | 'Likely Available'
  | 'May Be Busy'
  | 'Availability Uncertain'
  | 'Likely Unavailable'
  | 'Availability Unknown (No Live Stall Feed)';

export interface ChargerConnectorInfo {
  type: string;
  maxPowerKw: number | null;
  count: number | null;
  availableCount: number | null;
  outOfServiceCount: number | null;
  availabilityUpdatedAt: string | null;
}

export interface Charger {
  id: string;
  placeId?: string;
  name: string;
  operator?: string | null;
  latitude: number;
  longitude: number;
  distanceKm: number;
  detourKm?: number | null;
  ports: number | null;
  freePorts: number | null;
  availability: 'Available' | 'Busy' | 'Offline' | 'Unknown';
  isAvailabilityVerified?: boolean;
  queueLevel: QueueLevel;
  faultRisk: RiskLevel;
  maintenance: boolean;
  pricePerKwh: number | null;
  connector: string;
  connectors?: ChargerConnectorInfo[];
  chargingSpeed: number | null;
  reliabilityScore: number | null;
  locationName: string;
  address?: string;
  provider?: string;
  dataCategory?: DataCategory;
  lastUpdated?: string | null;
  googleMapsUri?: string | null;
  businessStatus?: string | null;
}

export interface ChargerFilterState {
  availableOnly: boolean;
  fastChargingOnly: boolean;
  lowRiskOnly: boolean;
  ccs2Only: boolean;
  nearRouteOnly: boolean;
  searchQuery: string;
}

export interface BackupAnalysisResult {
  primaryCharger: Charger;
  backupCharger: Charger;
  primaryDistanceKm: number;
  primaryArrivalSOC: number;
  extraBackupDistanceKm: number;
  backupArrivalSOCIfPrimaryFails: number;
  requiredReserveSOC: number;
  isBackupReachable: boolean;
  statusText: string;
  alternativeCharger?: Charger;
}

export type AlertSeverity = 'info' | 'warning' | 'critical';

export interface JourneyAlert {
  id: string;
  title: string;
  message: string;
  severity: AlertSeverity;
  timestamp: string;
}

export type ActionRecommendationType =
  | 'NO_ACTION_REQUIRED'
  | 'CHARGE_AT_RECOMMENDED_CHARGER'
  | 'VIEW_BACKUP_CHARGER'
  | 'FIND_SAFER_ROUTE'
  | 'CONTINUE_CAREFULLY'
  | 'EMERGENCY_ASSISTANCE';

export interface ActionRecommendation {
  type: ActionRecommendationType;
  title: string;
  description: string;
  badgeVariant: BadgeVariant;
}

export interface LiveJourneyState {
  origin: string;
  destination: string;
  currentLocation: string;
  etaText: string;
  distanceRemainingKm: number;
  startingSOC: number;
  currentSOC: number;
  arrivalSOC: number;
  remainingRangeKm: number;
  reservePercent: number;
  safetyMarginPercent: number;
  conditions: EnvironmentalConditions;
  isOnline: boolean;
  alerts: JourneyAlert[];
  recommendation: ActionRecommendation;
}

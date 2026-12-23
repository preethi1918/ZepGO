import { apiRequest } from './api';

// ============================================================================
// 1. AI Battery Health Prediction Types & Client
// ============================================================================
export interface BatteryHealthRequest {
  vehicle_id: string;
  battery_capacity_kwh?: number;
  efficiency_km_kwh?: number;
  vehicle_age_months: number;
  odometer_km: number;
  charge_cycles?: number;
  fast_charge_ratio_percent: number;
  avg_ambient_temp_c: number;
  avg_depth_of_discharge_percent: number;
  high_soc_storage_percent: number;
  battery_chemistry: 'NMC' | 'LFP' | 'NCA';
}

export interface BatteryHealthResponse {
  vehicle_id: string;
  vehicle_name: string;
  battery_chemistry: string;
  chemistry_label?: string;
  estimated_soh_percent: number;
  soh_status: string;
  original_capacity_kwh: number;
  usable_capacity_kwh: number;
  capacity_loss_kwh: number;
  dominant_degradation_driver?: string;
  health_explanation?: string;
  degradation_breakdown: {
    calendar_loss_percent: number;
    cycle_loss_percent: number;
    fast_charge_stress_percent: number;
    thermal_stress_percent: number;
    soc_window_stress_percent: number;
    total_loss_percent: number;
  };
  fast_charge_impact?: {
    fast_charge_ratio_percent: number;
    risk_level: string;
    estimated_soh_impact_percent: number;
    advice: string;
  };
  cycle_tracking: {
    estimated_cycles: number;
    cycle_data_source: string;
    rated_cycle_life: number;
    remaining_lifecycle_percent: number;
    cycle_utilization_percent?: number;
    annual_cycle_rate?: number;
    cycle_intensity?: string;
    estimated_years_to_80_percent_soh?: number;
    odometer_km: number;
    vehicle_age_months: number;
  };
  temperature_impact: {
    avg_ambient_temp_c: number;
    optimal_temp_window?: string;
    thermal_risk_band: string;
    thermal_degradation_multiplier: number;
    capacity_retention_factor: number;
    fast_charge_throttle_risk: string;
    recommended_thermal_action: string;
    impact_summary: string;
  };
  degradation_curve: { checkpoint: string; odometer_km: number; soh_percent: number }[];
  long_term_projection: {
    horizon: string;
    years_ahead: number;
    projected_soh_percent: number;
    projected_usable_kwh: number;
    projected_range_km: number;
    projected_cycles: number;
  }[];
  recommendations: string[];
  has_historical_bms_data?: boolean;
  historical_readings_count?: number;
  is_simulated: boolean;
  data_lineage_notice: string;
}

// ============================================================================
// 2. Regenerative Braking Intelligence Types & Client
// ============================================================================
export interface RegenAnalyzeRequest {
  distance_km: number;
  current_soc_percent: number;
  battery_capacity_kwh: number;
  vehicle_efficiency_km_kwh: number;
  elevation_gain_m: number;
  elevation_loss_m: number;
  avg_speed_kmh: number;
  traffic_factor: number;
  num_stops: number;
  curb_weight_kg?: number;
  rain_level_mm?: number;
  road_condition?: 'good' | 'congested' | 'poor';
  regen_level: 'off' | 'low' | 'standard' | 'high';
  temperature_c: number;
  ac_enabled: boolean;
  vehicle_id?: string;
}

export interface RegenAnalyzeResponse {
  gross_energy_kwh: number;
  net_energy_kwh: number;
  expected_arrival_soc_percent: number;
  ml_model_used: string;
  regen_intelligence: {
    regen_level: string;
    gross_energy_kwh: number;
    downhill_recovery_kwh: number;
    braking_recovery_kwh: number;
    total_recovered_kwh: number;
    net_energy_kwh: number;
    recovered_range_km: number;
    recovery_share_percent: number;
    soc_acceptance_factor: number;
    temperature_acceptance_factor?: number;
    road_traction_factor: number;
    grade_percent?: number;
    soc_limitation_reason?: string;
    vehicle_limits_applied?: {
      max_regen_power_kw: number;
      nominal_voltage: number;
      voltage_efficiency_factor: number;
      pack_headroom_kwh: number;
      power_limit_kwh: number;
      effective_regen_efficiency: number;
      capped_by_headroom: boolean;
      capped_by_motor_power: boolean;
    };
    recovery_explanation?: string;
    arrival_soc_without_regen_percent: number;
    arrival_soc_with_regen_percent: number;
    soc_gain_percent: number;
    double_counting_prevented: boolean;
    notes: string[];
  };
}

// ============================================================================
// 3. Predictive Vehicle Maintenance Types & Client
// ============================================================================
export interface MaintenanceDiagnoseRequest {
  vehicle_id: string;
  observed_distance_km: number;
  observed_energy_kwh: number;
  expected_efficiency_km_kwh: number;
  battery_temp_c?: number;
  ambient_temp_c?: number;
  tire_pressure_psi?: number;
  cell_voltage_delta_mv?: number;
  regen_efficiency_percent?: number;
  auxiliary_load_kw?: number;
  recent_efficiency_history?: number[];
}

export interface MaintenanceWarningItem {
  code: string;
  severity: 'WATCH' | 'WARNING' | 'URGENT';
  component: string;
  title: string;
  explanation: string;
  recommended_action: string;
  evidence: string;
}

export interface MaintenanceDiagnoseResponse {
  vehicle_id: string;
  overall_status: 'NORMAL' | 'WATCH' | 'MAINTENANCE_WARNING' | 'URGENT_INSPECTION';
  observed_efficiency_km_kwh: number;
  expected_efficiency_km_kwh: number;
  efficiency_deviation_percent: number;
  isolation_forest_anomaly: {
    is_anomaly: boolean;
    anomaly_score: number;
    flag_message: string | null;
    possible_causes: string[];
  };
  multivariate_anomaly: {
    is_anomaly: boolean;
    anomaly_score: number;
    model_source: string;
  };
  telemetry_coverage: Record<string, 'measured' | 'not_provided'>;
  missing_sensors: string[];
  warnings: MaintenanceWarningItem[];
  diagnostic_summary: string;
}

// ============================================================================
// 4. Weather & Road Hazard Intelligence Types & Client
// ============================================================================
export interface HazardAnalyzeRequest {
  origin: string;
  destination: string;
  origin_lat?: number;
  origin_lng?: number;
  temperature_c?: number;
  rainfall_mm_hr?: number;
  rain_duration_hours?: number;
  humidity_percent?: number;
  wind_speed_kmh?: number;
  visibility_km?: number;
  road_condition: 'good' | 'congested' | 'poor';
  flood_risk_reported: boolean;
  base_energy_kwh: number;
  use_live_apis?: boolean;
  elevation_gain_m?: number;
  elevation_loss_m?: number;
}

export interface HazardAlertItem {
  type: string;
  severity: 'LOW' | 'MEDIUM' | 'HIGH';
  title: string;
  message: string;
  recommended_action: string;
}

export interface HazardAnalyzeResponse {
  origin: string;
  destination: string;
  overall_hazard_level: 'LOW' | 'MEDIUM' | 'HIGH';
  overall_safety_score?: number;
  weather_risk_score?: number;
  weather_safety_score?: number;
  weather_risk_band?: string;
  road_hazard_assessment?: {
    road_risk_score: number;
    road_safety_score: number;
    is_slippery_surface: boolean;
    is_waterlogged_risk: boolean;
    is_steep_terrain: boolean;
    confidence_percent: number;
    confidence_label: string;
    data_source: string;
    live_road_closures_available: boolean;
  };
  weather_snapshot: {
    temperature_c: number;
    rainfall_mm_hr: number;
    rain_duration_hours?: number;
    cumulative_rain_mm?: number;
    humidity_percent?: number;
    wind_speed_kmh: number;
    visibility_km: number;
    road_condition: string;
    condition_label: string;
  };
  alerts: HazardAlertItem[];
  energy_adjustment: {
    base_energy_kwh: number;
    weather_energy_multiplier: number;
    adjusted_energy_kwh: number;
    energy_increase_percent: number;
    weather_range_impact_percent?: number;
    breakdown: {
      rain_factor: number;
      thermal_hvac_factor: number;
      wind_factor: number;
      road_surface_factor: number;
    };
  };
  alternative_route_suggestion: {
    recommended_strategy: string;
    reason: string;
    suggested_speed_cap_kmh: number;
    recommended_safety_reserve_percent: number;
  } | null;
  data_sources: {
    weather_source: string;
    weather_timestamp?: string | null;
    is_live_weather: boolean;
    is_live_google_maps: boolean;
    live_api_status: Record<string, string>;
    notice: string;
  };
}

// ============================================================================
// 5. AI Driving Behaviour Analysis Types & Client
// ============================================================================
export interface DrivingBehaviourRequest {
  vehicle_id: string;
  battery_capacity_kwh: number;
  current_soc_percent: number;
  rated_efficiency_km_kwh: number;
  input_mode: 'telemetry' | 'manual' | 'demo';
  avg_speed_kmh: number;
  max_speed_kmh: number;
  harsh_acceleration_events_per_100km: number;
  harsh_braking_events_per_100km: number;
  regen_utilization_percent: number;
  idle_time_percent: number;
  safety_reserve_percent: number;
  historical_efficiency_km_kwh?: number;
  telemetry_available?: boolean;
  soh_percent?: number;
  temperature_c?: number;
  weather_factor?: number;
  road_condition?: 'good' | 'congested' | 'poor' | 'wet' | 'slippery' | 'waterlogged';
  elevation_loss_m?: number;
  planned_distance_km?: number;
}

export interface DrivingRecommendationItem {
  id: string;
  title: string;
  priority: 'HIGH' | 'MEDIUM' | 'LOW';
  reason: string;
  expected_benefit: string;
  supporting_input: string;
  data_source: string;
}

export interface DrivingBehaviourResponse {
  vehicle_id: string;
  input_mode: string;
  is_telemetry_simulated: boolean;
  telemetry_completeness?: string;
  telemetry_notice: string;
  efficiency_score: number;
  efficiency_grade: string;
  driving_style: string;
  identified_inefficient_patterns?: string[];
  energy_consumption_metrics?: {
    baseline_consumption_wh_km: number;
    driving_consumption_wh_km: number;
    consumption_delta_wh_km: number;
    historical_efficiency_used: boolean;
    speed_source: string;
  };
  data_provenance?: {
    input_mode: string;
    is_telemetry_simulated: boolean;
    telemetry_completeness: string;
    historical_efficiency_used: boolean;
    speed_source: string;
    notice: string;
  };
  acceleration_analysis: {
    score: number;
    smoothness_percent?: number;
    rating: string;
    harsh_events_per_100km: number;
    estimated_energy_penalty_percent: number;
    insight: string;
  };
  braking_analysis: {
    score: number;
    rating: string;
    harsh_braking_per_100km: number;
    regen_utilization_percent: number;
    regen_efficiency_label?: string;
    insight: string;
  };
  speed_pattern_analysis: {
    score: number;
    avg_speed_kmh: number;
    max_speed_kmh: number;
    speed_variability_kmh: number;
    speed_consistency_percent?: number;
    aero_drag_penalty_percent: number;
    insight: string;
  };
  personalized_range: {
    baseline_realistic_range_km: number;
    personalized_range_km: number;
    safe_reachable_range_km?: number;
    predicted_arrival_soc_percent?: number;
    safety_reserve_percent?: number;
    evaluated_distance_km?: number;
    soh_percent?: number;
    range_delta_km: number;
    range_multiplier: number;
    rated_efficiency_km_kwh: number;
    projected_efficiency_km_kwh: number;
    range_confidence_percent?: number;
    range_confidence_label?: string;
    data_mode?: string;
    range_explanation?: string;
  };
  recommendations?: DrivingRecommendationItem[];
  insights: string[];
}

export async function fetchBatteryHealthAnalysis(payload: BatteryHealthRequest) {
  return apiRequest<BatteryHealthResponse>('/api/battery-health/analyze', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function fetchRegenAnalysis(payload: RegenAnalyzeRequest) {
  return apiRequest<RegenAnalyzeResponse>('/api/regen/analyze', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function fetchMaintenanceDiagnostics(payload: MaintenanceDiagnoseRequest) {
  return apiRequest<MaintenanceDiagnoseResponse>('/api/maintenance/diagnose', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function fetchHazardAnalysis(payload: HazardAnalyzeRequest) {
  return apiRequest<HazardAnalyzeResponse>('/api/hazards/analyze', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function fetchDrivingBehaviourAnalysis(payload: DrivingBehaviourRequest) {
  return apiRequest<DrivingBehaviourResponse>('/api/driving-behaviour/analyze', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

// ============================================================================
// 6. Range & Energy Prediction Types & Clients
// ============================================================================
export interface RangePredictRequest {
  battery_capacity_kwh: number;
  current_soc_percent: number;
  vehicle_efficiency_km_kwh: number;
  traffic_factor: number;
  weather_factor: number;
  elevation_factor: number;
  speed_factor: number;
  ac_factor: number;
  safety_reserve_percent: number;
  temperature_c?: number;
  elevation_loss_m?: number;
  regen_level?: 'off' | 'low' | 'standard' | 'high';
  soh_percent?: number;
  driving_behaviour_score?: number;
  historical_efficiency_km_kwh?: number;
  planned_distance_km?: number;
  road_condition?: 'good' | 'congested' | 'poor' | 'wet' | 'slippery' | 'waterlogged';
  elevation_gain_m?: number;
}

export interface RangePredictResponse {
  battery_capacity_kwh: number;
  effective_capacity_kwh?: number;
  soh_percent?: number;
  current_soc_percent: number;
  available_energy_kwh: number;
  base_range_km: number;
  baseline_estimated_range_km?: number;
  personalised_estimated_range_km?: number;
  driving_behaviour_range_delta_km?: number;
  driving_behaviour_impact_percent?: number;
  driving_multiplier?: number;
  environmental_multiplier: number;
  estimated_realistic_range_km: number;
  safe_reachable_range_km: number;
  reserve_energy_kwh: number;
  usable_energy_above_reserve_kwh: number;
  reserve_protection_status: string;
  predicted_arrival_soc_percent?: number;
  evaluated_distance_km?: number;
  regen_bonus_km: number;
  regen_recovered_kwh: number;
  battery_status: string;
  safety_reserve_percent: number;
  temperature_impact: {
    factor: number;
    band: string;
    note: string;
  };
  range_confidence_percent?: number;
  range_confidence_label?: string;
  is_historical_data_available?: boolean;
  data_mode?: string;
  range_explanation: string;
  is_estimate: boolean;
}

export interface EnergyPredictRequest {
  distance_km: number;
  current_soc_percent: number;
  battery_capacity_kwh: number;
  vehicle_efficiency_km_kwh: number;
  avg_speed_kmh: number;
  traffic_factor: number;
  weather_factor: number;
  elevation_gain_m: number;
  elevation_loss_m?: number;
  rain_level_mm?: number;
  temperature_c: number;
  ac_enabled: boolean;
  include_regen?: boolean;
  safety_reserve_percent?: number;
}

export interface EnergyPredictResponse {
  predicted_energy_consumption_kwh: number;
  gross_energy_consumption_kwh: number;
  deterministic_baseline_kwh: number;
  available_energy_kwh: number;
  energy_deficit_kwh: number;
  is_reachable_without_charging: boolean;
  expected_arrival_soc_percent: number;
  arrival_soc_without_regen_percent: number;
  safety_reserve_percent: number;
  reserve_margin_percent: number;
  charging_decision: 'NO_CHARGING_NEEDED' | 'CHARGING_RECOMMENDED' | 'CHARGING_REQUIRED';
  charging_required: boolean;
  charging_decision_reason: string;
  temperature_warning: string | null;
  prediction_explanation: string;
  energy_breakdown: {
    base_traction_kwh: number;
    speed_drag_kwh: number;
    thermal_hvac_kwh: number;
    elevation_climb_kwh: number;
  };
  prediction_confidence_percent: number;
  prediction_confidence_label: string;
  ml_model_used: string;
  regen_intelligence: RegenAnalyzeResponse['regen_intelligence'];
  anomaly_telemetry: {
    is_anomaly: boolean;
    observed_efficiency_km_kwh: number;
    expected_efficiency_km_kwh: number;
    anomaly_score: number;
    flag_message: string | null;
  };
}

export async function fetchRangePrediction(payload: RangePredictRequest) {
  return apiRequest<RangePredictResponse>('/api/range/predict', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function fetchEnergyPrediction(payload: EnergyPredictRequest) {
  return apiRequest<EnergyPredictResponse>('/api/energy/predict', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export interface RouteComparisonItem {
  id: string;
  name: string;
  type: string;
  distance_km: number;
  duration: string;
  gross_energy_kwh: number;
  regen_recovered_kwh: number;
  recovery_share_percent: number;
  energy_consumption_kwh: number;
  net_efficiency_km_kwh: number;
  energy_efficiency_rank: number;
  safety_score?: number;
  hazard_level?: string;
  high_risk_segments_count?: number;
  safety_rationale?: string;
  expected_arrival_soc: number;
  safety_reserve_percent: number;
  segments_count: number;
  risk_level: string;
  tradeoff_explanation: string;
}

export interface RouteCompareResponse {
  origin: string;
  destination: string;
  safety_reserve_percent: number;
  most_energy_efficient_route_id: string;
  safest_route_id?: string;
  shortest_route_id?: string;
  safer_alternative_recommendation?: {
    recommended_route_id: string;
    recommended_route_name: string;
    safety_score: number;
    primary_safety_score: number;
    reason: string;
  } | null;
  comparison_matrix: RouteComparisonItem[];
}

export async function fetchRouteComparison(payload: {
  origin?: string;
  destination?: string;
  current_soc_percent: number;
  safety_reserve_percent?: number;
  traffic_factor?: number;
  ac_enabled?: boolean;
  regen_level?: 'off' | 'low' | 'standard' | 'high';
  rainfall_mm_hr?: number;
  temperature_c?: number;
  wind_speed_kmh?: number;
  visibility_km?: number;
  road_condition?: 'good' | 'congested' | 'poor';
}) {
  return apiRequest<RouteCompareResponse>('/api/route/compare', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

// ============================================================================
// 7. Vehicles, Trips, Chargers, Live Journey, Amenities, SOS & Settings Clients
// ============================================================================
export interface BackendVehicle {
  id: string;
  brand: string;
  model: string;
  variant?: string;
  battery_capacity: number;
  vehicle_efficiency: number;
  charging_connector: string;
  max_charging_speed: number;
  ac_charging_speed?: number;
  nominal_voltage?: number;
  curb_weight_kg?: number;
  default_soc?: number;
  is_default: boolean;
  owner_id?: string | null;
}

export async function fetchVehiclesApi() {
  return apiRequest<BackendVehicle[]>('/api/vehicles');
}

export async function createVehicleApi(payload: {
  brand: string;
  model: string;
  battery_capacity: number;
  vehicle_efficiency: number;
  charging_connector: string;
  max_charging_speed: number;
  default_soc?: number;
}) {
  return apiRequest<BackendVehicle>('/api/vehicles', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function deleteVehicleApi(vehicleId: string) {
  return apiRequest<{ status: string; vehicle_id: string }>(`/api/vehicles/${vehicleId}`, {
    method: 'DELETE',
  });
}

export interface BackendTripPlanRequest {
  origin: string;
  destination: string;
  vehicle_id: string;
  current_soc_percent: number;
  safety_reserve_percent: number;
  traffic_factor: number;
  weather_factor: number;
  ac_enabled: boolean;
  road_condition?: string;
}

export interface BackendTripPlanResponse {
  trip_id: string;
  origin: string;
  destination: string;
  vehicle_name: string;
  initial_soc_percent: number;
  available_energy_kwh: number;
  base_range_km: number;
  estimated_realistic_range_km: number;
  safety_reserve_percent: number;
  primary_route: {
    id: string;
    name: string;
    distance_km: number;
    duration_minutes: number;
    duration_formatted: string;
    energy_consumption_kwh: number;
    arrival_soc_percent: number;
    charging_required: boolean;
    charging_status: string;
    charging_status_reason: string;
    risk_level: string;
    safety_score: number;
    hazard_level: string;
    regen_recovered_kwh: number;
    recommended_charger?: {
      station: { id: string; name: string; charging_speed: number; price_per_kwh: number; available_chargers: number };
      estimated_charging_cost_inr: number;
      time_to_charge_minutes: number;
    } | null;
  };
  alternative_routes: unknown[];
  warnings: string[];
}

export async function postPlanTrip(payload: BackendTripPlanRequest) {
  return apiRequest<BackendTripPlanResponse>('/api/trips/plan', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export interface BackendTripHistoryItem {
  id: string;
  date: string;
  start_location: string;
  destination: string;
  vehicle_name: string;
  distance_km: number;
  energy_consumed_kwh: number;
  charging_stops: number;
  charging_cost_inr: number;
  duration_minutes: number;
  duration_formatted: string;
  average_efficiency_km_per_kwh: number;
  average_speed_kmh: number;
  co2_saved_kg: number;
  safety_reserve_percent: number;
  status: string;
  stops_detail?: { station_name: string; energy_added_kwh?: number; cost_inr?: number; duration_min?: number }[];
}

export async function fetchTripsHistoryApi() {
  return apiRequest<BackendTripHistoryItem[]>('/api/trips/history');
}

export interface BackendChargingStation {
  id: string;
  name: string;
  network: string;
  latitude: number;
  longitude: number;
  address: string;
  connector_type: string;
  charging_speed: number;
  price_per_kwh: number;
  availability: 'Available' | 'Busy' | 'Offline';
  total_chargers: number;
  available_chargers: number;
  estimated_waiting_time: number;
  reliability_score: number;
  distance_from_route_km: number;
  rating: number;
}

export async function fetchChargingStationsApi() {
  return apiRequest<BackendChargingStation[]>('/api/charging-stations');
}

export async function recommendChargersApi(payload: {
  vehicle_model: string;
  vehicle_connector: string;
  vehicle_max_speed: number;
  battery_capacity: number;
  current_soc: number;
  expected_arrival_soc: number;
  safety_reserve: number;
}) {
  return apiRequest<unknown[]>('/api/charging/recommendations', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export interface BackendJourneyState {
  id: string;
  origin: string;
  destination: string;
  vehicle_id: string;
  current_location: string;
  eta_text: string;
  distance_remaining_km: number;
  starting_soc: number;
  current_soc: number;
  arrival_soc: number;
  remaining_range_km: number;
  reserve_percent: number;
  safety_margin_percent: number;
  conditions: { traffic: 'normal' | 'moderate' | 'heavy'; weather: string; road: 'good' | 'congested' | 'poor' };
  alerts: { id: string; title: string; message: string; severity: 'info' | 'warning' | 'danger'; timestamp: string }[];
  recommendation: { type: string; title: string; description: string; badgeVariant: 'success' | 'warning' | 'info' };
  status: string;
}

export async function startJourneyApi(payload: {
  origin: string;
  destination: string;
  vehicle_id: string;
  starting_soc: number;
  distance_remaining_km: number;
  safety_reserve_percent: number;
}) {
  return apiRequest<BackendJourneyState>('/api/journey/start', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function updateJourneyApi(payload: {
  journey_id: string;
  conditions?: { traffic: string; weather: string; road: string };
  distance_remaining_km?: number;
  current_soc_percent?: number;
}) {
  return apiRequest<BackendJourneyState>('/api/journey/update', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function recalculateJourneyApi(payload: {
  journey_id: string;
  traffic_spike?: boolean;
  weather_worsened?: boolean;
  additional_drain_rate?: number;
}) {
  return apiRequest<{ journey: BackendJourneyState; recalculation: unknown }>('/api/journey/recalculate', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export interface BackendFacility {
  id: string;
  name: string;
  category: string;
  distance_from_charger_km: number;
  open_status: string;
  rating: number;
  amenities: string[];
  address: string;
}

export async function fetchNearbyFacilitiesApi(stationId: string = 'cs-zeon-salem') {
  return apiRequest<BackendFacility[]>(`/api/facilities/nearby?station_id=${encodeURIComponent(stationId)}`);
}

export interface SOSDispatchResponse {
  ticket_id: string;
  status: string;
  issue_type: string;
  current_location_label: string;
  nearest_service_center: { name: string; distance_km: number; address: string; phone: string; operating_hours: string };
  nearest_emergency_charger: { name: string; distance_km: number; available_plugs: number; phone: string };
  emergency_contacts: { name: string; phone: string }[];
  instructions: string[];
  eta_support_minutes: number;
}

export async function triggerSosApi(payload: {
  issue_type: string;
  latitude: number;
  longitude: number;
  vehicle_id?: string;
  current_soc_percent?: number;
}) {
  return apiRequest<SOSDispatchResponse>('/api/sos', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export interface BackendUserSettings {
  safety_reserve_percent: number;
  route_preference: string;
  charging_preference: string;
  preferred_networks: string[];
  ac_usage_level: string;
  payload_passengers: number;
  units: string;
  preferred_connector: string;
  notifications: Record<string, boolean>;
  offline_cache_mode: boolean;
}

export async function fetchUserSettingsApi() {
  return apiRequest<{ user_id: string; settings: BackendUserSettings }>('/api/user/settings');
}

export async function updateUserSettingsApi(payload: Partial<BackendUserSettings>) {
  return apiRequest<{ status: string; user_id: string; settings: BackendUserSettings }>('/api/user/settings', {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

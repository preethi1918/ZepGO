import math
import pytest

from backend.app.ml.isolation_forest import detect_anomaly
from backend.app.ml.model_utils import FEATURE_COLUMNS
from backend.app.ml.predict import predict_energy_consumption
from backend.app.models.trip import TripPlanRequest
from backend.app.services.battery_health_service import BatteryHealthService
from backend.app.services.charging_service import ChargingService
from backend.app.services.driving_behaviour_service import DrivingBehaviourService
from backend.app.services.energy_service import EnergyService
from backend.app.services.hazard_service import HazardService
from backend.app.services.range_service import RangeService
from backend.app.services.route_service import RouteService


def test_scenario_a_city_driving_frequent_stops_and_regen():
    city = EnergyService.predict_energy(
        distance_km=45.0,
        current_soc_percent=65.0,
        battery_capacity_kwh=40.5,
        vehicle_efficiency_km_kwh=6.8,
        avg_speed_kmh=40.0,
        traffic_factor=1.35,
        elevation_gain_m=60.0,
        elevation_loss_m=40.0,
        num_stops=14,
        regen_level="standard",
        safety_reserve_percent=18.0,
    )
    regen = city["regen_intelligence"]
    assert regen["braking_recovery_kwh"] > 0.0
    assert regen["total_recovered_kwh"] > 0.0
    assert city["safety_reserve_percent"] == 18.0
    assert city["predicted_energy_consumption_kwh"] == pytest.approx(
        max(0.5, city["gross_energy_consumption_kwh"] - regen["total_recovered_kwh"]),
        abs=0.05,
    )


def test_scenario_b_highway_driving_aerodynamic_drag():
    steady = EnergyService.predict_energy(
        distance_km=140.0,
        current_soc_percent=75.0,
        battery_capacity_kwh=40.5,
        vehicle_efficiency_km_kwh=6.8,
        avg_speed_kmh=68.0,
        num_stops=1,
    )
    fast_highway = EnergyService.predict_energy(
        distance_km=140.0,
        current_soc_percent=75.0,
        battery_capacity_kwh=40.5,
        vehicle_efficiency_km_kwh=6.8,
        avg_speed_kmh=112.0,
        num_stops=1,
    )
    assert fast_highway["energy_breakdown"]["speed_drag_kwh"] > steady["energy_breakdown"]["speed_drag_kwh"]
    assert fast_highway["gross_energy_consumption_kwh"] > steady["gross_energy_consumption_kwh"]
    assert fast_highway["expected_arrival_soc_percent"] <= steady["expected_arrival_soc_percent"]


def test_scenario_c_hill_climbing_energy_and_arrival_soc():
    flat = EnergyService.predict_energy(
        distance_km=80.0,
        current_soc_percent=70.0,
        battery_capacity_kwh=40.5,
        vehicle_efficiency_km_kwh=6.8,
        elevation_gain_m=0.0,
        elevation_loss_m=0.0,
    )
    hill = EnergyService.predict_energy(
        distance_km=80.0,
        current_soc_percent=70.0,
        battery_capacity_kwh=40.5,
        vehicle_efficiency_km_kwh=6.8,
        elevation_gain_m=950.0,
        elevation_loss_m=0.0,
    )
    assert hill["energy_breakdown"]["elevation_climb_kwh"] > 0.0
    assert hill["gross_energy_consumption_kwh"] > flat["gross_energy_consumption_kwh"]
    assert hill["predicted_energy_consumption_kwh"] > flat["predicted_energy_consumption_kwh"]
    assert hill["expected_arrival_soc_percent"] < flat["expected_arrival_soc_percent"]


def test_scenario_d_downhill_recovery_and_high_soc_taper():
    downhill_mid_soc = EnergyService.predict_energy(
        distance_km=60.0,
        current_soc_percent=60.0,
        battery_capacity_kwh=40.5,
        vehicle_efficiency_km_kwh=6.8,
        elevation_gain_m=0.0,
        elevation_loss_m=800.0,
        regen_level="high",
        include_regen=True,
    )
    downhill_high_soc = EnergyService.predict_energy(
        distance_km=60.0,
        current_soc_percent=97.0,
        battery_capacity_kwh=40.5,
        vehicle_efficiency_km_kwh=6.8,
        elevation_gain_m=0.0,
        elevation_loss_m=800.0,
        regen_level="high",
        include_regen=True,
    )
    assert downhill_mid_soc["regen_intelligence"]["downhill_recovery_kwh"] > 0.0
    assert downhill_mid_soc["predicted_energy_consumption_kwh"] < downhill_mid_soc["gross_energy_consumption_kwh"]
    assert downhill_mid_soc["expected_arrival_soc_percent"] >= downhill_mid_soc["arrival_soc_without_regen_percent"]
    assert downhill_high_soc["regen_intelligence"]["soc_acceptance_factor"] < 0.5
    assert downhill_high_soc["regen_intelligence"]["downhill_recovery_kwh"] < downhill_mid_soc["regen_intelligence"]["downhill_recovery_kwh"]


def test_scenario_e_extreme_weather_thermal_rain_and_traction():
    hot_storm = HazardService.analyze_hazards(
        origin="Salem",
        destination="Coimbatore",
        temperature_c=44.0,
        rainfall_mm_hr=24.0,
        rain_duration_hours=3.0,
        wind_speed_kmh=55.0,
        visibility_km=0.9,
        road_condition="poor",
        use_live_apis=False,
    )
    cold_energy = EnergyService.predict_energy(
        distance_km=100.0,
        current_soc_percent=65.0,
        battery_capacity_kwh=40.5,
        vehicle_efficiency_km_kwh=6.8,
        temperature_c=-5.0,
        rain_level_mm=15.0,
        road_condition="poor",
    )
    dry_regen = EnergyService.predict_energy(
        distance_km=100.0,
        current_soc_percent=65.0,
        battery_capacity_kwh=40.5,
        vehicle_efficiency_km_kwh=6.8,
        elevation_loss_m=400.0,
        rain_level_mm=0.0,
        road_condition="good",
    )
    wet_regen = EnergyService.predict_energy(
        distance_km=100.0,
        current_soc_percent=65.0,
        battery_capacity_kwh=40.5,
        vehicle_efficiency_km_kwh=6.8,
        elevation_loss_m=400.0,
        rain_level_mm=18.0,
        road_condition="poor",
    )

    assert hot_storm["overall_hazard_level"] == "HIGH"
    assert hot_storm["energy_adjustment"]["weather_energy_multiplier"] > 1.2
    assert cold_energy["temperature_warning"] is not None
    assert cold_energy["weather_energy_impact"]["double_counting_prevented"] is True
    assert wet_regen["regen_intelligence"]["total_recovered_kwh"] < dry_regen["regen_intelligence"]["total_recovered_kwh"]


def test_scenario_f_low_battery_below_reserve_and_backup_charger():
    rng = RangeService.estimate_range(
        battery_capacity_kwh=40.5,
        current_soc_percent=14.0,
        vehicle_efficiency_km_kwh=6.8,
        safety_reserve_percent=18.0,
    )
    assert rng["reserve_protection_status"] == "BELOW_SAFETY_RESERVE"
    assert rng["safe_reachable_range_km"] == 0.0

    trip = RouteService.plan_trip(
        TripPlanRequest(
            origin="Salem",
            destination="Coimbatore",
            vehicle_id="v-nexon-ev-max",
            current_soc_percent=16.0,
            safety_reserve_percent=18.0,
        )
    )
    assert trip.safety_reserve_percent == 18.0
    assert trip.primary_route.charging_required is True
    assert trip.primary_route.recommended_charger is not None
    assert len(trip.primary_route.alternative_chargers) >= 1

    stations = ChargingService.load_stations()
    ranked = ChargingService.rank_chargers(
        stations=stations,
        vehicle_model="Tata Nexon EV Max",
        vehicle_connector="CCS2",
        vehicle_max_speed=50.0,
        battery_capacity=40.5,
        current_soc=16.0,
        expected_arrival_soc=6.0,
        safety_reserve=18.0,
    )
    assert len(ranked) >= 2
    assert ranked[0].is_recommended is True


def test_scenario_g_battery_degradation_soh_impact_on_range():
    health = BatteryHealthService.analyze_battery_health(
        vehicle_id="v-nexon-ev-max",
        vehicle_age_months=72.0,
        odometer_km=115000.0,
        fast_charge_ratio_percent=70.0,
        avg_ambient_temp_c=40.0,
        battery_chemistry="NMC",
    )
    degraded_soh = health["estimated_soh_percent"]
    assert 60.0 <= degraded_soh < 95.0

    new_rng = RangeService.estimate_range(
        battery_capacity_kwh=40.5,
        current_soc_percent=70.0,
        vehicle_efficiency_km_kwh=6.8,
        soh_percent=100.0,
        safety_reserve_percent=18.0,
    )
    aged_rng = RangeService.estimate_range(
        battery_capacity_kwh=40.5,
        current_soc_percent=70.0,
        vehicle_efficiency_km_kwh=6.8,
        soh_percent=degraded_soh,
        safety_reserve_percent=18.0,
    )
    assert aged_rng["effective_capacity_kwh"] < new_rng["effective_capacity_kwh"]
    assert aged_rng["personalised_estimated_range_km"] < new_rng["personalised_estimated_range_km"]
    assert aged_rng["safe_reachable_range_km"] < new_rng["safe_reachable_range_km"]
    assert aged_rng["safety_reserve_percent"] == 18.0


def test_scenario_h_aggressive_driving_efficiency_and_recommendations():
    aggr = DrivingBehaviourService.analyze_behaviour(
        input_mode="manual",
        speed_samples_kmh=[55.0, 122.0, 68.0, 128.0, 72.0],
        harsh_acceleration_events_per_100km=15.0,
        harsh_braking_events_per_100km=12.0,
        regen_utilization_percent=30.0,
        idle_time_percent=18.0,
        safety_reserve_percent=18.0,
    )
    assert aggr["efficiency_score"] < 60.0
    assert aggr["efficiency_grade"] in ("C", "D")
    assert aggr["driving_style"] in ("Spirited", "Aggressive")
    assert aggr["personalized_range"]["personalized_range_km"] < aggr["personalized_range"]["baseline_realistic_range_km"]
    assert aggr["personalized_range"]["safety_reserve_percent"] == 18.0
    assert len(aggr["identified_inefficient_patterns"]) >= 4
    assert len(aggr["recommendations"]) >= 4


def test_ai_model_reliability_and_explainability():
    assert FEATURE_COLUMNS == [
        "soc_percent",
        "distance_km",
        "vehicle_efficiency_km_kwh",
        "avg_speed_kmh",
        "traffic_level",
        "temperature_c",
        "rain_level_mm",
        "elevation_gain_m",
        "num_stops",
    ]
    res = predict_energy_consumption(
        soc_percent=62.0,
        distance_km=142.0,
        vehicle_efficiency_km_kwh=6.8,
        avg_speed_kmh=78.0,
        traffic_level=1.15,
        temperature_c=31.0,
        rain_level_mm=0.0,
        elevation_gain_m=180.0,
        num_stops=2,
    )
    assert res["feature_order"] == FEATURE_COLUMNS
    assert res["model_version"]
    assert res["data_provenance"]
    assert res["confidence_limitations"]
    assert len(res["prediction_factors"]) == 4
    assert 10.0 <= res["predicted_energy_kwh"] <= 45.0

    with pytest.raises(ValueError, match="finite"):
        predict_energy_consumption(soc_percent=math.nan, distance_km=50.0)
    with pytest.raises(ValueError, match="finite"):
        detect_anomaly(observed_distance_km=50.0, observed_energy_kwh=math.inf)

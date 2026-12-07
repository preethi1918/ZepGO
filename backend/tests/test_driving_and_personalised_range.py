import pytest
from fastapi.testclient import TestClient

from backend.app.main import app
from backend.app.services.driving_behaviour_service import DrivingBehaviourService
from backend.app.services.range_service import RangeService

client = TestClient(app)


def test_smooth_vs_aggressive_driving_scoring_and_patterns():
    smooth = DrivingBehaviourService.analyze_behaviour(
        input_mode="manual",
        speed_samples_kmh=[68.0, 70.0, 71.0, 69.0, 70.0],
        harsh_acceleration_events_per_100km=0.5,
        harsh_braking_events_per_100km=0.5,
        regen_utilization_percent=88.0,
        idle_time_percent=4.0,
    )
    aggressive = DrivingBehaviourService.analyze_behaviour(
        input_mode="manual",
        speed_samples_kmh=[62.0, 118.0, 75.0, 126.0, 88.0],
        harsh_acceleration_events_per_100km=14.0,
        harsh_braking_events_per_100km=12.0,
        regen_utilization_percent=28.0,
        idle_time_percent=18.0,
    )

    assert smooth["efficiency_score"] >= 88.0
    assert smooth["efficiency_grade"] in ("A+", "A")
    assert smooth["driving_style"] == "Eco Cruiser"
    assert smooth["acceleration_analysis"]["smoothness_percent"] >= 90.0
    assert smooth["speed_pattern_analysis"]["speed_consistency_percent"] >= 90.0

    assert aggressive["efficiency_score"] < 58.0
    assert aggressive["efficiency_grade"] in ("C", "D")
    assert aggressive["driving_style"] in ("Spirited", "Aggressive")
    assert len(aggressive["identified_inefficient_patterns"]) >= 4
    assert (
        aggressive["energy_consumption_metrics"]["driving_consumption_wh_km"]
        > smooth["energy_consumption_metrics"]["driving_consumption_wh_km"]
    )


def test_missing_and_complete_telemetry_provenance():
    partial = DrivingBehaviourService.analyze_behaviour(
        input_mode="telemetry",
        avg_speed_kmh=74.0,
        max_speed_kmh=92.0,
        speed_samples_kmh=None,
        historical_efficiency_km_kwh=None,
    )
    assert partial["is_telemetry_simulated"] is True
    assert partial["telemetry_completeness"] == "partial_fallback"
    assert partial["data_provenance"]["historical_efficiency_used"] is False
    assert "incomplete" in partial["telemetry_notice"].lower()

    complete = DrivingBehaviourService.analyze_behaviour(
        input_mode="telemetry",
        speed_samples_kmh=[68.0, 72.0, 70.0, 71.0],
        historical_efficiency_km_kwh=6.5,
    )
    assert complete["is_telemetry_simulated"] is False
    assert complete["telemetry_completeness"] == "complete"
    assert complete["data_provenance"]["historical_efficiency_used"] is True


@pytest.mark.parametrize(
    "bad_kwargs,api_payload",
    [
        ({"avg_speed_kmh": 2.0}, {"avg_speed_kmh": 2.0}),
        ({"avg_speed_kmh": 95.0, "max_speed_kmh": 70.0}, {"avg_speed_kmh": 95.0, "max_speed_kmh": 70.0}),
        ({"harsh_acceleration_events_per_100km": 150.0}, {"harsh_acceleration_events_per_100km": 150.0}),
        ({"current_soc_percent": 110.0}, {"current_soc_percent": 110.0}),
        ({"soh_percent": 30.0}, {"soh_percent": 30.0}),
    ],
)
def test_invalid_driving_inputs_rejected(bad_kwargs, api_payload):
    with pytest.raises(ValueError):
        DrivingBehaviourService.analyze_behaviour(**bad_kwargs)

    res = client.post("/api/driving-behaviour/analyze", json=api_payload)
    assert res.status_code == 422


def test_battery_health_and_driving_score_impact_on_personalised_range():
    healthy = RangeService.estimate_range(
        battery_capacity_kwh=40.5,
        current_soc_percent=65.0,
        vehicle_efficiency_km_kwh=6.8,
        soh_percent=100.0,
        driving_behaviour_score=94.0,
    )
    aged = RangeService.estimate_range(
        battery_capacity_kwh=40.5,
        current_soc_percent=65.0,
        vehicle_efficiency_km_kwh=6.8,
        soh_percent=84.0,
        driving_behaviour_score=48.0,
    )

    assert healthy["effective_capacity_kwh"] == pytest.approx(40.5, abs=0.01)
    assert aged["effective_capacity_kwh"] < healthy["effective_capacity_kwh"]
    assert healthy["personalised_estimated_range_km"] > healthy["baseline_estimated_range_km"]
    assert healthy["driving_behaviour_range_delta_km"] > 0.0

    assert aged["personalised_estimated_range_km"] < aged["baseline_estimated_range_km"]
    assert aged["driving_behaviour_range_delta_km"] < 0.0
    assert aged["personalised_estimated_range_km"] < healthy["personalised_estimated_range_km"]


def test_temperature_weather_and_explainable_recommendations():
    res = DrivingBehaviourService.analyze_behaviour(
        avg_speed_kmh=105.0,
        max_speed_kmh=128.0,
        harsh_acceleration_events_per_100km=11.0,
        harsh_braking_events_per_100km=9.0,
        regen_utilization_percent=35.0,
        temperature_c=-2.0,
        weather_factor=1.2,
        road_condition="poor",
        soh_percent=91.0,
    )
    recs = {r["id"]: r for r in res["recommendations"]}
    assert "reduce_sudden_acceleration" in recs
    assert "avoid_high_speed_driving" in recs
    assert "use_regen_appropriately" in recs
    assert "consider_battery_temperature" in recs
    assert "reconsider_route_severe_weather" in recs

    for r in recs.values():
        assert r["priority"] in ("HIGH", "MEDIUM", "LOW")
        assert len(r["reason"]) > 10
        assert len(r["expected_benefit"]) > 10
        assert len(r["supporting_input"]) > 3
        assert len(r["data_source"]) > 3


def test_regen_integration_and_18_percent_reserve_preservation():
    normal_soc = RangeService.estimate_range(
        battery_capacity_kwh=40.5,
        current_soc_percent=62.0,
        vehicle_efficiency_km_kwh=6.8,
        elevation_loss_m=400.0,
        regen_level="high",
        safety_reserve_percent=18.0,
    )
    high_soc = RangeService.estimate_range(
        battery_capacity_kwh=40.5,
        current_soc_percent=97.0,
        vehicle_efficiency_km_kwh=6.8,
        elevation_loss_m=400.0,
        regen_level="high",
        safety_reserve_percent=18.0,
    )
    low_soc = RangeService.estimate_range(
        battery_capacity_kwh=40.5,
        current_soc_percent=14.0,
        vehicle_efficiency_km_kwh=6.8,
        safety_reserve_percent=18.0,
    )

    assert normal_soc["safety_reserve_percent"] == 18.0
    assert normal_soc["safe_reachable_range_km"] < normal_soc["personalised_estimated_range_km"]
    assert high_soc["regen_bonus_km"] < normal_soc["regen_bonus_km"]
    assert low_soc["reserve_protection_status"] == "BELOW_SAFETY_RESERVE"
    assert low_soc["safe_reachable_range_km"] == 0.0


def test_no_double_counting_historical_and_weather_impacts():
    baseline = RangeService.estimate_range(
        battery_capacity_kwh=40.5,
        current_soc_percent=65.0,
        vehicle_efficiency_km_kwh=6.8,
        driving_behaviour_score=48.0,
        historical_efficiency_km_kwh=None,
    )
    historical = RangeService.estimate_range(
        battery_capacity_kwh=40.5,
        current_soc_percent=65.0,
        vehicle_efficiency_km_kwh=6.8,
        driving_behaviour_score=48.0,
        historical_efficiency_km_kwh=5.9,
        temperature_c=40.0,
        weather_factor=1.22,
    )

    assert baseline["is_historical_data_available"] is False
    assert baseline["data_mode"] == "baseline_simulation"
    assert historical["is_historical_data_available"] is True
    assert historical["data_mode"] == "historical_calibrated"
    assert historical["impact_breakdown"]["double_counting_prevented"] is True
    assert historical["impact_breakdown"]["historical_driver_overlap_dampened"] is True
    # Dampened driver multiplier sits closer to 1.0 than un-dampened raw multiplier
    assert abs(1.0 - historical["driving_multiplier"]) < abs(1.0 - baseline["driving_multiplier"])
    # Explicit weather_factor > 1.0 must not be multiplied again by thermal factor
    assert historical["impact_breakdown"]["weather_factor_applied"] == 1.22


def test_api_driving_behaviour_and_personalised_range_endpoints():
    drv_res = client.post(
        "/api/driving-behaviour/analyze",
        json={
            "vehicle_id": "v-nexon-ev-max",
            "battery_capacity_kwh": 40.5,
            "current_soc_percent": 64.0,
            "rated_efficiency_km_kwh": 6.8,
            "input_mode": "manual",
            "avg_speed_kmh": 72.0,
            "max_speed_kmh": 92.0,
            "soh_percent": 94.0,
            "temperature_c": 31.0,
            "planned_distance_km": 142.0,
            "safety_reserve_percent": 18.0,
        },
    )
    assert drv_res.status_code == 200
    drv_data = drv_res.json()
    assert drv_data["personalized_range"]["safety_reserve_percent"] == 18.0
    assert drv_data["personalized_range"]["safe_reachable_range_km"] > 0.0
    assert "recommendations" in drv_data and len(drv_data["recommendations"]) >= 1
    assert "energy_consumption_metrics" in drv_data

    rng_res = client.post(
        "/api/range/predict",
        json={
            "battery_capacity_kwh": 40.5,
            "current_soc_percent": 64.0,
            "vehicle_efficiency_km_kwh": 6.8,
            "safety_reserve_percent": 18.0,
            "soh_percent": 94.0,
            "driving_behaviour_score": 86.0,
            "planned_distance_km": 142.0,
        },
    )
    assert rng_res.status_code == 200
    rng_data = rng_res.json()
    assert rng_data["safety_reserve_percent"] == 18.0
    assert rng_data["personalised_estimated_range_km"] >= rng_data["baseline_estimated_range_km"]
    assert rng_data["range_confidence_percent"] >= 70

import pytest
from fastapi.testclient import TestClient
from backend.app.main import app
from backend.app.services.energy_service import EnergyService
from backend.app.services.regen_service import RegenService

client = TestClient(app)


def test_battery_health_prediction_simulated_and_calibrated():
    # Without historical BMS readings -> explicitly marked simulated
    res = client.post(
        "/api/battery-health/analyze",
        json={
            "vehicle_id": "v-nexon-ev-max",
            "vehicle_age_months": 18,
            "odometer_km": 24000,
            "fast_charge_ratio_percent": 35,
            "avg_ambient_temp_c": 34,
            "battery_chemistry": "NMC",
        },
    )
    assert res.status_code == 200
    data = res.json()
    assert 60.0 <= data["estimated_soh_percent"] <= 100.0
    assert data["is_simulated"] is True
    assert "simulation" in data["data_lineage_notice"].lower() or "illustrative" in data["data_lineage_notice"].lower()
    assert data["cycle_tracking"]["cycle_data_source"] == "estimated_from_odometer"
    assert len(data["long_term_projection"]) == 5
    assert data["temperature_impact"]["thermal_risk_band"] in [
        "Optimal",
        "Warm Climate Stress",
        "Severe Heat Stress",
        "Cool Operating Band",
        "Cold Soak Risk",
    ]

    # With BMS readings and explicit cycle count -> calibrated
    res_cal = client.post(
        "/api/battery-health/analyze",
        json={
            "vehicle_id": "v-nexon-ev-max",
            "charge_cycles": 140,
            "historical_soh_readings": [98.5, 97.2],
        },
    )
    assert res_cal.status_code == 200
    cal = res_cal.json()
    assert cal["is_simulated"] is False
    assert cal["cycle_tracking"]["cycle_data_source"] == "bms_telemetry"

    # Summary GET endpoint
    summary = client.get("/api/battery-health/summary/v-nexon-ev-max")
    assert summary.status_code == 200
    assert summary.json()["vehicle_id"] == "v-nexon-ev-max"


def test_regenerative_braking_no_double_counting_and_soc_taper():
    # Direct EnergyService check: gross - recovered == net (never subtracted twice)
    res_with_regen = EnergyService.predict_energy(
        distance_km=142.0,
        current_soc_percent=62.0,
        battery_capacity_kwh=40.5,
        vehicle_efficiency_km_kwh=6.8,
        elevation_gain_m=180.0,
        elevation_loss_m=240.0,
        include_regen=True,
        num_stops=4,
    )
    regen = res_with_regen["regen_intelligence"]
    assert regen["double_counting_prevented"] is True
    assert regen["total_recovered_kwh"] > 0
    assert regen["downhill_recovery_kwh"] > 0
    assert res_with_regen["predicted_energy_consumption_kwh"] == regen["net_energy_kwh"]
    assert regen["net_energy_kwh"] == pytest.approx(
        max(0.5, regen["gross_energy_kwh"] - regen["total_recovered_kwh"]), abs=0.02
    )
    assert regen["arrival_soc_with_regen_percent"] >= regen["arrival_soc_without_regen_percent"]

    # High SOC (97%) must taper regen acceptance
    high_soc_regen = RegenService.estimate_recovery(
        gross_energy_kwh=20.0,
        distance_km=100.0,
        current_soc_percent=97.0,
        battery_capacity_kwh=40.5,
        vehicle_efficiency_km_kwh=6.8,
        elevation_loss_m=300.0,
    )
    normal_soc_regen = RegenService.estimate_recovery(
        gross_energy_kwh=20.0,
        distance_km=100.0,
        current_soc_percent=60.0,
        battery_capacity_kwh=40.5,
        vehicle_efficiency_km_kwh=6.8,
        elevation_loss_m=300.0,
    )
    assert high_soc_regen["total_recovered_kwh"] < normal_soc_regen["total_recovered_kwh"]

    # Endpoint test
    api_res = client.post(
        "/api/regen/analyze",
        json={
            "distance_km": 142.0,
            "current_soc_percent": 62.0,
            "battery_capacity_kwh": 40.5,
            "vehicle_efficiency_km_kwh": 6.8,
            "elevation_gain_m": 180.0,
            "elevation_loss_m": 160.0,
            "regen_level": "high",
        },
    )
    assert api_res.status_code == 200
    payload = api_res.json()
    assert payload["net_energy_kwh"] < payload["gross_energy_kwh"]
    assert payload["regen_intelligence"]["recovered_range_km"] > 0


def test_predictive_maintenance_diagnostics():
    # Normal baseline without optional sensors: must NOT invent mechanical faults
    normal_res = client.post(
        "/api/maintenance/diagnose",
        json={
            "vehicle_id": "v-nexon-ev-max",
            "observed_distance_km": 140.0,
            "observed_energy_kwh": 20.5,
            "expected_efficiency_km_kwh": 6.8,
        },
    )
    assert normal_res.status_code == 200
    normal_data = normal_res.json()
    assert normal_data["overall_status"] == "NORMAL"
    assert len(normal_data["missing_sensors"]) >= 4
    assert normal_data["warnings"] == []

    # Abnormal consumption + measured low tyre pressure + high cell delta -> concrete warnings
    warn_res = client.post(
        "/api/maintenance/diagnose",
        json={
            "vehicle_id": "v-nexon-ev-max",
            "observed_distance_km": 60.0,
            "observed_energy_kwh": 24.0,
            "expected_efficiency_km_kwh": 6.8,
            "tire_pressure_psi": 24.5,
            "cell_voltage_delta_mv": 72.0,
            "battery_temp_c": 48.0,
            "ambient_temp_c": 30.0,
        },
    )
    assert warn_res.status_code == 200
    warn_data = warn_res.json()
    assert warn_data["overall_status"] in ["MAINTENANCE_WARNING", "URGENT_INSPECTION"]
    codes = {w["code"] for w in warn_data["warnings"]}
    assert "ENERGY_CONSUMPTION_ANOMALY" in codes
    assert "LOW_TYRE_PRESSURE" in codes
    assert "BMS_CELL_IMBALANCE" in codes
    assert "BATTERY_THERMAL_ANOMALY" in codes


def test_weather_and_road_hazards_intelligence():
    # Heavy rainfall + extreme heat + poor road (manual mode without live API keys)
    res = client.post(
        "/api/hazards/analyze",
        json={
            "origin": "Salem",
            "destination": "Coimbatore",
            "temperature_c": 42.0,
            "rainfall_mm_hr": 22.0,
            "wind_speed_kmh": 48.0,
            "visibility_km": 1.1,
            "road_condition": "poor",
            "base_energy_kwh": 20.8,
            "use_live_apis": False,
        },
    )
    assert res.status_code == 200
    data = res.json()
    assert data["overall_hazard_level"] == "HIGH"
    alert_types = {a["type"] for a in data["alerts"]}
    assert "HEAVY_RAINFALL" in alert_types
    assert "EXTREME_HEAT" in alert_types
    assert "FLOOD_PRONE_CORRIDOR" in alert_types
    assert "UNSAFE_ROAD_CONDITION" in alert_types
    assert data["energy_adjustment"]["weather_energy_multiplier"] > 1.15
    assert data["energy_adjustment"]["adjusted_energy_kwh"] > 20.8
    assert data["alternative_route_suggestion"] is not None
    assert data["data_sources"]["is_live_weather"] is False


def test_driving_behaviour_analysis():
    eco_res = client.post(
        "/api/driving-behaviour/analyze",
        json={
            "vehicle_id": "v-nexon-ev-max",
            "battery_capacity_kwh": 40.5,
            "current_soc_percent": 62.0,
            "rated_efficiency_km_kwh": 6.8,
            "input_mode": "manual",
            "avg_speed_kmh": 68.0,
            "max_speed_kmh": 78.0,
            "harsh_acceleration_events_per_100km": 1.0,
            "harsh_braking_events_per_100km": 1.0,
            "regen_utilization_percent": 82.0,
            "idle_time_percent": 4.0,
        },
    )
    assert eco_res.status_code == 200
    eco = eco_res.json()
    assert eco["is_telemetry_simulated"] is True
    assert eco["efficiency_score"] >= 85.0
    assert eco["personalized_range"]["range_multiplier"] >= 1.0

    aggr_res = client.post(
        "/api/driving-behaviour/analyze",
        json={
            "vehicle_id": "v-nexon-ev-max",
            "battery_capacity_kwh": 40.5,
            "current_soc_percent": 62.0,
            "rated_efficiency_km_kwh": 6.8,
            "input_mode": "demo",
            "avg_speed_kmh": 112.0,
            "max_speed_kmh": 138.0,
            "harsh_acceleration_events_per_100km": 14.0,
            "harsh_braking_events_per_100km": 12.0,
            "regen_utilization_percent": 32.0,
            "idle_time_percent": 18.0,
        },
    )
    assert aggr_res.status_code == 200
    aggr = aggr_res.json()
    assert aggr["efficiency_score"] < eco["efficiency_score"]
    assert aggr["personalized_range"]["personalized_range_km"] < eco["personalized_range"]["personalized_range_km"]
    assert len(aggr["insights"]) >= 2


def test_input_validation_rejects_invalid_payloads():
    # Out-of-bounds SOC (> 100)
    r1 = client.post("/api/driving-behaviour/analyze", json={"current_soc_percent": 150.0})
    assert r1.status_code == 422

    # Non-positive distance
    r2 = client.post(
        "/api/maintenance/diagnose",
        json={"observed_distance_km": -5.0, "observed_energy_kwh": 10.0},
    )
    assert r2.status_code == 422

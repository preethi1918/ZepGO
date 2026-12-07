import pytest
from fastapi.testclient import TestClient
from backend.app.main import app
from backend.app.services.range_service import RangeService
from backend.app.services.energy_service import EnergyService
from backend.app.ml.predict import predict_energy_consumption

client = TestClient(app)


def test_invalid_battery_percentages_range_and_energy():
    with pytest.raises(ValueError, match="current_soc_percent"):
        RangeService.estimate_range(
            battery_capacity_kwh=40.5,
            current_soc_percent=110.0,
            vehicle_efficiency_km_kwh=6.8,
        )

    with pytest.raises(ValueError, match="current_soc_percent"):
        EnergyService.predict_energy(
            distance_km=100.0,
            current_soc_percent=-5.0,
            battery_capacity_kwh=40.5,
            vehicle_efficiency_km_kwh=6.8,
        )

    r_range = client.post("/api/range/predict", json={"current_soc_percent": -10.0})
    assert r_range.status_code == 422
    r_energy = client.post("/api/energy/predict", json={"current_soc_percent": 105.0})
    assert r_energy.status_code == 422


def test_zero_and_negative_efficiency_rejected():
    with pytest.raises(ValueError, match="vehicle_efficiency_km_kwh"):
        RangeService.estimate_range(
            battery_capacity_kwh=40.5,
            current_soc_percent=62.0,
            vehicle_efficiency_km_kwh=0.0,
        )

    with pytest.raises(ValueError, match="vehicle_efficiency_km_kwh"):
        predict_energy_consumption(
            soc_percent=62.0,
            distance_km=50.0,
            vehicle_efficiency_km_kwh=-4.0,
        )

    r_zero = client.post("/api/range/predict", json={"vehicle_efficiency_km_kwh": 0.0})
    assert r_zero.status_code == 422
    r_neg = client.post("/api/energy/predict", json={"vehicle_efficiency_km_kwh": -3.2})
    assert r_neg.status_code == 422


def test_extreme_temperature_range_and_energy_impact():
    optimal_range = RangeService.estimate_range(
        battery_capacity_kwh=40.5,
        current_soc_percent=62.0,
        vehicle_efficiency_km_kwh=6.8,
        temperature_c=25.0,
    )
    cold_range = RangeService.estimate_range(
        battery_capacity_kwh=40.5,
        current_soc_percent=62.0,
        vehicle_efficiency_km_kwh=6.8,
        temperature_c=0.0,
    )
    hot_energy = EnergyService.predict_energy(
        distance_km=142.0,
        current_soc_percent=62.0,
        battery_capacity_kwh=40.5,
        vehicle_efficiency_km_kwh=6.8,
        temperature_c=44.0,
    )
    assert cold_range["estimated_realistic_range_km"] < optimal_range["estimated_realistic_range_km"]
    assert cold_range["temperature_impact"]["band"] == "Cold Soak Penalty"
    assert hot_energy["temperature_warning"] is not None


def test_high_soc_regenerative_braking_taper_and_no_double_counting():
    high_soc = EnergyService.predict_energy(
        distance_km=100.0,
        current_soc_percent=98.0,
        battery_capacity_kwh=40.5,
        vehicle_efficiency_km_kwh=6.8,
        elevation_loss_m=300.0,
        include_regen=True,
    )
    mid_soc = EnergyService.predict_energy(
        distance_km=100.0,
        current_soc_percent=60.0,
        battery_capacity_kwh=40.5,
        vehicle_efficiency_km_kwh=6.8,
        elevation_loss_m=300.0,
        include_regen=True,
    )
    assert high_soc["regen_intelligence"]["soc_acceptance_factor"] == 0.15
    assert high_soc["regen_intelligence"]["total_recovered_kwh"] < mid_soc["regen_intelligence"]["total_recovered_kwh"]
    # Single-pass net energy check
    assert mid_soc["predicted_energy_consumption_kwh"] == pytest.approx(
        max(0.5, mid_soc["gross_energy_consumption_kwh"] - mid_soc["regen_intelligence"]["total_recovered_kwh"]),
        abs=0.02,
    )


def test_low_battery_and_safety_reserve_protection():
    # Low battery: 12% SOC on 220 km trip -> clamped 0.0% arrival SOC, deficit > 0, CHARGING_REQUIRED
    low_res = client.post(
        "/api/energy/predict",
        json={
            "distance_km": 220.0,
            "current_soc_percent": 12.0,
            "battery_capacity_kwh": 40.5,
            "vehicle_efficiency_km_kwh": 6.8,
            "safety_reserve_percent": 18.0,
        },
    )
    assert low_res.status_code == 200
    low_data = low_res.json()
    assert low_data["expected_arrival_soc_percent"] == 0.0
    assert low_data["energy_deficit_kwh"] > 0.0
    assert low_data["is_reachable_without_charging"] is False
    assert low_data["charging_decision"] == "CHARGING_REQUIRED"
    assert low_data["charging_required"] is True

    # Safety reserve protection in RangeService (default 18%)
    safe_r = RangeService.estimate_range(
        battery_capacity_kwh=40.5,
        current_soc_percent=62.0,
        vehicle_efficiency_km_kwh=6.8,
    )
    assert safe_r["safety_reserve_percent"] == 18.0
    assert safe_r["reserve_protection_status"] == "SAFE_ABOVE_RESERVE"
    assert safe_r["safe_reachable_range_km"] < safe_r["estimated_realistic_range_km"]

    below_r = RangeService.estimate_range(
        battery_capacity_kwh=40.5,
        current_soc_percent=14.0,
        vehicle_efficiency_km_kwh=6.8,
        safety_reserve_percent=18.0,
    )
    assert below_r["reserve_protection_status"] == "BELOW_SAFETY_RESERVE"
    assert below_r["usable_energy_above_reserve_kwh"] == 0.0


def test_short_trip_energy_edge_case():
    short = predict_energy_consumption(
        soc_percent=70.0,
        distance_km=2.0,
        vehicle_efficiency_km_kwh=6.8,
    )
    assert short["predicted_energy_kwh"] < 1.0

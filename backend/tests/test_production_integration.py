from fastapi.testclient import TestClient

import backend.app.main as main_module
from backend.app.main import app

client = TestClient(app)


def test_health_and_readiness_endpoints_and_security_headers():
    health = client.get("/health")
    assert health.status_code == 200
    hdata = health.json()
    assert hdata["status"] == "healthy"
    assert hdata["safety_reserve_default_percent"] == 18.0
    assert health.headers["X-Content-Type-Options"] == "nosniff"
    assert health.headers["X-Frame-Options"] == "SAMEORIGIN"
    assert "X-Request-ID" in health.headers
    assert "X-Process-Time-Ms" in health.headers

    ready = client.get("/ready")
    assert ready.status_code == 200
    rdata = ready.json()
    assert rdata["status"] == "ready"
    assert all(rdata["data_stores"].values())
    assert rdata["ml_models"]["xgboost_energy_predictor"] is True


def test_unknown_api_route_returns_404_json_and_cors_allowlist():
    not_found = client.get("/api/does-not-exist")
    assert not_found.status_code == 404
    assert not_found.json()["error_code"] == "NOT_FOUND"

    allowed_cors = client.get("/health", headers={"Origin": "http://localhost:5173"})
    assert allowed_cors.headers.get("access-control-allow-origin") == "http://localhost:5173"

    blocked_cors = client.get("/health", headers={"Origin": "https://evil.example.com"})
    assert "access-control-allow-origin" not in blocked_cors.headers


def test_validation_error_format_and_rate_limiter_protection(monkeypatch):
    bad_bms = client.post(
        "/api/battery-health/analyze",
        json={"historical_soh_readings": [95.0, 120.0]},
    )
    assert bad_bms.status_code == 422
    assert bad_bms.json()["error_code"] == "VALIDATION_ERROR"

    # Tighten temporary bucket cleanly via monkeypatch to verify 429 response
    main_module._rate_buckets.clear()
    monkeypatch.setattr(main_module, "RATE_LIMIT_RPM", 3)
    for _ in range(3):
        assert client.get("/api/vehicles").status_code == 200
    limited = client.get("/api/vehicles")
    assert limited.status_code == 429
    assert limited.json()["error_code"] == "RATE_LIMIT_EXCEEDED"
    main_module._rate_buckets.clear()


def test_end_to_end_frontend_api_contract_workflows():
    vehicles = client.get("/api/vehicles")
    assert vehicles.status_code == 200
    veh_id = vehicles.json()[0]["id"]

    plan = client.post(
        "/api/trip/plan",
        json={
            "origin": "Salem",
            "destination": "Coimbatore",
            "vehicle_id": veh_id,
            "current_soc_percent": 62.0,
            "safety_reserve_percent": 18.0,
            "traffic_factor": 1.15,
            "weather_factor": 1.0,
            "ac_enabled": True,
        },
    )
    assert plan.status_code == 200
    plan_data = plan.json()
    assert plan_data["safety_reserve_percent"] == 18.0
    assert "primary_route" in plan_data
    assert "safety_score" in plan_data["primary_route"]

    energy = client.post(
        "/api/energy/predict",
        json={
            "distance_km": 142.0,
            "current_soc_percent": 62.0,
            "battery_capacity_kwh": 40.5,
            "vehicle_efficiency_km_kwh": 6.8,
            "avg_speed_kmh": 78.0,
            "traffic_factor": 1.15,
            "weather_factor": 1.0,
            "elevation_gain_m": 180.0,
            "temperature_c": 32.0,
            "ac_enabled": True,
            "include_regen": True,
            "safety_reserve_percent": 18.0,
        },
    )
    assert energy.status_code == 200
    edata = energy.json()
    assert "model_explainability" in edata
    assert "weather_energy_impact" in edata
    assert "regen_intelligence" in edata

    regen = client.post(
        "/api/regen/analyze",
        json={
            "distance_km": 142.0,
            "current_soc_percent": 62.0,
            "battery_capacity_kwh": 40.5,
            "vehicle_efficiency_km_kwh": 6.8,
            "elevation_gain_m": 180.0,
            "elevation_loss_m": 140.0,
            "avg_speed_kmh": 72.0,
            "traffic_factor": 1.1,
            "num_stops": 3,
            "regen_level": "standard",
            "temperature_c": 29.0,
            "ac_enabled": True,
        },
    )
    assert regen.status_code == 200
    assert "regen_intelligence" in regen.json()

    maint = client.post(
        "/api/maintenance/diagnose",
        json={"vehicle_id": veh_id, "observed_distance_km": 142.0, "observed_energy_kwh": 21.0},
    )
    assert maint.status_code == 200
    assert maint.json()["overall_status"] in ("NORMAL", "MAINTENANCE_WARNING", "URGENT_INSPECTION")

    hazards = client.post(
        "/api/hazards/analyze",
        json={"origin": "Salem", "destination": "Coimbatore", "use_live_apis": False},
    )
    assert hazards.status_code == 200
    assert "overall_safety_score" in hazards.json()

    driving = client.post(
        "/api/driving-behaviour/analyze",
        json={"vehicle_id": veh_id, "safety_reserve_percent": 18.0},
    )
    assert driving.status_code == 200
    assert "recommendations" in driving.json()


def test_vercel_asgi_entrypoint_and_serverless_storage_fallback(monkeypatch):
    from api.index import app as vercel_app
    from backend.app.routes import vehicles as vehicles_route

    assert vercel_app is app

    # Simulate read-only bundle filesystem; save must fall back cleanly without crashing
    def raise_readonly(*args, **kwargs):
        raise OSError("Read-only file system")

    original_open = open

    def guarded_open(file, mode="r", *args, **kwargs):
        if str(file) == vehicles_route.VEHICLES_FILE and "w" in mode:
            raise_readonly()
        return original_open(file, mode, *args, **kwargs)

    monkeypatch.setattr("builtins.open", guarded_open)
    sample = vehicles_route.load_vehicles_from_file()
    mode_used = vehicles_route.save_vehicles_to_file(sample)
    assert mode_used in ("ephemeral_tmp_file", "ephemeral_memory")


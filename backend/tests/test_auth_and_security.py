import uuid

from fastapi.testclient import TestClient

import backend.app.main as main_module
from backend.app.core.security import verify_firebase_id_token
from backend.app.main import app

client = TestClient(app)


def _unique_email(prefix: str = "driver") -> str:
    return f"{prefix}-{uuid.uuid4().hex[:8]}@zepgo-test.in"


def test_register_login_and_me_protected_workflow():
    main_module._rate_buckets.clear()
    email = _unique_email("reg")

    # 1. Missing token rejected with HTTP 401
    unauth = client.get("/api/auth/me")
    assert unauth.status_code == 401

    # 2. Invalid email rejected with HTTP 422
    bad_email = client.post(
        "/api/auth/register",
        json={"name": "Bad User", "email": "not-an-email", "password": "password123"},
    )
    assert bad_email.status_code == 422

    # 3. Short password rejected with HTTP 422
    short_pw = client.post(
        "/api/auth/register",
        json={"name": "Short PW", "email": email, "password": "123"},
    )
    assert short_pw.status_code == 422

    # 4. Valid registration creates user and returns signed JWT
    reg = client.post(
        "/api/auth/register",
        json={"name": "Ananya EV", "email": email, "password": "securePassword9"},
    )
    assert reg.status_code == 200
    reg_data = reg.json()
    assert reg_data["token_type"] == "bearer"
    assert reg_data["token"]
    assert reg_data["user"]["email"] == email
    assert "password_hash" not in reg_data["user"]

    # 5. Duplicate registration returns HTTP 409
    dup = client.post(
        "/api/auth/register",
        json={"name": "Ananya EV", "email": email, "password": "securePassword9"},
    )
    assert dup.status_code == 409

    # 6. Wrong password rejected with HTTP 401
    wrong_pw = client.post(
        "/api/auth/login",
        json={"email": email, "password": "wrong-password"},
    )
    assert wrong_pw.status_code == 401

    # 7. Valid login succeeds and returns fresh token
    login = client.post(
        "/api/auth/login",
        json={"email": email, "password": "securePassword9"},
    )
    assert login.status_code == 200
    token = login.json()["token"]

    # 8. Authenticated /api/auth/me returns safe user profile without password_hash
    me = client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert me.status_code == 200
    me_data = me.json()
    assert me_data["email"] == email
    assert me_data["name"] == "Ananya EV"
    assert "password_hash" not in me_data
    assert me_data["preferences"]["safety_reserve_percent"] == 18.0

    # 9. Authenticated PUT /api/auth/me updates profile fields cleanly
    upd = client.put(
        "/api/auth/me",
        headers={"Authorization": f"Bearer {token}"},
        json={"name": "Ananya Updated", "active_vehicle_id": "v-mg-zs-ev"},
    )
    assert upd.status_code == 200
    assert upd.json()["name"] == "Ananya Updated"
    assert upd.json()["active_vehicle_id"] == "v-mg-zs-ev"

    # 10. Tampered token rejected with HTTP 401
    tampered = client.get(
        "/api/auth/me",
        headers={"Authorization": f"Bearer {token}tampered"},
    )
    assert tampered.status_code == 401


def test_seeded_demo_account_login():
    main_module._rate_buckets.clear()
    login = client.post(
        "/api/auth/login",
        json={"email": "preethi@zepgo.in", "password": "password123"},
    )
    assert login.status_code == 200
    data = login.json()
    assert data["user"]["id"] == "usr-preethi"
    assert "password_hash" not in data["user"]


def test_firebase_verification_returns_none_when_unconfigured():
    assert verify_firebase_id_token("fake-firebase-token") is None

from datetime import datetime, timezone
import time
import uuid
from typing import Any, Dict, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from ..core.config import settings
from ..core.security import (
    create_access_token,
    get_current_user,
    hash_password,
    verify_firebase_id_token,
    verify_password,
)
from ..database.store import db
from ..models.user import UserLogin, UserProfileUpdate, UserRegister
from .user_workspace import list_ui_vehicles_for_user

router = APIRouter(prefix="/api/auth", tags=["Authentication"])
_RESET_CODES: Dict[str, Dict[str, Any]] = {}


def _safe_user_payload(record: Dict[str, Any]) -> Dict[str, Any]:
    return {k: v for k, v in record.items() if k != "password_hash"}


@router.post("/register")
def register(payload: UserRegister):
    email = payload.email.lower().strip()
    if "@" not in email or "." not in email.split("@")[-1]:
        raise HTTPException(status_code=422, detail="Please provide a valid email address.")

    existing = db.get_user_auth_record(email)
    if existing:
        raise HTTPException(status_code=409, detail="An account with this email already exists.")

    user_id = f"usr-{uuid.uuid4().hex[:10]}"
    pw_hash = hash_password(payload.password)
    active_vid = payload.vehicle_id or "v-nexon-ev-max"
    user_data = db.create_user(
        user_id=user_id,
        name=payload.name,
        email=email,
        password_hash=pw_hash,
        phone=payload.phone,
        active_vehicle_id=active_vid,
        auth_provider="local",
    )
    if payload.initialVehicle:
        init_v = payload.initialVehicle
        custom_vid = f"v-{uuid.uuid4().hex[:6]}"
        eff_raw = float(init_v.get("efficiency", 150))
        km_kwh = round(1000.0 / eff_raw, 2) if eff_raw > 30 else round(eff_raw, 2)
        db.create_vehicle(
            {
                "id": custom_vid,
                "brand": init_v.get("brand", "Tata"),
                "model": init_v.get("model", "Nexon EV Max"),
                "battery_capacity": float(init_v.get("batteryCapacity", 40.5)),
                "vehicle_efficiency": km_kwh,
                "charging_connector": init_v.get("connectorType", "CCS2"),
                "max_charging_speed": float(init_v.get("maxChargingSpeed", 50.0)),
                "default_soc": float(init_v.get("soc", 75.0)),
            },
            owner_id=user_id,
        )
        user_data = db.update_user_profile(user_id=user_id, active_vehicle_id=custom_vid) or user_data
        active_vid = custom_vid

    token = create_access_token(
        subject=user_data["id"],
        email=user_data["email"],
        name=user_data["name"],
        role=user_data["role"],
    )
    return {
        "status": "success",
        "message": "Account created successfully",
        "token_type": "bearer",
        "token": token,
        "user": user_data,
        "vehicles": list_ui_vehicles_for_user(user_id, active_vid),
    }


@router.post("/login")
def login(payload: UserLogin):
    email = payload.email.lower().strip()

    # Optional Firebase ID token exchange when Firebase Admin is configured
    if payload.firebase_id_token:
        fb_claims = verify_firebase_id_token(payload.firebase_id_token)
        if not fb_claims:
            raise HTTPException(status_code=401, detail="Invalid Firebase ID token.")
        fb_email = (fb_claims.get("email") or email).lower().strip()
        record = db.get_user_auth_record(fb_email)
        if not record:
            safe_user = db.create_user(
                user_id=fb_claims["sub"],
                name=fb_claims.get("name", "Driver"),
                email=fb_email,
                password_hash=hash_password(uuid.uuid4().hex),
                auth_provider="firebase",
            )
        else:
            safe_user = _safe_user_payload(record)
        token = create_access_token(
            subject=safe_user["id"],
            email=safe_user["email"],
            name=safe_user["name"],
            role=safe_user["role"],
        )
        return {
            "status": "success",
            "message": "Login successful",
            "token_type": "bearer",
            "token": token,
            "user": safe_user,
        }

    record = db.get_user_auth_record(email)
    if not record or not verify_password(payload.password, record.get("password_hash", "")):
        raise HTTPException(status_code=401, detail="Invalid email or password.")

    safe_user = _safe_user_payload(record)
    token = create_access_token(
        subject=safe_user["id"],
        email=safe_user["email"],
        name=safe_user["name"],
        role=safe_user["role"],
    )
    return {
        "status": "success",
        "message": "Login successful",
        "token_type": "bearer",
        "token": token,
        "user": safe_user,
    }


@router.get("/me")
def get_me(current_user: Dict[str, Any] = Depends(get_current_user)):
    user = db.get_user_by_id(current_user["sub"])
    if not user:
        raise HTTPException(status_code=404, detail="Authenticated user profile not found.")
    return {**user, "user": user}


@router.put("/me")
@router.patch("/profile")
@router.put("/profile")
def update_me(payload: UserProfileUpdate, current_user: Dict[str, Any] = Depends(get_current_user)):
    user_id = current_user["sub"]
    updated = db.update_user_profile(
        user_id=user_id,
        name=payload.name,
        phone=payload.phone,
        active_vehicle_id=payload.active_vehicle_id,
    )
    if not updated:
        raise HTTPException(status_code=404, detail="User not found.")
    if payload.preferences is not None:
        db.update_user_settings(user_id, payload.preferences.model_dump())
        updated = db.get_user_by_id(user_id)
    return {**updated, "user": updated}


class ForgotPasswordRequest(BaseModel):
    email: str = Field(..., min_length=3)


class ResetPasswordRequest(BaseModel):
    email: str = Field(..., min_length=3)
    code: str = Field(..., min_length=4, max_length=12)
    newPassword: str = Field(..., min_length=6, max_length=128)


@router.post("/logout")
def logout():
    return {"status": "success", "message": "Signed out cleanly", "timestamp": datetime.now(timezone.utc).isoformat()}


@router.post("/forgot-password")
def forgot_password(payload: ForgotPasswordRequest):
    email = payload.email.lower().strip()
    record = db.get_user_auth_record(email)
    if not record:
        return {"status": "accepted", "message": "If an account exists for that email, a reset code has been generated."}
    code = f"{uuid.uuid4().int % 900000 + 100000}"
    _RESET_CODES[email] = {"code": code, "expires_at": time.time() + 600.0}
    res: Dict[str, Any] = {
        "status": "accepted",
        "message": "Verification code prepared.",
    }
    if settings.env != "production":
        res["verification_code_local_preview"] = code
    return res


@router.post("/reset-password")
def reset_password(payload: ResetPasswordRequest):
    email = payload.email.lower().strip()
    entry = _RESET_CODES.get(email)
    if not entry or entry["expires_at"] < time.time() or entry["code"] != payload.code.strip():
        raise HTTPException(status_code=400, detail="Invalid or expired verification code.")
    db.update_user_password(email, hash_password(payload.newPassword))
    _RESET_CODES.pop(email, None)
    return {"status": "success", "message": "Password updated successfully."}

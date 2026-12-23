import uuid
from typing import Any, Dict

from fastapi import APIRouter, Depends, HTTPException

from ..core.security import (
    create_access_token,
    get_current_user,
    hash_password,
    verify_firebase_id_token,
    verify_password,
)
from ..database.store import db
from ..models.user import UserLogin, UserProfileUpdate, UserRegister

router = APIRouter(prefix="/api/auth", tags=["Authentication"])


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
    user_data = db.create_user(
        user_id=user_id,
        name=payload.name,
        email=email,
        password_hash=pw_hash,
        phone=payload.phone,
        active_vehicle_id=payload.vehicle_id or "v-nexon-ev-max",
        auth_provider="local",
    )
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
    return user


@router.put("/me")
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
    return updated

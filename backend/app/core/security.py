import base64
import hashlib
import hmac
import json
import logging
import os
import secrets
import time
from typing import Any, Dict, Optional

from fastapi import Depends, HTTPException, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from .config import settings

logger = logging.getLogger("zepgo.security")

_bearer_scheme = HTTPBearer(auto_error=False)
_PBKDF2_ITERATIONS = 120_000


def hash_password(password: str) -> str:
    """Hashes a plain-text password with a random 16-byte salt using PBKDF2-HMAC-SHA256."""
    if not password or len(password) < 4:
        raise ValueError("Password must be at least 4 characters.")
    salt = secrets.token_hex(16)
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), _PBKDF2_ITERATIONS)
    return f"pbkdf2_sha256${_PBKDF2_ITERATIONS}${salt}${dk.hex()}"


def verify_password(password: str, stored_hash: str) -> bool:
    """Verifies a plain-text password against a stored PBKDF2-HMAC-SHA256 hash."""
    if not password or not stored_hash:
        return False
    try:
        algo, iter_str, salt, expected_hex = stored_hash.split("$", 3)
        if algo != "pbkdf2_sha256":
            return False
        dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), int(iter_str))
        return hmac.compare_digest(dk.hex(), expected_hex)
    except Exception:
        return False


def _b64url_encode(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


def _b64url_decode(encoded: str) -> bytes:
    padding = "=" * ((4 - len(encoded) % 4) % 4)
    return base64.urlsafe_b64decode(encoded + padding)


def create_access_token(
    subject: str,
    email: str,
    name: str,
    role: str = "driver",
    expires_minutes: Optional[int] = None,
) -> str:
    """Creates a signed RFC 7519 HS256 JWT bearer token."""
    ttl_min = expires_minutes if expires_minutes is not None else settings.access_token_expire_minutes
    now = int(time.time())
    header = {"alg": "HS256", "typ": "JWT"}
    payload = {
        "sub": subject,
        "email": email,
        "name": name,
        "role": role,
        "iat": now,
        "exp": now + (ttl_min * 60),
    }
    signing_input = f"{_b64url_encode(json.dumps(header, separators=(',', ':')).encode('utf-8'))}.{_b64url_encode(json.dumps(payload, separators=(',', ':')).encode('utf-8'))}"
    sig = hmac.new(settings.secret_key.encode("utf-8"), signing_input.encode("utf-8"), hashlib.sha256).digest()
    return f"{signing_input}.{_b64url_encode(sig)}"


def verify_firebase_id_token(id_token: str) -> Optional[Dict[str, Any]]:
    """
    Verifies a Firebase ID token if Firebase Admin SDK and credentials are configured.
    Returns None cleanly when Firebase is not configured.
    """
    if not settings.is_firebase_configured():
        return None
    try:
        import firebase_admin  # type: ignore
        from firebase_admin import auth as fb_auth, credentials  # type: ignore

        if not firebase_admin._apps:
            if settings.firebase_credentials_json.strip().startswith("{"):
                cred = credentials.Certificate(json.loads(settings.firebase_credentials_json))
            else:
                cred = credentials.ApplicationDefault()
            firebase_admin.initialize_app(cred)
        decoded = fb_auth.verify_id_token(id_token)
        return {
            "sub": decoded.get("uid"),
            "email": decoded.get("email", ""),
            "name": decoded.get("name") or decoded.get("email", "Driver").split("@")[0],
            "role": "driver",
            "provider": "firebase",
        }
    except Exception as exc:
        logger.warning("Firebase ID token verification failed: %s", exc)
        return None


def decode_access_token(token: str) -> Dict[str, Any]:
    """Verifies HS256 JWT signature & expiration, with optional Firebase ID token fallback."""
    if not token or token.count(".") != 2:
        raise HTTPException(status_code=401, detail="Invalid authentication token format.")

    try:
        header_b64, payload_b64, sig_b64 = token.split(".")
        signing_input = f"{header_b64}.{payload_b64}"
        expected_sig = hmac.new(
            settings.secret_key.encode("utf-8"),
            signing_input.encode("utf-8"),
            hashlib.sha256,
        ).digest()
        provided_sig = _b64url_decode(sig_b64)
        if not hmac.compare_digest(expected_sig, provided_sig):
            fb_claims = verify_firebase_id_token(token)
            if fb_claims:
                return fb_claims
            raise HTTPException(status_code=401, detail="Invalid or tampered authentication token.")

        payload = json.loads(_b64url_decode(payload_b64).decode("utf-8"))
        if int(payload.get("exp", 0)) < int(time.time()):
            raise HTTPException(status_code=401, detail="Authentication token has expired.")
        if not payload.get("sub"):
            raise HTTPException(status_code=401, detail="Authentication token missing subject.")
        return payload
    except HTTPException:
        raise
    except Exception as exc:
        logger.warning("Token decode failure: %s", exc)
        raise HTTPException(status_code=401, detail="Could not validate credentials.") from exc


def get_optional_current_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(_bearer_scheme),
) -> Optional[Dict[str, Any]]:
    """
    Returns decoded user claims if an Authorization Bearer token is provided;
    returns None if anonymous; raises 401 if a malformed/expired Bearer token is sent.
    """
    if credentials is None:
        return None
    return decode_access_token(credentials.credentials)


def get_current_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(_bearer_scheme),
) -> Dict[str, Any]:
    """Enforces authenticated Bearer JWT / Firebase ID token access."""
    if credentials is None or not credentials.credentials:
        raise HTTPException(
            status_code=401,
            detail="Authentication required. Provide a valid Bearer token.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return decode_access_token(credentials.credentials)

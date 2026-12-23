import logging
import os
import time
import uuid
from collections import defaultdict, deque
from pathlib import Path
from typing import Deque, Dict, List

from fastapi import FastAPI, HTTPException, Request
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from .core.config import settings
from .ml.isolation_forest import (
    get_isolation_forest_model,
    get_maintenance_isolation_forest_model,
)
from .ml.predict import get_xgb_model
from .api.routes import (
    auth,
    battery_health,
    charging,
    driving_behaviour,
    facilities,
    hazards,
    journey,
    maintenance,
    prediction,
    risk,
    settings as settings_route,
    sos,
    trip,
    user_workspace,
    vehicles,
)
from .database.store import db
from .services.external_providers import ExternalProvidersService

LOG_LEVEL = settings.log_level
logging.basicConfig(
    level=getattr(logging, LOG_LEVEL, logging.INFO),
    format="%(asctime)s | %(levelname)s | %(name)s | %(message)s",
)
logger = logging.getLogger("zepgo.api")

ENV_NAME = settings.env
ALLOWED_ORIGINS: List[str] = settings.get_allowed_origins()
IS_WILDCARD_CORS = ALLOWED_ORIGINS == ["*"] or not ALLOWED_ORIGINS
STORAGE_MODE = "ephemeral_serverless_tmp" if os.getenv("VERCEL") else "sqlite_database"

RATE_LIMIT_RPM = settings.rate_limit_rpm
_rate_buckets: Dict[str, Deque[float]] = defaultdict(deque)

app = FastAPI(
    title="ZepGO API",
    description="AI-Powered EV Navigation & Charging Intelligence Platform API",
    version="1.0.0",
    docs_url="/docs",
    redoc_url="/redoc",
)

# Allowlist CORS from environment (never combine wildcard "*" with allow_credentials=True)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"] if IS_WILDCARD_CORS else ALLOWED_ORIGINS,
    allow_credentials=False if IS_WILDCARD_CORS else True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Content-Type", "Authorization", "X-Request-ID"],
)


@app.middleware("http")
async def security_rate_limit_and_logging_middleware(request: Request, call_next):
    request_id = request.headers.get("X-Request-ID") or uuid.uuid4().hex[:12]
    start = time.perf_counter()

    # Lightweight per-client rate limiting on /api endpoints
    if RATE_LIMIT_RPM > 0 and request.url.path.startswith("/api"):
        client_ip = request.client.host if request.client else "unknown"
        now = time.monotonic()
        bucket = _rate_buckets[client_ip]
        while bucket and (now - bucket[0]) > 60.0:
            bucket.popleft()
        if len(bucket) >= RATE_LIMIT_RPM:
            logger.warning("Rate limit exceeded on %s for client=%s", request.url.path, client_ip)
            return JSONResponse(
                status_code=429,
                content={
                    "detail": "Rate limit exceeded. Please retry shortly.",
                    "error_code": "RATE_LIMIT_EXCEEDED",
                },
                headers={"Retry-After": "60", "X-Request-ID": request_id},
            )
        bucket.append(now)

    response = await call_next(request)
    elapsed_ms = round((time.perf_counter() - start) * 1000.0, 2)

    response.headers["X-Request-ID"] = request_id
    response.headers["X-Process-Time-Ms"] = str(elapsed_ms)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "SAMEORIGIN"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"

    logger.info(
        "%s %s -> %s (%.2f ms) req_id=%s",
        request.method,
        request.url.path,
        response.status_code,
        elapsed_ms,
        request_id,
    )
    return response


@app.exception_handler(RequestValidationError)
async def validation_exception_handler(request: Request, exc: RequestValidationError):
    safe_errors = jsonable_encoder(exc.errors())
    logger.warning("Validation error on %s: %s", request.url.path, safe_errors)
    return JSONResponse(
        status_code=422,
        content={
            "detail": safe_errors,
            "error_code": "VALIDATION_ERROR",
            "path": request.url.path,
        },
    )


@app.exception_handler(HTTPException)
async def http_exception_handler(request: Request, exc: HTTPException):
    return JSONResponse(
        status_code=exc.status_code,
        content={
            "detail": exc.detail,
            "error_code": f"HTTP_{exc.status_code}",
            "path": request.url.path,
        },
    )


@app.exception_handler(Exception)
async def unhandled_exception_handler(request: Request, exc: Exception):
    logger.exception("Unhandled internal error on %s", request.url.path)
    return JSONResponse(
        status_code=500,
        content={
            "detail": "An unexpected internal server error occurred.",
            "error_code": "INTERNAL_SERVER_ERROR",
            "path": request.url.path,
        },
    )


# Register Sub-routers
app.include_router(auth.router)
app.include_router(vehicles.router)
app.include_router(prediction.router)
app.include_router(charging.router)
app.include_router(risk.router)
app.include_router(trip.router)
app.include_router(facilities.router)
app.include_router(sos.router)
app.include_router(battery_health.router)
app.include_router(battery_health.battery_alias_router)
app.include_router(maintenance.router)
app.include_router(hazards.router)
app.include_router(driving_behaviour.router)
app.include_router(journey.router)
app.include_router(settings_route.router)
app.include_router(user_workspace.router)

# Static frontend mount if dist exists
BASE_DIR = Path(__file__).resolve().parent.parent.parent
DATA_DIR = Path(__file__).resolve().parent / "data"
DIST_DIR = BASE_DIR / "dist"

if DIST_DIR.exists() and (DIST_DIR / "assets").exists():
    app.mount("/assets", StaticFiles(directory=str(DIST_DIR / "assets")), name="assets")


@app.get("/")
def root(request: Request):
    accept = request.headers.get("accept", "")
    if "text/html" in accept and DIST_DIR.exists() and (DIST_DIR / "index.html").exists():
        return FileResponse(str(DIST_DIR / "index.html"))
    xgb_loaded = get_xgb_model() is not None
    iso_loaded = get_isolation_forest_model() is not None
    maint_iso_loaded = get_maintenance_isolation_forest_model() is not None
    return {
        "platform": "ZepGO – AI-Powered EV Navigation & Charging Intelligence Platform",
        "version": "1.0.0",
        "status": "operational",
        "safety_reserve_default_percent": 18.0,
        "ml_engine": {
            "xgboost_energy_predictor": "online" if xgb_loaded else "standby",
            "isolation_forest_anomaly_detector": "online" if iso_loaded else "standby",
            "maintenance_isolation_forest": "online" if maint_iso_loaded else "standby",
        },
        "endpoints_documentation": "/docs",
    }


@app.get("/health")
def health_check():
    db_info = db.get_backend_info()
    return {
        "status": "healthy",
        "service": "zepgo-backend",
        "version": settings.app_version,
        "environment": ENV_NAME,
        "database": db_info["primary_store"],
        "firestore_mirror_active": db_info["firestore_mirror_active"],
        "storage_mode": STORAGE_MODE,
        "safety_reserve_default_percent": 18.0,
    }


@app.get("/ready")
def readiness_check():
    ml_models = {
        "xgboost_energy_predictor": get_xgb_model() is not None,
        "isolation_forest_anomaly_detector": get_isolation_forest_model() is not None,
        "maintenance_isolation_forest": get_maintenance_isolation_forest_model() is not None,
    }
    required_data_files = [
        "vehicles.json",
        "charging_stations.json",
        "facilities.json",
        "sample_routes.json",
    ]
    data_stores = {name: (DATA_DIR / name).exists() for name in required_data_files}
    stores_ready = all(data_stores.values())

    status_code = 200 if stores_ready else 503
    return JSONResponse(
        status_code=status_code,
        content={
            "status": "ready" if stores_ready else "degraded",
            "service": "zepgo-backend",
            "storage_mode": STORAGE_MODE,
            "database": db.get_backend_info(),
            "ml_models": ml_models,
            "data_stores": data_stores,
            "external_apis": ExternalProvidersService.get_provider_capabilities(),
        },
    )


@app.get("/{full_path:path}")
def serve_spa(full_path: str):
    # Never swallow unknown /api routes with SPA HTML or HTTP 200
    if full_path == "api" or full_path.startswith("api/"):
        return JSONResponse(
            status_code=404,
            content={
                "detail": f"API endpoint '/{full_path}' not found.",
                "error_code": "NOT_FOUND",
            },
        )
    if DIST_DIR.exists():
        dist_root = DIST_DIR.resolve()
        target = (DIST_DIR / full_path).resolve()
        if target.is_relative_to(dist_root) and target.exists() and target.is_file():
            return FileResponse(str(target))
        index_file = dist_root / "index.html"
        if index_file.exists():
            return FileResponse(str(index_file))
    return JSONResponse(
        status_code=404,
        content={"detail": f"Resource '/{full_path}' not found.", "error_code": "NOT_FOUND"},
    )


if __name__ == "__main__":
    import uvicorn

    port = int(os.environ.get("PORT", 8000))
    uvicorn.run("backend.app.main:app", host="0.0.0.0", port=port, reload=False)

# ZepGO Production Deployment Guide (₹0 Free Tier & Cloud Options)

This guide documents how **ZepGO** deploys cleanly within a **₹0 budget** using **Vercel Hobby (Free Tier)** for unified full-stack hosting (Vite React SPA + FastAPI Python Serverless/Fluid Compute) or split **Vercel + Render / Docker** hosting.

---

## 1. Free-Tier Architecture & Limits

| Component | Recommended Free Host | Verified Free Limits & Behaviour |
|---|---|---|
| **Frontend + Unified Backend** | **Vercel Hobby (`$0/mo`, non-commercial)** | Vite static CDN (`100 GB` Fast Data Transfer/mo) + Python ASGI (`api/index.py`, Fluid Compute `2 GB RAM / 1 vCPU`, `300s` max duration, `500 MB` Python bundle / `5 GB` with `VERCEL_SUPPORT_LARGE_FUNCTIONS=1`). Scales to zero cleanly without 15-min manual spin-down pages. |
| **Standalone Container Backend** | **Render Free Web Service (`$0/mo`)** or **Docker** (`backend/Dockerfile`) | Render Free provides `256–512 MB RAM`, `750 instance hrs/mo`, sleeps after `15 min` inactivity (`30–60s` cold wake-up delay). Free Render Postgres expires after `30 days`. |

### Python ML Dependency Sizing Note
On Linux PyPI builders, standard `xgboost` pulls NVIDIA CUDA/NCCL packages (`~200–300+ MB`). The root [`requirements.txt`](requirements.txt) specifies `xgboost-cpu>=2.0.0; sys_platform == "linux"` (~5.5 MB wheel) so the complete ML stack (`fastapi`, `pydantic`, `pandas`, `numpy`, `scikit-learn`, `scipy`, `xgboost-cpu`, `joblib`, `httpx`) plus all bundled `.json` / `.joblib` artifacts (~3.59 MB) fits within Vercel Hobby Python limits.

---

## 2. Database & Serverless Persistence Limitations

- The current repository uses bundled JSON files (`backend/app/data/*.json`) and an in-memory demo user dictionary (`backend/app/routes/auth.py`).
- On **read-only serverless hosts** (Vercel Functions) or **ephemeral containers** (Render Free):
  - Bundled sample vehicles, chargers, routes, and facilities load read-only cleanly from `backend/app/data/`.
  - Creating custom vehicles (`POST /api/vehicles`) or registering demo users (`POST /api/auth/register`) falls back automatically to `/tmp/zepgo_vehicles.json` + process memory (`storage_mode: "ephemeral_serverless_tmp"`), and will reset on cold starts or redeployments.
  - Persistent multi-instance storage requires linking a managed free-tier external database (e.g. Neon Postgres or Supabase) when ready.

---

## 3. Environment Variables

### Frontend
- `VITE_API_BASE_URL` (or `VITE_API_URL`): Leave **unset/empty** on unified Vercel deployment so frontend requests call same-origin `/api/...` cleanly without CORS issues or `localhost` links. Set to `https://<your-backend-host>` if hosting the backend separately.
- `VITE_DEFAULT_SAFETY_RESERVE`: `18` (preserves the mandatory 18% Dynamic Safety Reserve).

### Backend
- `ENV`: `production`
- `LOG_LEVEL`: `INFO`
- `RATE_LIMIT_RPM`: `240` (`0` disables)
- `CORS_ORIGINS`: Exact comma-separated allowed origins (Vercel deployment URLs are also trusted automatically via `VERCEL_URL` / `VERCEL_PROJECT_PRODUCTION_URL`)
- `VERCEL_SUPPORT_LARGE_FUNCTIONS` *(optional)*: `1` (raises Vercel Python bundle ceiling up to 5 GB if extra Python libraries are added)
- `OPENWEATHER_API_KEY` *(optional)*: Server-side OpenWeather key. When unset/placeholder, `/api/hazards/analyze` explicitly reports non-live fallback mode without fabricating live data.
- `GOOGLE_MAPS_API_KEY` *(optional)*: Server-side Google Maps Directions key.

> Never place `OPENWEATHER_API_KEY`, `GOOGLE_MAPS_API_KEY`, or any secret key under a `VITE_` prefix, and never commit `.env`.

---

## 4. Unified Vercel Hobby Deployment (`vercel.json` + `api/index.py`)

1. Ensure [`vercel.json`](vercel.json), [`api/index.py`](api/index.py), and [`requirements.txt`](requirements.txt) are pushed to `main`.
2. In Vercel, link `https://github.com/preethi1918/ZepGO` with:
   - **Framework Preset**: `Vite`
   - **Build Command**: `npm run build`
   - **Output Directory**: `dist`
3. Routing in `vercel.json` sends `/api/(.*)`, `/health`, `/ready`, `/docs`, `/redoc`, and `/openapi.json` to `api/index.py` and rewrites UI paths to `/index.html`.
4. Add optional environment variables (`VITE_DEFAULT_SAFETY_RESERVE=18`, `RATE_LIMIT_RPM=240`, `LOG_LEVEL=INFO`) in Vercel Project Environment Variables.

---

## 5. Health & Readiness Verification

After deployment, verify:
1. **Frontend**: Open `https://<deployment-url>/` (`HashRouter` modules: `/#/home`, `/#/energy-prediction`, `/#/risk-analysis`, `/#/analytics`).
2. **Liveness (`GET /health`)**: Expect HTTP `200` with `"status": "healthy"` and `"safety_reserve_default_percent": 18.0`.
3. **Readiness (`GET /ready`)**: Expect HTTP `200` with `"status": "ready"`, `"ml_models"` (`true` for XGBoost & Isolation Forests), and `"data_stores"` (`true` for all JSON stores).
4. **Unknown API routes (`GET /api/nonexistent`)**: Expect HTTP `404` JSON (`error_code: "NOT_FOUND"`).

---

## 6. Pre-Deployment Checklist

- [ ] `.env` is NOT committed (`git status` clean, `.gitignore` ignores `.env` & `.env.*`)
- [ ] Zero `127.0.0.1` / `localhost` URLs in `dist/assets/*.js`
- [ ] `python -m pytest backend/tests -v` passes completely
- [ ] `npm run build` and `npm run lint` pass with 0 errors
- [ ] Billing / excess usage disabled (Vercel Hobby `$0/mo`)

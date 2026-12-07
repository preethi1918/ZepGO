# ZepGO Production Deployment Guide

This guide documents how to deploy **ZepGO** safely across a split cloud topology (**Vercel** for the React/Vite frontend + **Render / Docker** for the FastAPI/ML backend) or together in Docker Compose.

---

## 1. Platform Compatibility Summary

| Component | Recommended Host | Notes |
|---|---|---|
| **Frontend (`dist/`)** | **Vercel** (or Netlify / Nginx) | Uses `vercel.json` SPA rewrites and Vite production bundle (`npm run build`). Only `VITE_*` variables are exposed client-side. |
| **Backend (`backend/`)** | **Render** (`render.yaml`), **Docker** (`backend/Dockerfile`), Railway, or Cloud Run | Loads `xgb_energy_model.json`, `isolation_forest.joblib`, and `maintenance_isolation_forest.joblib`, and serves FastAPI + Uvicorn. |

> **Why not host the FastAPI backend on Vercel Serverless Functions?**  
> The backend loads XGBoost + scikit-learn ML artifacts into memory, reads local JSON datasets, and appends user vehicles to `backend/app/data/vehicles.json`. Hosting it on a long-running Python container (`render.yaml` / `backend/Dockerfile`) avoids serverless cold-start size limits and ephemeral write issues.

---

## 2. Environment Variables

### Frontend (Vercel Project Settings)
- `VITE_API_URL`: Full HTTPS URL of your deployed FastAPI backend (e.g. `https://zepgo-backend.onrender.com`). **No trailing slash.**
- `VITE_DEFAULT_SAFETY_RESERVE`: `18` (preserves the mandatory 18% Dynamic Safety Reserve).
- `VITE_MAPBOX_TOKEN` *(optional)*: Public Mapbox token if external map tiles are added.

> Never place `OPENWEATHER_API_KEY`, `GOOGLE_MAPS_API_KEY`, or any secret key under a `VITE_` prefix.

### Backend (Render / Container Environment)
- `ENV`: `production`
- `LOG_LEVEL`: `INFO`
- `RATE_LIMIT_RPM`: `240` (per-client sliding-window limit on `/api/*`; set `0` to disable)
- `CORS_ORIGINS`: Comma-separated exact frontend origins, e.g. `https://zepgo.vercel.app,http://localhost:5173` (avoid `*` in production)
- `OPENWEATHER_API_KEY` *(optional)*: Live OpenWeather current-weather API key. If unset or placeholder, `/api/hazards/analyze` explicitly operates in simulated/manual fallback mode.
- `GOOGLE_MAPS_API_KEY` *(optional)*: Optional server-side Google Directions check key.

---

## 3. Deploying Frontend on Vercel

1. Import `https://github.com/preethi1918/ZepGO` into Vercel.
2. **Framework Preset**: `Vite`
3. **Build Command**: `npm run build`
4. **Output Directory**: `dist`
5. Add `VITE_API_URL` pointing to your live backend URL in Vercel Environment Variables.
6. Confirm [`vercel.json`](vercel.json) rewrites all client routes to `/index.html`.

---

## 4. Deploying Backend on Render (`render.yaml`)

1. Create a new **Web Service** from the repository root (`render.yaml` is pre-configured).
2. **Build Command**:
   ```bash
   pip install -r backend/requirements.txt && python -m backend.app.ml.train_model
   ```
3. **Start Command**:
   ```bash
   python -m uvicorn backend.app.main:app --host 0.0.0.0 --port $PORT
   ```
4. **Health Check Path**: `/health`
5. Set `CORS_ORIGINS` to your deployed Vercel origin (e.g., `https://your-app.vercel.app`) and optionally configure `OPENWEATHER_API_KEY` / `GOOGLE_MAPS_API_KEY`.

### Docker Compose Option
```bash
docker-compose up --build
```
- Frontend Nginx proxy serves port `80` and forwards `/api/` to `backend:8000`.

---

## 5. Health & Readiness Verification

After deployment, verify:
1. **Liveness (`GET /health`)**: Expect HTTP `200` with `"status": "healthy"` and `"safety_reserve_default_percent": 18.0`.
2. **Readiness (`GET /ready`)**: Expect HTTP `200` with `"status": "ready"`, `"ml_models"` (`true` for XGBoost & Isolation Forests), and `"data_stores"` (`true` for all JSON stores).
3. **Unknown API routes (`GET /api/nonexistent`)**: Expect HTTP `404` JSON (`error_code: "NOT_FOUND"`).

---

## 6. Pre-Deployment Security & Quality Checklist

- [ ] `.env` is NOT committed (`git status` is clean, `.gitignore` ignores `.env` & `.env.*`)
- [ ] `CORS_ORIGINS` on backend matches your exact production frontend domain (not `*`)
- [ ] `python -m pytest backend/tests -v` passes completely
- [ ] `npm run build` and `npm run lint` complete with 0 errors
- [ ] Simulated/fallback notices remain active when live external telemetry or weather keys are unset

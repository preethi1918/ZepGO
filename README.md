# ⚡ ZepGO – AI-Powered Smart EV Navigation & Charging Intelligence Platform

> **Plan smarter. Charge safer. Drive farther.**
> *"ZepGO doesn't just tell an EV where to go. It predicts whether the EV can safely get there, models regenerative energy recovery, monitors battery health and vehicle diagnostics, and decides where, when, and why it should charge."*

[![FastAPI](https://img.shields.io/badge/Backend-FastAPI-009688.svg?style=flat&logo=fastapi)](https://fastapi.tiangolo.com)
[![React](https://img.shields.io/badge/Frontend-React%2019%20%2B%20TypeScript-61DAFB.svg?style=flat&logo=react)](https://reactjs.org)
[![TailwindCSS](https://img.shields.io/badge/Styles-Tailwind%20CSS%20v4-38B2AC.svg?style=flat&logo=tailwind-css)](https://tailwindcss.com)
[![XGBoost](https://img.shields.io/badge/ML-XGBoost%20%2B%20Isolation%20Forest-EB7F00.svg?style=flat)](https://xgboost.readthedocs.io)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)

---

## 1. Project Overview

**ZepGO** is an AI-powered electric vehicle (EV) navigation, range intelligence, and charging decision platform designed to eliminate range anxiety and charging uncertainty on highway corridors. Unlike traditional maps that optimize purely for distance or travel duration, ZepGO continuously models:

- Vehicle-specific battery capacity, efficiency (`km/kWh`), curb weight, and charging connector (`CCS2`, `Type 2`, etc.).
- Non-linear highway energy dynamics via an **XGBoost Regressor** and **EV thermodynamics**.
- **Regenerative Braking Intelligence** (downhill potential energy and deceleration recovery applied in a single pass without double counting).
- **AI Battery Health Prediction** (State of Health, cycle wear, thermal stress, and 5-year capacity trajectory).
- **Predictive Vehicle Maintenance** using univariate & multivariate **Isolation Forest** anomaly detection.
- **Weather & Road Hazard Intelligence** (OpenWeather integration when configured, with explicit baseline fallback).
- **AI Driving Behaviour Analytics** (acceleration, braking, speed consistency, efficiency grading, and personalized range adjustment).
- Configurable **Safety Reserve (default: 18%)** and transparent **"Why This Charger?"** explainability.

---

## 2. Problem Statement

EV drivers traveling between cities face interconnected challenges that conventional navigation apps ignore:
1. **Range Anxiety & Inaccurate Dash Estimates**: Dashboard "Guess-O-Meters" fail to account for highway speed ($v^2$ aerodynamic drag), AC thermal load, rain, and elevation changes.
2. **Hidden Energy Losses & Unmodeled Regen**: Uphill climbs drain batteries rapidly while downhill recovery and braking regen are rarely integrated cleanly into arrival SOC forecasts.
3. **Charger Unavailability & Plug Mismatch**: Arriving at an incompatible, slow AC, or congested station creates stranding risk.
4. **Lack of Battery & Vehicle Health Visibility**: Drivers lack early warnings for abnormal energy draw, thermal battery stress, or accelerating SOH degradation.
5. **Weather & Corridor Hazards**: Heavy rainfall, extreme heat, and low visibility alter EV consumption and safety margins without proactive rerouting guidance.
6. **Opaque Recommendations**: Black-box route suggestions without clear rationale reduce driver trust.

---

## 3. Proposed Solution

ZepGO combines **physics-based EV modeling**, **machine learning inference**, and **multi-factor charging intelligence** into a unified React + FastAPI platform:

- Computes realistic energy requirements (`kWh`) and arrival State of Charge (`%`) against an **18% default safety reserve**.
- Integrates single-pass regenerative braking recovery from elevation descent and stop/traffic deceleration.
- Ranks primary and backup charging hubs by safety buffer, plug availability, connector match, speed (`kW`), tariff (`₹/kWh`), and corridor proximity, backed by **"Why This Charger?"** explanations.
- Provides dedicated AI intelligence dashboards for **Battery Health (SOH)**, **Regenerative Energy**, **Vehicle Diagnostics**, **Weather & Road Hazards**, and **Driving Behaviour Analytics**.
- Maintains resilient offline/fallback behavior when external API keys or live vehicle OBD telemetry are unavailable, clearly labeling simulated or manual-input estimates.

---

## 4. Complete Feature List

### Core EV Navigation & Charging Intelligence
- **Vehicle-Aware Range & Energy Prediction**: Physics baseline + XGBoost Regressor predicting route energy consumption (`kWh`) and arrival SOC (`%`).
- **Configurable Safety Reserve (Default: 18%)**: Evaluates `NO_CHARGING_NEEDED`, `CHARGING_RECOMMENDED`, or `CHARGING_REQUIRED`.
- **Multi-Factor Charger Ranking & Backup Failover**: Weighted scoring across safety, availability, connector compatibility, charging speed, cost, and detour distance, plus backup station reachability.
- **"Why This Charger?" Explainability**: Structured bullet rationale, charging time to 80%, cost estimate (`₹`), and safety margin restored.
- **Route Comparison & Dynamic Recalculation**: Compares Fastest, Energy Efficient, and Charging Safe routes and recalculates stops when traffic or drain spikes occur.
- **Smart Stop Amenities & Emergency SOS**: Nearby cafes/restrooms/stores near charging hubs and 1-tap roadside emergency dispatch guidance.

### Advanced AI Intelligence Features
- **AI Battery Health Prediction**: SOH estimation, degradation attribution (calendar, cycle, DC fast-charge, thermal, high-SOC storage), cycle tracking, temperature impact analysis, and 5-year range forecast (explicitly labeled as illustrative simulation when BMS history is unavailable).
- **Regenerative Braking Intelligence**: Elevation-loss potential recovery + deceleration braking capture integrated into `EnergyService` and `RouteService` with single-pass subtraction to prevent double counting and high-SOC acceptance tapering.
- **Predictive Vehicle Maintenance**: Univariate + multivariate Isolation Forest anomaly detection across efficiency, thermal delta, auxiliary load, and optional TPMS/BMS signals, generating severity-ranked warnings and inspection actions without fabricating unmeasured mechanical faults.
- **Weather & Road Hazard Intelligence**: Optional live OpenWeather & Google Maps API integration (when keys are set) with transparent baseline/manual fallback, heavy rainfall/extreme temperature/visibility/corridor flood advisories, energy multipliers, and safer route recommendations.
- **AI Driving Behaviour Analysis**: Evaluates acceleration, braking/regen utilization, and speed consistency to produce an efficiency score/grade (`A+`–`D`), coaching insights, and personalized range adjustment (clearly labeled manual/demo telemetry mode).

---

## 5. AI / ML Architecture

| Model / Engine | File | Purpose | Inputs / Features |
|---|---|---|---|
| **XGBoost Energy Regressor** | `backend/app/ml/xgb_energy_model.json` | Predicts gross route energy demand (`kWh`), $R^2 = 0.9910$, $\text{MAE} = 1.33\text{ kWh}$ | `soc_percent`, `distance_km`, `vehicle_efficiency_km_kwh`, `avg_speed_kmh`, `traffic_level`, `temperature_c`, `rain_level_mm`, `elevation_gain_m`, `num_stops` |
| **Consumption Isolation Forest** | `backend/app/ml/isolation_forest.joblib` | Detects abnormal consumption efficiency (`km/kWh`) outliers | `observed_efficiency_km_kwh` |
| **Maintenance Isolation Forest** | `backend/app/ml/maintenance_isolation_forest.joblib` | Multivariate telemetry anomaly detection for predictive maintenance | `efficiency_ratio`, `thermal_delta_c`, `aux_load_kw`, `regen_efficiency_percent` |
| **Regenerative Braking Engine** | `backend/app/services/regen_service.py` | Single-pass downhill & kinetic energy recovery with SOC & traction tapering | `elevation_loss_m`, `curb_weight_kg`, `current_soc_percent`, `num_stops`, `traffic_factor`, `regen_level` |
| **Battery SOH & Degradation Model** | `backend/app/services/battery_health_service.py` | Chemistry-aware (NMC/LFP/NCA) calendar, cycle, thermal, and fast-charge degradation forecasting | `vehicle_age_months`, `odometer_km`, `charge_cycles`, `fast_charge_ratio_percent`, `avg_ambient_temp_c` |

See [ML_DOCUMENTATION.md](ML_DOCUMENTATION.md) for detailed formulas, hyperparameters, and retraining steps.

---

## 6. Technology Stack

### Frontend
- **Framework**: React 19 + Vite 8
- **Language**: TypeScript
- **Styling**: Tailwind CSS v4 (`@tailwindcss/vite`)
- **Routing**: React Router v7 (`HashRouter`)
- **Icons**: Lucide React
- **Maps & Visualization**: Custom interactive SVG corridor map & responsive Tailwind/SVG telemetry charts

### Backend & ML
- **Framework**: Python 3.11 + FastAPI + Uvicorn
- **Validation**: Pydantic v2
- **Machine Learning**: XGBoost, Scikit-learn (`IsolationForest`), Joblib, Pandas, NumPy
- **HTTP Client**: `httpx` (for optional OpenWeather & Google Maps API integration)
- **Testing**: Pytest + FastAPI `TestClient`

### Deployment
- **Containers**: Docker & `docker-compose.yml`
- **Cloud**: Vercel (Frontend), Render (`render.yaml` for Backend)

---

## 7. System Architecture

```text
┌───────────────────────────────────────────────────────────────────┐
│                 React 19 + TypeScript Frontend                    │
│  Auth / Plan Trip / Live Journey / Garage / Energy / Analytics    │
└───────────────────────────────┬───────────────────────────────────┘
                                │ REST JSON + JWT (VITE_API_BASE_URL)
                                ▼
┌───────────────────────────────────────────────────────────────────┐
│                 FastAPI Backend (backend/app)                     │
│  core/: config, JWT/PBKDF2 + Firebase Auth security               │
│  database/: SQLite relational store + Cloud Firestore adapter     │
│  api/routes/ & routes/: auth, vehicles, trips, journey, settings, │
│    prediction, charging, risk, battery_health, maintenance,       │
│    hazards, driving_behaviour, facilities, sos                    │
└───────┬──────────────────────────┬────────────────────────┬───────┘
        │                          │                        │
        ▼                          ▼                        ▼
┌───────────────┐        ┌───────────────────┐    ┌──────────────────┐
│  ML Pipeline  │        │  Domain Services  │    │  External APIs   │
│  - XGBoost    │        │  - Range & Regen  │    │  (Optional Keys) │
│  - IsoForest  │        │  - Battery Health │    │  - OpenWeather   │
│  - Maint. IF  │        │  - Maintenance    │    │  - Google Maps   │
│               │        │  - Hazards & Risk │    │  - Elevation     │
│               │        │  - Journey/Routes │    │  - OpenChargeMap │
└───────────────┘        └───────────────────┘    └──────────────────┘
```

See [ARCHITECTURE.md](ARCHITECTURE.md) for component-level diagrams and scoring algorithms.

---

## 8. Application Workflow

1. **Vehicle Selection & Safety Margin**: User selects an EV profile (e.g., Tata Nexon EV Max, 40.5 kWh, CCS2) and confirms the **18% default safety reserve**.
2. **Trip & Environmental Configuration**: User enters origin, destination, current SOC, traffic, weather, and elevation conditions.
3. **Energy & Regenerative Prediction**: Backend computes gross demand via XGBoost + physics, subtracts downhill/braking regen recovery once, and calculates arrival SOC.
4. **Hazard & Risk Evaluation**: Weather & Road Hazard Intelligence checks rainfall, heat/cold, visibility, and flood-prone corridor advisories, adjusting energy multipliers and recommending safer routes if needed.
5. **Charging Decision & Explainability**: If arrival SOC approaches or falls below 18%, ZepGO sequences the top-ranked primary charger + verified backup charger with **"Why This Charger?"** details.
6. **Health, Diagnostics & Behaviour Tracking**: Drivers monitor SOH projections, Isolation Forest vehicle maintenance warnings, and driving efficiency scores across dedicated analytics panels.

---

## 9. Installation Instructions

### Prerequisites
- **Node.js**: v18+ (`node -v`)
- **Python**: v3.10+ / v3.11 (`python --version`)
- **Git**

### Clone Repository
```bash
git clone https://github.com/preethi1918/ZepGO.git
cd ZepGO
```

### Install Backend Dependencies & Train ML Artifacts
```bash
pip install -r backend/requirements.txt
python -m backend.app.ml.train_model
```

### Install Frontend Dependencies
```bash
npm install
```

---

## 10. Environment Configuration

Copy `.env.example` to `.env` (never commit `.env` to Git):

```bash
cp .env.example .env
```

Key variables in `.env.example`:
- `VITE_API_BASE_URL` / `VITE_API_URL` — FastAPI backend URL consumed by the Vite frontend (`http://127.0.0.1:8000` locally; leave empty for unified same-origin Vercel deployment).
- `VITE_DEFAULT_SAFETY_RESERVE=18` — Default minimum battery safety reserve (`18%`).
- `SECRET_KEY`, `JWT_ALGORITHM=HS256`, `ACCESS_TOKEN_EXPIRE_MINUTES=1440` — Server-side JWT signing configuration.
- `DATABASE_URL=sqlite:///./zepgo.db` — Primary relational store (`zepgo.db` locally or `/tmp/zepgo.db` on read-only serverless).
- `FIREBASE_PROJECT_ID`, `FIREBASE_CREDENTIALS_JSON` — Optional Cloud Firestore mirror & Firebase ID token verification (server-side only).
- `OPENWEATHER_API_KEY`, `GOOGLE_MAPS_API_KEY`, `ELEVATION_API_KEY`, `OPEN_CHARGE_MAP_API_KEY` — Optional live external API keys. When left as placeholders or unset, ZepGO automatically uses documented baseline/manual modes without fabricating live external feeds.

---

## 11. How to Run Frontend and Backend

### Run Backend (FastAPI)
From the repository root:
```bash
python -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8000 --reload
```
- Swagger UI: `http://127.0.0.1:8000/docs`
- Health Check: `http://127.0.0.1:8000/health`

### Run Frontend (React + Vite)
In a second terminal at the repository root:
```bash
npm run dev
```
- Frontend UI: `http://localhost:5173`
- Production build check: `npm run build`

### Run Backend Tests
```bash
python -m pytest backend/tests -v
```

### Run via Docker Compose
```bash
docker-compose up --build
```

---

## 12. API Information

| Method & Endpoint | Purpose |
|---|---|
| `GET /health`, `GET /ready`, `GET /` | Service health, DB readiness & ML model status |
| `POST /api/auth/login`, `POST /api/auth/register`, `GET/PUT /api/auth/me` | JWT authentication, Firebase exchange & protected user profiles |
| `GET/POST /api/vehicles`, `GET/PUT/DELETE /api/vehicles/{id}` | DB-persisted user-isolated EV garage vehicles |
| `POST /api/prediction/range`, `POST /api/prediction/energy` (and `/api/range/predict`, `/api/energy/predict`) | Physics range & XGBoost + regen net energy prediction |
| `POST /api/regen/analyze` | Regenerative braking downhill & deceleration recovery analysis |
| `POST /api/trips/plan`, `GET /api/trips/history`, `GET/DELETE /api/trips/{id}`, `POST /api/route/compare` | Persistent trip planning, user history, comparison & recalculation |
| `POST /api/journey/start`, `POST /api/journey/update`, `POST /api/journey/recalculate`, `GET /api/journey/active` | Live EV journey state persistence & dynamic safety reserve recalculation |
| `GET /api/charging-stations`, `POST /api/charging/recommendations` | Station directory & multi-factor charger ranking |
| `POST /api/risk/analyze` | Multi-factor trip & charging risk scoring |
| `POST /api/battery/health`, `GET /api/battery/health/{id}` (and `/api/battery-health/...`) | AI Battery SOH, cycle tracking, thermal stress & 5-year forecast |
| `POST /api/maintenance/diagnose` | Isolation Forest predictive maintenance warnings & inspection actions |
| `POST /api/hazards/analyze` | Weather & road hazard alerts, energy multiplier & safer route suggestion |
| `POST /api/driving-behaviour/analyze` | Driving style scoring & personalized range adjustment |
| `GET/PUT /api/user/settings` | User preferences & persisted 18% safety reserve profile |
| `GET /api/facilities/nearby`, `POST /api/sos` | Nearby charging amenities & DB-persisted emergency SOS tickets |

Full request/response payloads are documented in [API_DOCUMENTATION.md](API_DOCUMENTATION.md).

---

## 13. Screenshots

Visual previews of the ZepGO light-theme SaaS interface can be captured from the live local dev server (`http://localhost:5173`) across these primary views:
- **Dashboard & Journey Planner** (`/#/home`) — EV telemetry status, scenario presets, dynamic 18% safety reserve preview, and route map.
- **AI Energy & Regenerative Braking** (`/#/energy-prediction`) — 9-feature XGBoost energy matrix and single-pass downhill/braking recovery breakdown.
- **Risk, Weather Hazards & Vehicle Diagnostics** (`/#/risk-analysis`) — Multi-factor risk scorecard, weather/flood hazard alerts, and Isolation Forest maintenance scanner.
- **EV Analytics, Battery Health & Driving Behaviour** (`/#/analytics`) — Monthly economics, 5-year Battery SOH forecast, and personalized driving efficiency score.

*(Static screenshot image assets are not currently committed in `assets/`; run `npm run dev` and `uvicorn backend.app.main:app` to inspect live views.)*

---

## 14. Future Enhancements

- **Live Vehicle OBD-II / CAN-Bus Ingestion**: Replace manual/demo driving behaviour and simulated BMS SOH inputs with live telematics streams.
- **Persistent Cloud Database**: Migrate JSON prototype stores (`backend/app/data/`) to PostgreSQL / Firestore using the schemas in [DATABASE_SCHEMA.md](DATABASE_SCHEMA.md).
- **Real-Time OCPP Charger Telemetry**: Connect directly to live CPO networks for real-time stall occupancy and dynamic queue forecasting.
- **Interactive Slippy Maps & Elevation Profiles**: Add live polyline elevation charts when `GOOGLE_MAPS_API_KEY` and `ELEVATION_API_KEY` are provisioned in production.

---

## Documentation Suite & License

- [ARCHITECTURE.md](ARCHITECTURE.md) — System architecture & charger ranking math
- [API_DOCUMENTATION.md](API_DOCUMENTATION.md) — Complete REST API specification
- [DEPLOYMENT.md](DEPLOYMENT.md) — Production deployment guide (Vercel + Render / Docker)
- [ML_DOCUMENTATION.md](ML_DOCUMENTATION.md) — ML models, features, and training guide
- [DATABASE_SCHEMA.md](DATABASE_SCHEMA.md) — Data models & entity schemas
- [FEATURES.md](FEATURES.md) — Feature implementation status matrix
- [SETUP.md](SETUP.md) — Local & Docker setup guide

Licensed under the MIT License.

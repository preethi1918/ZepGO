# ZepGO – Feature Catalog & Implementation Status

This document classifies every ZepGO capability honestly against the current codebase as **Fully Implemented**, **Partially Implemented**, or **Planned**.

> **Safety Reserve Policy**: ZepGO's default configurable safety reserve is **18%** (`VITE_DEFAULT_SAFETY_RESERVE=18`, `backend/app/models/trip.py`, `src/utils/storage.ts`).

---

## 1. Fully Implemented Features

| Feature Domain | Capabilities & Code Location |
|---|---|
| **EV Garage & Profiles** | Multi-vehicle management (Tata Nexon EV Max, Punch EV, MG ZS EV, Mahindra XUV400, Hyundai Ioniq 5, custom EVs) via `GET/POST /api/vehicles` and `GaragePage.tsx`. |
| **Physics & XGBoost Energy Engine** | 9-feature XGBoost Regressor (`xgb_energy_model.json`, $R^2 = 0.9910$, $\text{MAE} = 1.33\text{ kWh}$) with deterministic EV physics fallback (`EnergyService`, `RangeService`, `/api/energy/predict`, `/api/range/predict`). |
| **Regenerative Braking Intelligence** | Downhill elevation-loss recovery and deceleration braking recovery with high-SOC acceptance tapering and single-pass subtraction (no double counting) in `RegenService`, `EnergyService`, `RouteService`, `/api/regen/analyze`, and `RegenEnergyPanel.tsx`. |
| **AI Battery Health Prediction** | Chemistry-aware (NMC/LFP/NCA) State of Health (SOH) estimation, calendar/cycle/fast-charge/thermal degradation breakdown, cycle tracking, temperature impact analysis, and 5-year range forecast in `BatteryHealthService`, `/api/battery-health/analyze`, and `BatteryHealthPanel.tsx` (explicitly labeled as an illustrative model estimate when BMS history is absent). |
| **Predictive Vehicle Maintenance** | Univariate & multivariate `IsolationForest` anomaly detection (`isolation_forest.joblib`, `maintenance_isolation_forest.joblib`), measured vs missing sensor coverage tracking, warning severity classification, and inspection actions without fabricating unmeasured mechanical faults (`MaintenanceService`, `/api/maintenance/diagnose`, `VehicleDiagnosticsPanel.tsx`). |
| **AI Driving Behaviour Analysis** | Acceleration, braking/regen utilization, and speed pattern scoring, composite efficiency grade (`A+`–`D`), coaching insights, and personalized range adjustment with explicit manual/demo telemetry notices (`DrivingBehaviourService`, `/api/driving-behaviour/analyze`, `DrivingBehaviourPanel.tsx`). |
| **Multi-Factor Charger Ranking & Explainability** | Weighted station scoring (safety, availability, compatibility, speed, cost, distance) with `"Why This Charger?"` rationale (`ChargingService`, `/api/charging/recommend`) and backup reachability checks (`BackupChargerPage.tsx`). |
| **Charging Risk & Dynamic Recalculation** | `LOW` / `MEDIUM` / `HIGH` risk scoring (`RiskService`, `/api/risk/analyze`) and dynamic route recalculation upon traffic/drain spikes (`RouteService.recalculate_route`, `/api/trip/recalculate`). |
| **Smart Stop Amenities & Emergency SOS** | Nearby cafe/restroom/store lookup (`/api/facilities/nearby`) and context-aware roadside emergency dispatch guidance (`/api/sos`, `AssistancePage.tsx`). |
| **Automated Backend & ML Tests** | 20 verified Pytest unit and FastAPI integration tests across `backend/tests/`. |

---

## 2. Partially Implemented Features

| Feature Domain | What Works Today | Current Limitation / Fallback |
|---|---|---|
| **Weather & Road Hazard Intelligence** | Full hazard evaluation engine (`HazardService`, `/api/hazards/analyze`, `WeatherHazardPanel.tsx`) for heavy rain, extreme temperatures, visibility, wind, corridor flood advisories, weather energy multipliers, and safer route recommendations, plus optional live OpenWeather & Google Maps API calls via `httpx`. | External API keys (`OPENWEATHER_API_KEY`, `GOOGLE_MAPS_API_KEY`, `ELEVATION_API_KEY`) are optional; when unconfigured, evaluations run on user-supplied/baseline corridor inputs rather than live external weather or flood-sensor feeds. |
| **Interactive Route Mapping & Corridors** | Multi-route planning (`Fastest`, `Energy Efficient`, `Charging Safe`), custom SVG corridor map (`RouteMap.tsx`), and corridor JSON datasets (`sample_routes.json`). | Uses pre-seeded South Indian highway corridors and an SVG map view rather than live Google Maps/Mapbox vector tiles and live turn-by-turn GPS routing. |
| **Authentication & Data Persistence** | Login/registration endpoints (`/api/auth/login`, `/api/auth/register`) and browser `localStorage` persistence (`storage.ts`). | Backend uses an in-memory dictionary (`USERS_DB`) and JSON files rather than a persistent SQL/NoSQL database. |
| **Monthly Trip & Cost Analytics** | Interactive `AnalyticsPage.tsx` with petrol vs EV savings and monthly distance/energy visualizations. | Monthly historical summary cards use prototype sample datasets while the Battery Health and Driving Behaviour panels below them call live FastAPI endpoints. |

---

## 3. Planned Features

- **Live Vehicle OBD-II / CAN-Bus Telemetry Ingestion**: Streaming real-time cell voltages, pack temperatures, TPMS pressures, and accelerometer logs directly from connected EVs.
- **Production Database Persistence**: Backing user accounts, vehicles, trip logs, and SOH history with PostgreSQL / Firestore (schemas defined in `DATABASE_SCHEMA.md`).
- **Live OCPP Charger Network Integration**: Real-time plug occupancy and reservation webhooks from CPOs (Zeon, Tata Power, ChargeZone, Relux).
- **Live Elevation Profile & Turn-by-Turn GPS Navigation**: Real-time route elevation polylines and voice-guided navigation via Google Maps / Mapbox SDKs.

---

## 4. Differentiators vs Traditional Maps

| Traditional Navigation | ZepGO Intelligent EV Platform |
|---|---|
| Displays distance and travel duration only | Calculates gross `kWh` demand, single-pass regen recovery, and net arrival SOC |
| Treats chargers as static generic POIs | Evaluates plug occupancy, connector compatibility, risk score, and backup failover |
| No awareness of battery health or safety reserve | Tracks 18% default safety reserve, SOH degradation, and thermal impact |
| No vehicle diagnostics or driving feedback | Runs Isolation Forest anomaly diagnostics and personalized driving efficiency scoring |
| Ignores weather energy penalties | Models rainfall, extreme temperature, wind, and corridor hazards into route energy & safety |

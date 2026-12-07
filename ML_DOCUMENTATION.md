# ZepGO – Machine Learning & Predictive Modeling Documentation

## 1. Machine Learning Strategy

Electric vehicle range estimation cannot rely on simple linear arithmetic ($SOC \times \text{efficiency}$) because energy consumption is highly sensitive to non-linear physical forces:
- **Aerodynamic Drag**: Increases with the square of velocity ($F_d \propto v^2$), making consumption spike non-linearly above 70 km/h.
- **Rolling Resistance**: Function of vehicle mass and tyre pressure.
- **Climatic Loads**: Cabin HVAC drawing 1.5–3.5 kW depending on ambient temperature.
- **Topographic Work**: Gravitational potential energy ($\Delta E = m \cdot g \cdot \Delta h$) consumed during uphill climbs.

ZepGO addresses this with a dual-stage ML architecture:
1. **Supervised Stage**: XGBoost Regressor predicting route energy consumption ($kWh$).
2. **Unsupervised Stage**: Isolation Forest detecting anomalous battery drain or sensor inaccuracies.

---

## 2. XGBoost Energy Regression Model

### 2.1 Model Artifact
- **File**: `backend/app/ml/xgb_energy_model.json`
- **Framework**: `xgboost` 2.1+ / `scikit-learn` 1.4+
- **Objective**: `reg:squarederror`
- **Trained Performance**:
  - **$R^2$ Score**: `0.9910`
  - **Mean Absolute Error (MAE)**: `1.33 kWh`
  - **Root Mean Squared Error (RMSE)**: `1.78 kWh`

### 2.2 Feature Specifications (9 Inputs)

| Feature | Type | Range / Units | Description |
|---|---|---|---|
| `soc_percent` | Float | 20.0 – 100.0 % | Initial State of Charge at trip departure |
| `distance_km` | Float | 15.0 – 350.0 km | Corridor distance between origin and destination |
| `vehicle_efficiency_km_kwh` | Float | 5.8 – 7.2 km/kWh | OEM rated vehicle efficiency |
| `avg_speed_kmh` | Float | 40.0 – 105.0 km/h | Expected cruising velocity |
| `traffic_level` | Float | 1.0 – 1.6 | Congestion multiplier (stop-and-go idle draw) |
| `temperature_c` | Float | 15.0 – 42.0 °C | Ambient temperature (HVAC thermal load) |
| `rain_level_mm` | Float | 0.0 – 25.0 mm | Rainfall / road wetness intensity |
| `elevation_gain_m` | Float | 0.0 – 600.0 m | Cumulative ascent along highway topography |
| `num_stops` | Integer | 0 – 10+ | Expected stop/start deceleration cycles |

### 2.3 Hyperparameters
```python
xgb_params = {
    "n_estimators": 180,
    "max_depth": 5,
    "learning_rate": 0.06,
    "subsample": 0.85,
    "colsample_bytree": 0.85,
    "random_state": 42
}
```

---

## 3. Isolation Forest Anomaly Detectors

### 3.1 Univariate Consumption Anomaly Detector
- **File**: `backend/app/ml/isolation_forest.joblib`
- **Framework**: `sklearn.ensemble.IsolationForest` (`n_estimators=100`, `contamination=0.01`)
- **Feature**: `observed_efficiency_km_kwh` (normal highway range 4.8–7.4 km/kWh; flags outliers below 3.5 km/kWh or above 9.2 km/kWh).

### 3.2 Multivariate Predictive Maintenance Anomaly Detector
- **File**: `backend/app/ml/maintenance_isolation_forest.joblib`
- **Framework**: `sklearn.ensemble.IsolationForest` (`n_estimators=120`, `contamination=0.02`)
- **Features (4 Inputs)**:
  1. `efficiency_ratio` (`observed_efficiency / expected_efficiency`)
  2. `thermal_delta_c` (`battery_temp_c - ambient_temp_c`)
  3. `aux_load_kw` (continuous auxiliary/HVAC draw)
  4. `regen_efficiency_percent` (regenerative braking capture percentage)
- **Diagnostic Guardrail**: Never asserts mechanical hardware faults for unmeasured sensors; missing optional telemetry is explicitly reported as `not_provided`.

---

## 4. Regenerative Braking Intelligence (Single-Pass Net Energy)

To avoid double-counting recovered energy:
1. XGBoost (`predict_energy_consumption`) predicts **gross traction + HVAC + uphill energy** (`gross_energy_kwh`) with zero regen credit subtracted.
2. `RegenService.estimate_recovery` computes downhill potential energy recovery ($m \cdot g \cdot \Delta h_{\text{loss}} \cdot \eta_{\text{regen}}$) and deceleration braking recovery, tapered by high-SOC acceptance (above 85% SOC) and wet/poor road traction.
3. Net trip energy is computed once: `net_energy_kwh = max(0.5, gross_energy_kwh - total_recovered_kwh)`, capped at 30% max recovery of gross demand.

---

## 4. Reproducing & Re-training

To re-generate datasets and re-train the ML models:
```bash
# In the project root with the Python environment active:
python -m backend.app.ml.train_model
```
Console Output:
```text
Training XGBoost Model...
XGBoost Evaluation - R2: 0.9910, MAE: 1.33 kWh
Saved model to: .../xgb_energy_model.json
Training Isolation Forest Anomaly Detector...
Saved Isolation Forest to: .../isolation_forest.joblib
```

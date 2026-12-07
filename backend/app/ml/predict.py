import logging
import math
import os
from typing import Any, Dict

import pandas as pd
import xgboost as xgb

try:
    from .isolation_forest import detect_anomaly
    from .model_utils import FEATURE_COLUMNS
except ImportError:
    import sys

    sys.path.append(os.path.dirname(os.path.abspath(__file__)))
    from isolation_forest import detect_anomaly
    from model_utils import FEATURE_COLUMNS

logger = logging.getLogger("zepgo.ml.xgboost")

MODEL_DIR = os.path.dirname(os.path.abspath(__file__))
XGB_MODEL_PATH = os.path.join(MODEL_DIR, "xgb_energy_model.json")
MODEL_VERSION = "3.2.0"

_xgb_model = None


def get_xgb_model():
    global _xgb_model
    if _xgb_model is None and os.path.exists(XGB_MODEL_PATH):
        try:
            model = xgb.XGBRegressor()
            model.load_model(XGB_MODEL_PATH)
            _xgb_model = model
        except Exception as exc:
            logger.warning("Failed to load XGBoost model from %s: %s", XGB_MODEL_PATH, exc)
            _xgb_model = None
    return _xgb_model


def _validate_finite_float(name: str, value: float) -> float:
    fval = float(value)
    if math.isnan(fval) or math.isinf(fval):
        raise ValueError(f"{name} must be a finite number.")
    return fval


def predict_energy_consumption(
    soc_percent: float,
    distance_km: float,
    vehicle_efficiency_km_kwh: float = 6.8,
    avg_speed_kmh: float = 75.0,
    traffic_level: float = 1.0,
    temperature_c: float = 29.0,
    rain_level_mm: float = 0.0,
    elevation_gain_m: float = 120.0,
    num_stops: int = 1,
) -> Dict[str, Any]:
    """
    Predicts gross route energy consumption in kWh using trained XGBoost Regressor.
    Falls back gracefully to analytical EV physics if model is unavailable.
    Validates inputs, verifies feature ordering, and exposes model provenance & limitations.
    """
    soc_val = _validate_finite_float("soc_percent", soc_percent)
    dist_val = _validate_finite_float("distance_km", distance_km)
    eff_val = _validate_finite_float("vehicle_efficiency_km_kwh", vehicle_efficiency_km_kwh)
    speed_val = _validate_finite_float("avg_speed_kmh", avg_speed_kmh)
    traffic_val = _validate_finite_float("traffic_level", traffic_level)
    temp_val = _validate_finite_float("temperature_c", temperature_c)
    rain_val = _validate_finite_float("rain_level_mm", rain_level_mm)
    elev_val = _validate_finite_float("elevation_gain_m", elevation_gain_m)

    if not (0.0 <= soc_val <= 100.0):
        raise ValueError("soc_percent must be between 0 and 100.")
    if dist_val <= 0.0:
        raise ValueError("distance_km must be greater than 0.")
    if eff_val <= 0.0:
        raise ValueError("vehicle_efficiency_km_kwh must be greater than 0.")
    if speed_val <= 0.0:
        raise ValueError("avg_speed_kmh must be greater than 0.")
    if not (-40.0 <= temp_val <= 70.0):
        raise ValueError("temperature_c must be between -40 and 70.")
    if rain_val < 0.0:
        raise ValueError("rain_level_mm must be >= 0.")
    if elev_val < 0.0:
        raise ValueError("elevation_gain_m must be >= 0.")

    model = get_xgb_model()

    input_dict = {
        "soc_percent": soc_val,
        "distance_km": dist_val,
        "vehicle_efficiency_km_kwh": eff_val,
        "avg_speed_kmh": speed_val,
        "traffic_level": max(0.5, min(3.0, traffic_val)),
        "temperature_c": temp_val,
        "rain_level_mm": rain_val,
        "elevation_gain_m": elev_val,
        "num_stops": max(0, int(num_stops)),
    }

    # Physical component breakdown for transparency
    base_kwh = dist_val / eff_val
    speed_factor = 1.0 + max(0.0, (speed_val - 70.0) / 100.0) * 0.35
    if temp_val > 32.0:
        temp_factor = 1.0 + min(0.25, (temp_val - 32.0) * 0.012)
    elif temp_val < 15.0:
        temp_factor = 1.0 + min(0.32, (15.0 - temp_val) * 0.011)
    else:
        temp_factor = 1.0
    rain_factor = 1.0 + (max(0.0, rain_val) / 50.0)
    elevation_kwh = (max(0.0, elev_val) / 1000.0) * 4.2
    min_plausible_kwh = round(max(0.05, min(1.0, base_kwh * 0.5)), 2)

    breakdown = {
        "base_traction_kwh": round(base_kwh, 2),
        "speed_drag_kwh": round(base_kwh * (speed_factor - 1.0), 2),
        "thermal_hvac_kwh": round(base_kwh * (temp_factor - 1.0), 2),
        "elevation_climb_kwh": round(elevation_kwh, 2),
    }
    prediction_factors = [
        f"Base traction distance ({dist_val:.1f} km @ {eff_val:.1f} km/kWh)",
        f"Speed aerodynamic multiplier ({speed_factor:.2f}x at {speed_val:.0f} km/h)",
        f"Thermal/HVAC multiplier ({temp_factor:.2f}x at {temp_val:.1f}°C)",
        f"Elevation potential climb (+{elevation_kwh:.2f} kWh over {elev_val:.0f} m)",
    ]
    limitations = (
        "Model trained on 3,000 synthetic Indian highway trips (15–350 km, 40–105 km/h, 15–42°C); "
        "values outside this domain blend or fall back to deterministic EV physics."
    )

    if model is not None:
        try:
            df_input = pd.DataFrame([input_dict])[FEATURE_COLUMNS]
            pred_kwh = float(model.predict(df_input)[0])
            analytical_kwh = (
                base_kwh * input_dict["traffic_level"] * speed_factor * temp_factor * rain_factor
            ) + elevation_kwh
            domain_mode = "xgboost_primary"
            if dist_val < 15.0:
                pred_kwh = analytical_kwh
                domain_mode = "analytical_short_trip_guard"
            elif eff_val < 4.5 or eff_val > 8.0 or speed_val > 110.0 or temp_val < 10.0 or temp_val > 44.0:
                pred_kwh = (pred_kwh * 0.35) + (analytical_kwh * 0.65)
                domain_mode = "hybrid_out_of_domain_blend"
            pred_kwh = max(round(pred_kwh, 2), min_plausible_kwh)

            speed_deviation = abs(speed_val - 75.0) / 75.0
            traffic_deviation = abs(traffic_val - 1.0)
            temp_deviation = max(0.0, abs(temp_val - 28.0) - 10.0) / 25.0
            confidence = max(
                72.0,
                min(97.5, 96.0 - (speed_deviation * 8.0 + traffic_deviation * 7.0 + temp_deviation * 5.0)),
            )

            return {
                "predicted_energy_kwh": pred_kwh,
                "confidence_percent": round(confidence, 1),
                "confidence_label": "High" if confidence >= 90 else "Moderate",
                "model_name": "XGBoost Gradient Boosting Regressor (v3.2)",
                "model_version": MODEL_VERSION,
                "inference_mode": domain_mode,
                "feature_order": list(FEATURE_COLUMNS),
                "features_used": input_dict,
                "energy_breakdown": breakdown,
                "prediction_factors": prediction_factors,
                "data_provenance": "Trained on synthetic thermodynamics EV highway corpus (N=3000)",
                "confidence_limitations": limitations,
                "is_fallback": False,
            }
        except Exception as exc:
            logger.warning("XGBoost inference failed, falling back to EV physics: %s", exc)

    # Deterministic thermodynamic fallback
    env_mult = max(0.7, input_dict["traffic_level"]) * speed_factor * temp_factor * rain_factor
    pred_kwh = max(round((base_kwh * env_mult) + elevation_kwh, 2), min_plausible_kwh)
    return {
        "predicted_energy_kwh": pred_kwh,
        "confidence_percent": 89.0,
        "confidence_label": "High (Analytical Physics Baseline)",
        "model_name": "EV Physics Energy Model",
        "model_version": MODEL_VERSION,
        "inference_mode": "deterministic_physics_fallback",
        "feature_order": list(FEATURE_COLUMNS),
        "features_used": input_dict,
        "energy_breakdown": breakdown,
        "prediction_factors": prediction_factors,
        "data_provenance": "Deterministic EV thermodynamics equations",
        "confidence_limitations": limitations,
        "is_fallback": True,
    }

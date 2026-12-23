import express from 'express';
import type { Request, Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  analyzeBatteryHealth,
  analyzeDrivingBehaviour,
  analyzeHazards,
  compareRoutes,
  diagnoseVehicleMaintenance,
  estimateRange,
  estimateRegenRecovery,
  getChargingStations,
  getTripsHistory,
  getVehicleById,
  getVehicles,
  predictEnergy,
} from './server/evEngine.ts';
import {
  fetchOpenMeteoElevationProfile,
  fetchOpenMeteoWeather,
  fetchOverpassChargersFallback,
  geocodeWithNominatimFallback,
  isValidLatLng,
  reverseGeocodeWithNominatimFallback,
} from './server/geoServices.ts';

import {
  addUserTrip,
  addUserVehicle,
  completePasswordReset,
  deleteUserTrip,
  deleteUserVehicle,
  getUserTrips,
  getUserVehicles,
  loginAccount,
  registerAccount,
  requestPasswordReset,
  revokeToken,
  setUserActiveVehicle,
  updateUserProfile,
  updateUserVehicle,
  verifySessionToken,
  type PublicUser,
} from './server/authStore.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DIST_DIR = path.resolve(__dirname, 'dist');
const PORT = Number(process.env.PORT) || 3000;

interface AuthenticatedRequest extends Request {
  authUser?: PublicUser;
  authToken?: string;
}

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice('Bearer '.length).trim();
  return token || null;
}

function requireAuth(req: AuthenticatedRequest, res: Response, next: () => void): void {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ detail: 'Authentication required. Missing Bearer token.' });
    return;
  }
  const user = verifySessionToken(token);
  if (!user) {
    res.status(401).json({ detail: 'Session expired or invalid. Please sign in again.' });
    return;
  }
  req.authUser = user;
  req.authToken = token;
  next();
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  // Health & Readiness
  app.get('/health', (_req: Request, res: Response) => {
    res.json({
      status: 'healthy',
      service: 'zepgo-backend',
      version: '1.0.0',
      environment: process.env.NODE_ENV || 'development',
      safety_reserve_default_percent: 18.0,
    });
  });

  app.get('/ready', (_req: Request, res: Response) => {
    res.json({
      status: 'ready',
      service: 'zepgo-backend',
      auth_provider: 'local-express-scrypt',
      firebase_configured: Boolean(process.env.FIREBASE_DATABASE_URL || process.env.VITE_FIREBASE_API_KEY),
      external_apis: {
        open_meteo_available: true,
        openweather_configured: Boolean(
          process.env.OPENWEATHER_API_KEY && !process.env.OPENWEATHER_API_KEY.startsWith('optional_')
        ),
        google_maps_server_configured: Boolean(
          process.env.GOOGLE_MAPS_API_KEY && !process.env.GOOGLE_MAPS_API_KEY.startsWith('optional_')
        ),
        google_maps_client_sdk_configured: Boolean(
          process.env.VITE_GOOGLE_MAPS_API_KEY
        ),
      },
    });
  });

  // Real Authenticated Endpoints (per-user isolated, scrypt password hashing + revocable HMAC tokens)
  app.post('/api/auth/register', (req: Request, res: Response) => {
    const result = registerAccount({
      name: String(req.body?.name || ''),
      email: String(req.body?.email || ''),
      password: String(req.body?.password || ''),
      phone: req.body?.phone ? String(req.body.phone) : undefined,
      initialVehicle: req.body?.initialVehicle,
    });
    if (!result.ok) {
      res.status(result.status).json({ detail: result.detail });
      return;
    }
    res.status(201).json({
      status: 'success',
      message: 'Account created successfully',
      token: result.token,
      user: result.user,
      vehicles: result.vehicles,
    });
  });

  app.post('/api/auth/login', (req: Request, res: Response) => {
    const result = loginAccount({
      email: String(req.body?.email || ''),
      password: String(req.body?.password || ''),
    });
    if (!result.ok) {
      res.status(result.status).json({ detail: result.detail });
      return;
    }
    res.json({
      status: 'success',
      message: 'Login successful',
      token: result.token,
      user: result.user,
    });
  });

  app.post('/api/auth/logout', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    if (req.authToken) {
      revokeToken(req.authToken);
    }
    res.json({ status: 'success', message: 'Signed out cleanly.' });
  });

  app.post('/api/auth/forgot-password', (req: Request, res: Response) => {
    const result = requestPasswordReset(String(req.body?.email || ''));
    if (!result.ok) {
      res.status(result.status).json({ detail: result.detail });
      return;
    }
    res.json({
      status: 'success',
      message: result.detail,
      verification_code_local_preview: result.devResetCode,
    });
  });

  app.post('/api/auth/reset-password', (req: Request, res: Response) => {
    const result = completePasswordReset({
      email: String(req.body?.email || ''),
      code: String(req.body?.code || ''),
      newPassword: String(req.body?.newPassword || ''),
    });
    if (!result.ok) {
      res.status(result.status).json({ detail: result.detail });
      return;
    }
    res.json({ status: 'success', message: result.detail });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    res.json({ user: req.authUser });
  });

  app.patch('/api/auth/profile', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const uid = req.authUser!.id;
    const updated = updateUserProfile(uid, {
      name: req.body?.name,
      phone: req.body?.phone,
      active_vehicle_id: req.body?.active_vehicle_id,
      preferences: req.body?.preferences,
    });
    if (!updated) {
      res.status(404).json({ detail: 'User profile not found.' });
      return;
    }
    res.json({ status: 'success', user: updated });
  });

  // Per-User Isolated Vehicle Garage Endpoints
  app.get('/api/user/vehicles', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const vehicles = getUserVehicles(req.authUser!.id);
    res.json({ vehicles });
  });

  app.post('/api/user/vehicles', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const body = req.body || {};
    if (!String(body.brand || '').trim() || !String(body.model || '').trim()) {
      res.status(400).json({ detail: 'Vehicle brand and model are required.' });
      return;
    }
    const result = addUserVehicle(req.authUser!.id, body);
    res.status(201).json(result);
  });

  app.patch('/api/user/vehicles/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const updated = updateUserVehicle(req.authUser!.id, String(req.params.id), req.body || {});
    if (!updated) {
      res.status(404).json({ detail: 'Vehicle not found in your garage.' });
      return;
    }
    res.json({ vehicles: updated });
  });

  app.post('/api/user/vehicles/:id/activate', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const updated = setUserActiveVehicle(req.authUser!.id, String(req.params.id));
    if (!updated) {
      res.status(404).json({ detail: 'Vehicle not found in your garage.' });
      return;
    }
    res.json({ vehicles: updated });
  });

  app.delete('/api/user/vehicles/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const updated = deleteUserVehicle(req.authUser!.id, String(req.params.id));
    if (!updated) {
      res.status(404).json({ detail: 'Vehicle not found in your garage.' });
      return;
    }
    res.json({ vehicles: updated });
  });

  // Per-User Isolated Trip History Endpoints
  app.get('/api/user/trips', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const trips = getUserTrips(req.authUser!.id);
    res.json({ trips });
  });

  app.post('/api/user/trips', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const body = req.body || {};
    if (!String(body.origin || '').trim() || !String(body.destination || '').trim()) {
      res.status(400).json({ detail: 'Trip origin and destination are required.' });
      return;
    }
    const trips = addUserTrip(req.authUser!.id, {
      date: String(body.date || new Date().toLocaleDateString('en-US', { month: 'short', day: '2-digit', year: 'numeric' })),
      origin: String(body.origin),
      destination: String(body.destination),
      distanceKm: Number(body.distanceKm ?? 0),
      travelTime: String(body.travelTime || '—'),
      energyConsumedKwh: Number(body.energyConsumedKwh ?? 0),
      efficiencyWhKm: Number(body.efficiencyWhKm ?? 0),
      chargingTimeMin: Number(body.chargingTimeMin ?? 0),
      chargingCost: Number(body.chargingCost ?? 0),
      startingSOC: Number(body.startingSOC ?? 0),
      arrivalSOC: Number(body.arrivalSOC ?? 0),
      chargerUsed: body.chargerUsed ? String(body.chargerUsed) : undefined,
      vehicleModel: String(body.vehicleModel || 'Configured EV'),
      routeProvider: body.routeProvider ? String(body.routeProvider) : undefined,
      isLiveRoute: Boolean(body.isLiveRoute),
    });
    res.status(201).json({ trips });
  });

  app.delete('/api/user/trips/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const trips = deleteUserTrip(req.authUser!.id, String(req.params.id));
    res.json({ trips });
  });

  // Intelligence & Prediction Endpoints
  app.post('/api/battery-health/analyze', (req: Request, res: Response) => {
    try {
      res.json(analyzeBatteryHealth(req.body || {}));
    } catch (err: unknown) {
      res.status(422).json({ detail: err instanceof Error ? err.message : 'Invalid battery health request' });
    }
  });

  app.get('/api/battery-health/summary/:vehicleId', (req: Request, res: Response) => {
    try {
      const vehicleId = String(req.params.vehicleId || 'v-nexon-ev-max');
      res.json(analyzeBatteryHealth({ vehicle_id: vehicleId }));
    } catch (err: unknown) {
      res.status(422).json({ detail: err instanceof Error ? err.message : 'Invalid vehicle ID' });
    }
  });

  app.post('/api/regen/analyze', (req: Request, res: Response) => {
    try {
      const body = req.body || {};
      const vehicle = body.vehicle_id ? getVehicleById(String(body.vehicle_id)) : null;
      const curbWeight = Number(body.curb_weight_kg ?? vehicle?.curb_weight_kg ?? 1400);
      const maxRegenKw = Number(
        body.max_regen_power_kw ??
          (vehicle ? Math.min(150, Math.max(35, vehicle.max_charging_speed * 0.9)) : 55)
      );
      const nominalV = Number(body.nominal_voltage ?? vehicle?.nominal_voltage ?? 320);

      const energyResult = predictEnergy({
        distance_km: Number(body.distance_km ?? 142),
        current_soc_percent: Number(body.current_soc_percent ?? 62),
        battery_capacity_kwh: Number(body.battery_capacity_kwh ?? 40.5),
        vehicle_efficiency_km_kwh: Number(body.vehicle_efficiency_km_kwh ?? 6.8),
        avg_speed_kmh: Number(body.avg_speed_kmh ?? 72),
        traffic_factor: Number(body.traffic_factor ?? 1.1),
        elevation_gain_m: Number(body.elevation_gain_m ?? 180),
        elevation_loss_m: Number(body.elevation_loss_m ?? 140),
        rain_level_mm: Number(body.rain_level_mm ?? 0),
        temperature_c: Number(body.temperature_c ?? 29),
        ac_enabled: body.ac_enabled ?? true,
        include_regen: true,
        curb_weight_kg: curbWeight,
        road_condition: String(body.road_condition || 'good'),
        num_stops: Number(body.num_stops ?? 3),
        regen_level: String(body.regen_level || 'standard'),
        max_regen_power_kw: maxRegenKw,
        nominal_voltage: nominalV,
      });

      const regenDetails = estimateRegenRecovery({
        gross_energy_kwh: energyResult.gross_energy_consumption_kwh,
        distance_km: Number(body.distance_km ?? 142),
        current_soc_percent: Number(body.current_soc_percent ?? 62),
        battery_capacity_kwh: Number(body.battery_capacity_kwh ?? 40.5),
        vehicle_efficiency_km_kwh: Number(body.vehicle_efficiency_km_kwh ?? 6.8),
        elevation_loss_m: Number(body.elevation_loss_m ?? 140),
        avg_speed_kmh: Number(body.avg_speed_kmh ?? 72),
        traffic_factor: Number(body.traffic_factor ?? 1.1),
        num_stops: Number(body.num_stops ?? 3),
        curb_weight_kg: curbWeight,
        rain_level_mm: Number(body.rain_level_mm ?? 0),
        road_condition: String(body.road_condition || 'good'),
        regen_level: String(body.regen_level || 'standard'),
        temperature_c: Number(body.temperature_c ?? 29),
        max_regen_power_kw: maxRegenKw,
        nominal_voltage: nominalV,
      });

      res.json({
        gross_energy_kwh: energyResult.gross_energy_consumption_kwh,
        net_energy_kwh: regenDetails.net_energy_kwh,
        expected_arrival_soc_percent: regenDetails.arrival_soc_with_regen_percent,
        ml_model_used: energyResult.ml_model_used,
        regen_intelligence: regenDetails,
      });
    } catch (err: unknown) {
      res.status(422).json({ detail: err instanceof Error ? err.message : 'Invalid regen analysis request' });
    }
  });

  app.post('/api/maintenance/diagnose', (req: Request, res: Response) => {
    try {
      const body = req.body || {};
      res.json(
        diagnoseVehicleMaintenance({
          vehicle_id: body.vehicle_id,
          observed_distance_km: Number(body.observed_distance_km ?? 142),
          observed_energy_kwh: Number(body.observed_energy_kwh ?? 21),
          expected_efficiency_km_kwh: Number(body.expected_efficiency_km_kwh ?? 6.8),
          battery_temp_c: body.battery_temp_c !== undefined ? Number(body.battery_temp_c) : undefined,
          ambient_temp_c: body.ambient_temp_c !== undefined ? Number(body.ambient_temp_c) : undefined,
          tire_pressure_psi: body.tire_pressure_psi !== undefined ? Number(body.tire_pressure_psi) : undefined,
          cell_voltage_delta_mv:
            body.cell_voltage_delta_mv !== undefined ? Number(body.cell_voltage_delta_mv) : undefined,
          regen_efficiency_percent:
            body.regen_efficiency_percent !== undefined ? Number(body.regen_efficiency_percent) : undefined,
          auxiliary_load_kw: body.auxiliary_load_kw !== undefined ? Number(body.auxiliary_load_kw) : undefined,
          recent_efficiency_history: Array.isArray(body.recent_efficiency_history)
            ? body.recent_efficiency_history.map(Number)
            : undefined,
        })
      );
    } catch (err: unknown) {
      res.status(422).json({ detail: err instanceof Error ? err.message : 'Invalid maintenance diagnostics request' });
    }
  });

  app.post('/api/hazards/analyze', async (req: Request, res: Response) => {
    try {
      const result = await analyzeHazards(req.body || {});
      res.json(result);
    } catch (err: unknown) {
      res.status(422).json({ detail: err instanceof Error ? err.message : 'Invalid hazard analysis request' });
    }
  });

  app.post('/api/driving-behaviour/analyze', (req: Request, res: Response) => {
    try {
      res.json(analyzeDrivingBehaviour(req.body || {}));
    } catch (err: unknown) {
      res.status(422).json({ detail: err instanceof Error ? err.message : 'Invalid driving behaviour request' });
    }
  });

  app.post('/api/range/predict', (req: Request, res: Response) => {
    try {
      const body = req.body || {};
      res.json(
        estimateRange({
          battery_capacity_kwh: Number(body.battery_capacity_kwh ?? 40.5),
          current_soc_percent: Number(body.current_soc_percent ?? 62),
          vehicle_efficiency_km_kwh: Number(body.vehicle_efficiency_km_kwh ?? 6.8),
          traffic_factor: Number(body.traffic_factor ?? 1.0),
          weather_factor: Number(body.weather_factor ?? 1.0),
          elevation_factor: Number(body.elevation_factor ?? 1.0),
          speed_factor: Number(body.speed_factor ?? 1.0),
          ac_factor: Number(body.ac_factor ?? 1.08),
          safety_reserve_percent: Number(body.safety_reserve_percent ?? 18),
          temperature_c: body.temperature_c !== undefined ? Number(body.temperature_c) : undefined,
          elevation_loss_m: Number(body.elevation_loss_m ?? 0),
          regen_level: body.regen_level,
          soh_percent: body.soh_percent !== undefined ? Number(body.soh_percent) : 100,
          driving_behaviour_score:
            body.driving_behaviour_score !== undefined ? Number(body.driving_behaviour_score) : undefined,
          historical_efficiency_km_kwh:
            body.historical_efficiency_km_kwh !== undefined
              ? Number(body.historical_efficiency_km_kwh)
              : undefined,
          planned_distance_km:
            body.planned_distance_km !== undefined ? Number(body.planned_distance_km) : undefined,
          road_condition: body.road_condition,
          elevation_gain_m: Number(body.elevation_gain_m ?? 0),
        })
      );
    } catch (err: unknown) {
      res.status(422).json({ detail: err instanceof Error ? err.message : 'Invalid range prediction request' });
    }
  });

  app.post('/api/energy/predict', (req: Request, res: Response) => {
    try {
      const body = req.body || {};
      res.json(
        predictEnergy({
          distance_km: Number(body.distance_km ?? 142),
          current_soc_percent: Number(body.current_soc_percent ?? 62),
          battery_capacity_kwh: Number(body.battery_capacity_kwh ?? 40.5),
          vehicle_efficiency_km_kwh: Number(body.vehicle_efficiency_km_kwh ?? 6.8),
          avg_speed_kmh: Number(body.avg_speed_kmh ?? 75),
          traffic_factor: Number(body.traffic_factor ?? 1.0),
          weather_factor: Number(body.weather_factor ?? 1.0),
          elevation_gain_m: Number(body.elevation_gain_m ?? 120),
          elevation_loss_m: Number(body.elevation_loss_m ?? 0),
          rain_level_mm: Number(body.rain_level_mm ?? 0),
          temperature_c: Number(body.temperature_c ?? 29),
          ac_enabled: body.ac_enabled ?? true,
          include_regen: body.include_regen ?? true,
          safety_reserve_percent: Number(body.safety_reserve_percent ?? 18),
        })
      );
    } catch (err: unknown) {
      res.status(422).json({ detail: err instanceof Error ? err.message : 'Invalid energy prediction request' });
    }
  });

  app.post('/api/route/compare', (req: Request, res: Response) => {
    try {
      res.json(compareRoutes(req.body || {}));
    } catch (err: unknown) {
      res.status(422).json({ detail: err instanceof Error ? err.message : 'Invalid route comparison request' });
    }
  });

  // Reference Data Endpoints
  app.get('/api/vehicles', (_req: Request, res: Response) => {
    res.json(getVehicles());
  });

  app.get('/api/charging/stations', (_req: Request, res: Response) => {
    res.json(getChargingStations());
  });

  app.get('/api/trips', (_req: Request, res: Response) => {
    res.json(getTripsHistory());
  });

  // Live Geospatial, Weather & Elevation Proxy Routes (Never leak secrets)
  app.get('/api/geo/weather', async (req: Request, res: Response) => {
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);
    if (!isValidLatLng(lat, lng)) {
      res.status(400).json({ detail: 'Valid lat and lng query parameters are required.' });
      return;
    }
    try {
      const data = await fetchOpenMeteoWeather(lat, lng);
      res.json(data);
    } catch (err: unknown) {
      res.status(502).json({
        detail: err instanceof Error ? err.message : 'Unable to fetch live weather',
      });
    }
  });

  app.post('/api/geo/elevation', async (req: Request, res: Response) => {
    const points = Array.isArray(req.body?.points) ? req.body.points : [];
    const parsed = points
      .map((p: { lat?: unknown; lng?: unknown }) => ({
        lat: Number(p?.lat),
        lng: Number(p?.lng),
      }))
      .filter((p: { lat: number; lng: number }) => isValidLatLng(p.lat, p.lng));

    if (parsed.length === 0) {
      res.status(400).json({ detail: 'Body must include points: [{lat, lng}, ...].' });
      return;
    }

    try {
      const data = await fetchOpenMeteoElevationProfile(parsed);
      res.json(data);
    } catch (err: unknown) {
      res.status(502).json({
        detail: err instanceof Error ? err.message : 'Unable to fetch elevation profile',
      });
    }
  });

  app.get('/api/geo/geocode', async (req: Request, res: Response) => {
    const q = String(req.query.q || '').trim();
    if (q.length < 2) {
      res.status(400).json({ detail: 'Query parameter q must be at least 2 characters.' });
      return;
    }
    try {
      const results = await geocodeWithNominatimFallback(q);
      res.json({ provider: 'OpenStreetMap Nominatim (Fallback)', results });
    } catch (err: unknown) {
      res.status(502).json({
        detail: err instanceof Error ? err.message : 'Fallback geocoding unavailable',
      });
    }
  });

  app.get('/api/geo/reverse-geocode', async (req: Request, res: Response) => {
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);
    if (!isValidLatLng(lat, lng)) {
      res.status(400).json({ detail: 'Valid lat and lng query parameters are required.' });
      return;
    }
    try {
      const result = await reverseGeocodeWithNominatimFallback(lat, lng);
      res.json(result);
    } catch (err: unknown) {
      res.status(502).json({
        detail: err instanceof Error ? err.message : 'Fallback reverse geocoding unavailable',
      });
    }
  });

  app.get('/api/geo/overpass-chargers', async (req: Request, res: Response) => {
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);
    const radius = req.query.radius ? Number(req.query.radius) : 20000;
    if (!isValidLatLng(lat, lng)) {
      res.status(400).json({ detail: 'Valid lat and lng query parameters are required.' });
      return;
    }
    try {
      const stations = await fetchOverpassChargersFallback(lat, lng, radius);
      res.json({
        provider: 'OpenStreetMap Overpass API (Fallback)',
        timestamp: new Date().toISOString(),
        stations,
      });
    } catch (err: unknown) {
      res.status(502).json({
        detail: err instanceof Error ? err.message : 'Fallback charger lookup unavailable',
      });
    }
  });

  // Unknown API routes return JSON 404
  app.use('/api', (req: Request, res: Response) => {
    res.status(404).json({
      detail: `API endpoint '${req.originalUrl}' not found.`,
      error_code: 'NOT_FOUND',
    });
  });

  // Frontend serving: Vite middleware in development, static dist/ in production
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(DIST_DIR)) {
    app.use(express.static(DIST_DIR));
    app.use((_req: Request, res: Response) => {
      res.sendFile(path.join(DIST_DIR, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`ZepGO server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start ZepGO server:', err);
  process.exit(1);
});

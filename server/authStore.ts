import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export interface UserPreferences {
  route_preference: string;
  charging_preference: string;
  safety_reserve_percent: number;
  units: 'km' | 'mi';
  preferred_connector: string;
  offline_cache_mode: boolean;
  notifications: {
    batteryAlerts: boolean;
    chargerQueueAlerts: boolean;
    trafficAlerts: boolean;
    backupChargerAlerts: boolean;
  };
}

export interface StoredVehicleRecord {
  id: string;
  brand: string;
  model: string;
  soc: number;
  batteryCapacity: number;
  efficiency: number; // Wh/km
  connectorType: string;
  maxChargingSpeed: number;
  status: 'Active' | 'Connected' | 'Idle';
  currentLocation: string;
  vehicleStatus: 'Normal' | 'Warning' | 'Maintenance';
  isPreset: boolean;
  socSource: 'user_entered' | 'bms';
  updatedAt: string;
}

export interface StoredTripRecord {
  id: string;
  date: string;
  origin: string;
  destination: string;
  distanceKm: number;
  travelTime: string;
  energyConsumedKwh: number;
  efficiencyWhKm: number;
  chargingTimeMin: number;
  chargingCost: number;
  startingSOC: number;
  arrivalSOC: number;
  chargerUsed?: string;
  vehicleModel: string;
  routeProvider?: string;
  isLiveRoute?: boolean;
  createdAt: string;
}

export interface PublicUser {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: string;
  active_vehicle_id: string | null;
  preferences: UserPreferences;
  created_at: string;
  updated_at: string;
}

interface InternalUserRecord extends PublicUser {
  password_hash: string;
  password_salt: string;
  reset_code_hash?: string | null;
  reset_code_expires_at?: number | null;
}

interface StoreSchema {
  users: Record<string, InternalUserRecord>; // keyed by user id
  emailIndex: Record<string, string>; // lowercase email -> user id
  vehiclesByUser: Record<string, StoredVehicleRecord[]>;
  tripsByUser: Record<string, StoredTripRecord[]>;
  revokedJtis: Record<string, number>; // jti -> expiry timestamp ms
}

const DATA_DIR = path.resolve(process.cwd(), '.data');
const STORE_PATH = path.join(DATA_DIR, 'zepgo-store.json');
const SECRET_PATH = path.join(DATA_DIR, '.session-secret');
const TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const RESET_CODE_TTL_MS = 15 * 60 * 1000;

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
  }
}

function getSigningSecret(): string {
  if (process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length >= 16) {
    return process.env.SESSION_SECRET.trim();
  }
  ensureDataDir();
  if (fs.existsSync(SECRET_PATH)) {
    const existing = fs.readFileSync(SECRET_PATH, 'utf8').trim();
    if (existing.length >= 32) return existing;
  }
  const generated = crypto.randomBytes(32).toString('hex');
  fs.writeFileSync(SECRET_PATH, generated, { mode: 0o600 });
  return generated;
}

function loadStore(): StoreSchema {
  ensureDataDir();
  if (!fs.existsSync(STORE_PATH)) {
    const initial: StoreSchema = {
      users: {},
      emailIndex: {},
      vehiclesByUser: {},
      tripsByUser: {},
      revokedJtis: {},
    };
    fs.writeFileSync(STORE_PATH, JSON.stringify(initial, null, 2), { mode: 0o600 });
    return initial;
  }
  try {
    const raw = fs.readFileSync(STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<StoreSchema>;
    return {
      users: parsed.users || {},
      emailIndex: parsed.emailIndex || {},
      vehiclesByUser: parsed.vehiclesByUser || {},
      tripsByUser: parsed.tripsByUser || {},
      revokedJtis: parsed.revokedJtis || {},
    };
  } catch {
    return {
      users: {},
      emailIndex: {},
      vehiclesByUser: {},
      tripsByUser: {},
      revokedJtis: {},
    };
  }
}

function saveStore(store: StoreSchema): void {
  ensureDataDir();
  const now = Date.now();
  for (const [jti, exp] of Object.entries(store.revokedJtis)) {
    if (exp < now) delete store.revokedJtis[jti];
  }
  const tmpPath = `${STORE_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(store, null, 2), { mode: 0o600 });
  fs.renameSync(tmpPath, STORE_PATH);
}

function hashPassword(password: string, salt: string): string {
  return crypto.scryptSync(password, salt, 64).toString('hex');
}

function verifyPassword(password: string, salt: string, storedHash: string): boolean {
  const computed = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(storedHash, 'hex');
  if (computed.length !== expected.length) return false;
  return crypto.timingSafeEqual(computed, expected);
}

export function defaultPreferences(): UserPreferences {
  return {
    route_preference: 'Fastest Route',
    charging_preference: 'Fastest Chargers',
    safety_reserve_percent: 18,
    units: 'km',
    preferred_connector: 'CCS2',
    offline_cache_mode: true,
    notifications: {
      batteryAlerts: true,
      chargerQueueAlerts: true,
      trafficAlerts: true,
      backupChargerAlerts: true,
    },
  };
}

function sanitizeUser(record: InternalUserRecord): PublicUser {
  return {
    id: record.id,
    name: record.name,
    email: record.email,
    phone: record.phone,
    role: record.role,
    active_vehicle_id: record.active_vehicle_id,
    preferences: record.preferences,
    created_at: record.created_at,
    updated_at: record.updated_at,
  };
}

interface TokenPayload {
  uid: string;
  email: string;
  jti: string;
  exp: number;
}

function issueToken(user: PublicUser): string {
  const payload: TokenPayload = {
    uid: user.id,
    email: user.email,
    jti: crypto.randomUUID(),
    exp: Date.now() + TOKEN_TTL_MS,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(encodedPayload)
    .digest('base64url');
  return `${encodedPayload}.${sig}`;
}

export function verifySessionToken(token: string): PublicUser | null {
  if (!token || !token.includes('.')) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encodedPayload, providedSig] = parts;
  if (!encodedPayload || !providedSig) return null;

  const expectedSig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(encodedPayload)
    .digest('base64url');

  const bufA = Buffer.from(providedSig, 'utf8');
  const bufB = Buffer.from(expectedSig, 'utf8');
  if (bufA.length !== bufB.length || !crypto.timingSafeEqual(bufA, bufB)) {
    return null;
  }

  let payload: TokenPayload;
  try {
    payload = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8')) as TokenPayload;
  } catch {
    return null;
  }

  if (!payload.uid || !payload.jti || !payload.exp || payload.exp < Date.now()) {
    return null;
  }

  const store = loadStore();
  if (store.revokedJtis[payload.jti]) {
    return null;
  }

  const record = store.users[payload.uid];
  if (!record) return null;
  return sanitizeUser(record);
}

export function revokeToken(token: string): void {
  const parts = token.split('.');
  if (parts.length !== 2) return;
  try {
    const payload = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8')) as TokenPayload;
    if (!payload.jti) return;
    const store = loadStore();
    store.revokedJtis[payload.jti] = payload.exp || Date.now() + TOKEN_TTL_MS;
    saveStore(store);
  } catch {
    // Ignore malformed tokens during logout
  }
}

export function isValidEmailFormat(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export function registerAccount(input: {
  name: string;
  email: string;
  password: string;
  phone?: string;
  initialVehicle?: Partial<StoredVehicleRecord>;
}): { ok: true; user: PublicUser; token: string; vehicles: StoredVehicleRecord[] } | { ok: false; status: number; detail: string } {
  const name = input.name.trim();
  const email = input.email.trim().toLowerCase();
  const password = input.password;

  if (name.length < 2) {
    return { ok: false, status: 400, detail: 'Please enter your full name (at least 2 characters).' };
  }
  if (!isValidEmailFormat(email)) {
    return { ok: false, status: 400, detail: 'Please provide a valid email address.' };
  }
  if (!password || password.length < 6) {
    return { ok: false, status: 400, detail: 'Password must be at least 6 characters long.' };
  }

  const store = loadStore();
  if (store.emailIndex[email]) {
    return { ok: false, status: 409, detail: 'An account with this email address already exists.' };
  }

  const uid = `usr_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = hashPassword(password, salt);
  const nowIso = new Date().toISOString();

  const vehicles: StoredVehicleRecord[] = [];
  let activeVehicleId: string | null = null;

  if (input.initialVehicle && input.initialVehicle.brand && input.initialVehicle.model) {
    const vehId = `veh_${crypto.randomUUID().replace(/-/g, '').slice(0, 10)}`;
    const newVeh: StoredVehicleRecord = {
      id: vehId,
      brand: String(input.initialVehicle.brand).trim(),
      model: String(input.initialVehicle.model).trim(),
      soc: Math.min(100, Math.max(5, Number(input.initialVehicle.soc ?? 75))),
      batteryCapacity: Math.max(10, Number(input.initialVehicle.batteryCapacity ?? 40.5)),
      efficiency: Math.max(80, Number(input.initialVehicle.efficiency ?? 147)),
      connectorType: String(input.initialVehicle.connectorType || 'CCS2'),
      maxChargingSpeed: Math.max(3, Number(input.initialVehicle.maxChargingSpeed ?? 50)),
      status: 'Active',
      currentLocation: 'Manual Input',
      vehicleStatus: 'Normal',
      isPreset: Boolean(input.initialVehicle.isPreset),
      socSource: 'user_entered',
      updatedAt: nowIso,
    };
    vehicles.push(newVeh);
    activeVehicleId = vehId;
  }

  const record: InternalUserRecord = {
    id: uid,
    name,
    email,
    phone: (input.phone || '').trim(),
    role: 'driver',
    active_vehicle_id: activeVehicleId,
    preferences: defaultPreferences(),
    created_at: nowIso,
    updated_at: nowIso,
    password_hash: hash,
    password_salt: salt,
    reset_code_hash: null,
    reset_code_expires_at: null,
  };

  store.users[uid] = record;
  store.emailIndex[email] = uid;
  store.vehiclesByUser[uid] = vehicles;
  store.tripsByUser[uid] = [];
  saveStore(store);

  const publicUser = sanitizeUser(record);
  const token = issueToken(publicUser);
  return { ok: true, user: publicUser, token, vehicles };
}

export function loginAccount(input: {
  email: string;
  password: string;
}): { ok: true; user: PublicUser; token: string } | { ok: false; status: number; detail: string } {
  const email = input.email.trim().toLowerCase();
  const password = input.password;

  if (!isValidEmailFormat(email)) {
    return { ok: false, status: 400, detail: 'Please enter a valid email address.' };
  }
  if (!password) {
    return { ok: false, status: 400, detail: 'Password is required.' };
  }

  const store = loadStore();
  const uid = store.emailIndex[email];
  if (!uid || !store.users[uid]) {
    return { ok: false, status: 401, detail: 'Invalid email address or password.' };
  }

  const record = store.users[uid];
  if (!verifyPassword(password, record.password_salt, record.password_hash)) {
    return { ok: false, status: 401, detail: 'Invalid email address or password.' };
  }

  const publicUser = sanitizeUser(record);
  const token = issueToken(publicUser);
  return { ok: true, user: publicUser, token };
}

export function requestPasswordReset(emailRaw: string): {
  ok: boolean;
  status: number;
  detail: string;
  devResetCode?: string;
} {
  const email = emailRaw.trim().toLowerCase();
  if (!isValidEmailFormat(email)) {
    return { ok: false, status: 400, detail: 'Please enter a valid email address.' };
  }

  const store = loadStore();
  const uid = store.emailIndex[email];
  if (!uid || !store.users[uid]) {
    return {
      ok: false,
      status: 404,
      detail: 'No account found with that email address.',
    };
  }

  const code = String(crypto.randomInt(100000, 999999));
  const codeHash = crypto.createHash('sha256').update(code).digest('hex');
  store.users[uid].reset_code_hash = codeHash;
  store.users[uid].reset_code_expires_at = Date.now() + RESET_CODE_TTL_MS;
  saveStore(store);

  return {
    ok: true,
    status: 200,
    detail:
      'Local verification code generated (no external SMTP mail server is configured in this workspace).',
    devResetCode: code,
  };
}

export function completePasswordReset(input: {
  email: string;
  code: string;
  newPassword: string;
}): { ok: boolean; status: number; detail: string } {
  const email = input.email.trim().toLowerCase();
  const code = input.code.trim();
  const newPassword = input.newPassword;

  if (!isValidEmailFormat(email)) {
    return { ok: false, status: 400, detail: 'Invalid email address.' };
  }
  if (!newPassword || newPassword.length < 6) {
    return { ok: false, status: 400, detail: 'New password must be at least 6 characters.' };
  }

  const store = loadStore();
  const uid = store.emailIndex[email];
  const record = uid ? store.users[uid] : undefined;
  if (!record || !record.reset_code_hash || !record.reset_code_expires_at) {
    return { ok: false, status: 400, detail: 'No active password reset request for this account.' };
  }

  if (record.reset_code_expires_at < Date.now()) {
    return { ok: false, status: 400, detail: 'Verification code has expired. Request a new one.' };
  }

  const providedHash = crypto.createHash('sha256').update(code).digest('hex');
  const bufA = Buffer.from(providedHash, 'hex');
  const bufB = Buffer.from(record.reset_code_hash, 'hex');
  if (bufA.length !== bufB.length || !crypto.timingSafeEqual(bufA, bufB)) {
    return { ok: false, status: 400, detail: 'Invalid verification code.' };
  }

  const nextSalt = crypto.randomBytes(16).toString('hex');
  record.password_salt = nextSalt;
  record.password_hash = hashPassword(newPassword, nextSalt);
  record.reset_code_hash = null;
  record.reset_code_expires_at = null;
  record.updated_at = new Date().toISOString();
  saveStore(store);

  return { ok: true, status: 200, detail: 'Password updated successfully. You can now sign in.' };
}

export function updateUserProfile(
  uid: string,
  patch: {
    name?: string;
    phone?: string;
    active_vehicle_id?: string | null;
    preferences?: Partial<UserPreferences>;
  }
): PublicUser | null {
  const store = loadStore();
  const record = store.users[uid];
  if (!record) return null;

  if (typeof patch.name === 'string' && patch.name.trim().length >= 2) {
    record.name = patch.name.trim();
  }
  if (typeof patch.phone === 'string') {
    record.phone = patch.phone.trim();
  }
  if (patch.active_vehicle_id !== undefined) {
    record.active_vehicle_id = patch.active_vehicle_id;
  }
  if (patch.preferences) {
    const reserveRaw = patch.preferences.safety_reserve_percent;
    const reserve =
      typeof reserveRaw === 'number' && Number.isFinite(reserveRaw)
        ? Math.min(35, Math.max(10, Math.round(reserveRaw)))
        : record.preferences.safety_reserve_percent;

    record.preferences = {
      ...record.preferences,
      ...patch.preferences,
      safety_reserve_percent: reserve,
      notifications: {
        ...record.preferences.notifications,
        ...(patch.preferences.notifications || {}),
      },
    };
  }
  record.updated_at = new Date().toISOString();
  saveStore(store);
  return sanitizeUser(record);
}

export function getUserVehicles(uid: string): StoredVehicleRecord[] {
  const store = loadStore();
  return store.vehiclesByUser[uid] || [];
}

export function addUserVehicle(
  uid: string,
  input: Partial<StoredVehicleRecord>
): { vehicles: StoredVehicleRecord[]; added: StoredVehicleRecord } {
  const store = loadStore();
  const list = store.vehiclesByUser[uid] || [];
  const vehId = `veh_${crypto.randomUUID().replace(/-/g, '').slice(0, 10)}`;
  const nowIso = new Date().toISOString();
  const isFirst = list.length === 0;

  const added: StoredVehicleRecord = {
    id: vehId,
    brand: String(input.brand || 'EV').trim(),
    model: String(input.model || 'Custom Model').trim(),
    soc: Math.min(100, Math.max(5, Number(input.soc ?? 75))),
    batteryCapacity: Math.max(10, Number(input.batteryCapacity ?? 40.5)),
    efficiency: Math.max(80, Number(input.efficiency ?? 147)),
    connectorType: String(input.connectorType || 'CCS2'),
    maxChargingSpeed: Math.max(3, Number(input.maxChargingSpeed ?? 50)),
    status: isFirst ? 'Active' : 'Idle',
    currentLocation: String(input.currentLocation || 'Manual Input'),
    vehicleStatus: 'Normal',
    isPreset: Boolean(input.isPreset),
    socSource: 'user_entered',
    updatedAt: nowIso,
  };

  const nextList = [...list, added];
  store.vehiclesByUser[uid] = nextList;
  if (isFirst && store.users[uid]) {
    store.users[uid].active_vehicle_id = vehId;
    store.users[uid].updated_at = nowIso;
  }
  saveStore(store);
  return { vehicles: nextList, added };
}

export function updateUserVehicle(
  uid: string,
  vehicleId: string,
  patch: Partial<StoredVehicleRecord>
): StoredVehicleRecord[] | null {
  const store = loadStore();
  const list = store.vehiclesByUser[uid] || [];
  const idx = list.findIndex((v) => v.id === vehicleId);
  if (idx === -1) return null;

  const current = list[idx];
  const updated: StoredVehicleRecord = {
    ...current,
    ...patch,
    id: current.id,
    soc: patch.soc !== undefined ? Math.min(100, Math.max(1, Number(patch.soc))) : current.soc,
    batteryCapacity:
      patch.batteryCapacity !== undefined
        ? Math.max(5, Number(patch.batteryCapacity))
        : current.batteryCapacity,
    efficiency:
      patch.efficiency !== undefined ? Math.max(60, Number(patch.efficiency)) : current.efficiency,
    updatedAt: new Date().toISOString(),
  };

  list[idx] = updated;
  store.vehiclesByUser[uid] = list;
  saveStore(store);
  return list;
}

export function setUserActiveVehicle(uid: string, vehicleId: string): StoredVehicleRecord[] | null {
  const store = loadStore();
  const list = store.vehiclesByUser[uid] || [];
  if (!list.some((v) => v.id === vehicleId)) return null;

  const next = list.map((v) => ({
    ...v,
    status: (v.id === vehicleId ? 'Active' : 'Idle') as 'Active' | 'Connected' | 'Idle',
  }));
  store.vehiclesByUser[uid] = next;
  if (store.users[uid]) {
    store.users[uid].active_vehicle_id = vehicleId;
    store.users[uid].updated_at = new Date().toISOString();
  }
  saveStore(store);
  return next;
}

export function deleteUserVehicle(uid: string, vehicleId: string): StoredVehicleRecord[] | null {
  const store = loadStore();
  const list = store.vehiclesByUser[uid] || [];
  const filtered = list.filter((v) => v.id !== vehicleId);
  if (filtered.length === list.length) return null;

  if (filtered.length > 0 && !filtered.some((v) => v.status === 'Active')) {
    filtered[0] = { ...filtered[0], status: 'Active' };
  }
  store.vehiclesByUser[uid] = filtered;
  if (store.users[uid]) {
    const active = filtered.find((v) => v.status === 'Active') || filtered[0] || null;
    store.users[uid].active_vehicle_id = active ? active.id : null;
    store.users[uid].updated_at = new Date().toISOString();
  }
  saveStore(store);
  return filtered;
}

export function getUserTrips(uid: string): StoredTripRecord[] {
  const store = loadStore();
  return store.tripsByUser[uid] || [];
}

export function addUserTrip(
  uid: string,
  input: Omit<StoredTripRecord, 'id' | 'createdAt'>
): StoredTripRecord[] {
  const store = loadStore();
  const list = store.tripsByUser[uid] || [];
  const nextItem: StoredTripRecord = {
    ...input,
    id: `trip_${crypto.randomUUID().replace(/-/g, '').slice(0, 10)}`,
    createdAt: new Date().toISOString(),
  };
  const nextList = [nextItem, ...list].slice(0, 100);
  store.tripsByUser[uid] = nextList;
  saveStore(store);
  return nextList;
}

export function deleteUserTrip(uid: string, tripId: string): StoredTripRecord[] {
  const store = loadStore();
  const list = store.tripsByUser[uid] || [];
  const next = list.filter((t) => t.id !== tripId);
  store.tripsByUser[uid] = next;
  saveStore(store);
  return next;
}

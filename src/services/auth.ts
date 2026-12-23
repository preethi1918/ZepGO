import { apiRequest, getAuthToken, setAuthToken } from './api';
import { storage } from '../utils/storage';

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  phone?: string;
  role: string;
  active_vehicle_id: string;
  auth_provider?: string;
  preferences: {
    route_preference: string;
    charging_preference: string;
    safety_reserve_percent: number;
    preferred_networks: string[];
    ac_usage_level: string;
    payload_passengers: number;
    units?: string;
    preferred_connector?: string;
    notifications?: Record<string, boolean>;
    offline_cache_mode?: boolean;
  };
}

interface AuthApiResponse {
  status: string;
  message: string;
  token?: string;
  user: UserProfile;
}

const STORAGE_KEY = 'zepgo_active_user';

export const DEFAULT_USER: UserProfile = {
  id: 'usr-preethi',
  name: 'Preethi',
  email: 'preethi@zepgo.in',
  phone: '+91 98401 23456',
  role: 'driver',
  active_vehicle_id: 'v-nexon-ev-max',
  preferences: {
    route_preference: 'fastest',
    charging_preference: 'fast_charging',
    safety_reserve_percent: 18,
    preferred_networks: ['Zeon Charging', 'Tata Power', 'Relux', 'ChargeZone'],
    ac_usage_level: 'medium',
    payload_passengers: 2,
  },
};

export class AuthService {
  static getCurrentUser(): UserProfile {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored) return JSON.parse(stored);
    } catch {
      // fallback
    }
    return DEFAULT_USER;
  }

  static saveUser(user: UserProfile, token?: string) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(user));
      if (token) {
        setAuthToken(token);
      }
      storage.setAuthenticated(true, {
        id: user.id,
        name: user.name,
        email: user.email,
        vehicleModel: 'ZepGO EV Connected',
      });
      if (user.preferences?.safety_reserve_percent) {
        storage.setSafetyReserve(user.preferences.safety_reserve_percent);
      }
    } catch {
      // ignore
    }
  }

  static async login(
    email: string,
    password: string = 'password123'
  ): Promise<{ success: boolean; user?: UserProfile; isLive: boolean; error?: string }> {
    const res = await apiRequest<AuthApiResponse>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });

    if (res.isLive && res.data?.user) {
      AuthService.saveUser(res.data.user, res.data.token);
      return { success: true, user: res.data.user, isLive: true };
    }

    // Do NOT fake login on HTTP 401/422 credential rejection
    if (res.statusCode && res.statusCode >= 400 && res.statusCode < 500) {
      return {
        success: false,
        isLive: true,
        error: res.error || 'Invalid email or password.',
      };
    }

    // Explicit offline fallback only when backend server is unreachable
    const fallbackUser: UserProfile = {
      ...DEFAULT_USER,
      email,
      name: email.split('@')[0] || 'Driver',
    };
    AuthService.saveUser(fallbackUser);
    return {
      success: true,
      user: fallbackUser,
      isLive: false,
      error: res.error,
    };
  }

  static async register(
    name: string,
    email: string,
    password: string = 'password123'
  ): Promise<{ success: boolean; user?: UserProfile; isLive: boolean; error?: string }> {
    const res = await apiRequest<AuthApiResponse>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ name, email, password }),
    });

    if (res.isLive && res.data?.user) {
      AuthService.saveUser(res.data.user, res.data.token);
      return { success: true, user: res.data.user, isLive: true };
    }

    if (res.statusCode && res.statusCode >= 400 && res.statusCode < 500) {
      return {
        success: false,
        isLive: true,
        error: res.error || 'Registration failed.',
      };
    }

    const fallbackUser: UserProfile = {
      ...DEFAULT_USER,
      name,
      email,
      id: `usr-${Date.now()}`,
    };
    AuthService.saveUser(fallbackUser);
    return {
      success: true,
      user: fallbackUser,
      isLive: false,
      error: res.error,
    };
  }

  static async fetchProfile(): Promise<UserProfile | null> {
    if (!getAuthToken()) return null;
    const res = await apiRequest<UserProfile>('/api/auth/me');
    if (res.isLive && res.data) {
      AuthService.saveUser(res.data);
      return res.data;
    }
    if (res.statusCode === 401) {
      AuthService.logout();
    }
    return null;
  }

  static logout() {
    try {
      localStorage.removeItem(STORAGE_KEY);
      setAuthToken(null);
      storage.clearAuth();
    } catch {
      // ignore
    }
  }
}

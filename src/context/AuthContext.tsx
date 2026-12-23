import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type {
  AuthContextType,
  RegisterPayload,
  TripHistoryRecord,
  User,
  UserPreferences,
  Vehicle,
} from '../types';
import { storage } from '../utils/storage';
import { API_BASE_URL } from '../services/api';

const AuthContext = createContext<AuthContextType | undefined>(undefined);

async function authFetch<T>(url: string, options: RequestInit = {}): Promise<T> {
  const token = storage.getAuthToken();
  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  const targetUrl = url.startsWith('/') ? `${API_BASE_URL}${url}` : url;
  const res = await fetch(targetUrl, { ...options, headers });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((json as { detail?: string }).detail || `Request failed (${res.status})`);
  }
  return json as T;
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [trips, setTrips] = useState<TripHistoryRecord[]>([]);
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [authError, setAuthError] = useState<string | null>(null);

  const loadWorkspaceData = useCallback(async (currentUser: User, token?: string) => {
    storage.setCurrentUserSession(currentUser, token);
    const [vehRes, tripRes] = await Promise.all([
      authFetch<{ vehicles: Vehicle[] }>('/api/user/vehicles'),
      authFetch<{ trips: TripHistoryRecord[] }>('/api/user/trips'),
    ]);
    const list = vehRes.vehicles || [];
    const tripList = tripRes.trips || [];
    storage.setGarageVehicles(list);
    storage.setTripHistory(tripList);
    if (currentUser.preferences?.safety_reserve_percent) {
      storage.setSafetyReserve(currentUser.preferences.safety_reserve_percent);
    }
    setUser(currentUser);
    setVehicles(list);
    setTrips(tripList);
    setIsAuthenticated(true);
  }, []);

  // Verify session token against backend on initial mount / page refresh
  useEffect(() => {
    let cancelled = false;
    const restoreSession = async () => {
      const token = storage.getAuthToken();
      if (!token) {
        if (!cancelled) {
          storage.clearAuth();
          setIsAuthenticated(false);
          setUser(null);
          setVehicles([]);
          setTrips([]);
          setIsLoading(false);
        }
        return;
      }

      try {
        const me = await authFetch<{ user: User }>('/api/auth/me');
        if (!cancelled && me.user) {
          await loadWorkspaceData(me.user, token);
        }
      } catch {
        if (!cancelled) {
          storage.clearAuth();
          setIsAuthenticated(false);
          setUser(null);
          setVehicles([]);
          setTrips([]);
        }
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    };

    void restoreSession();
    return () => {
      cancelled = true;
    };
  }, [loadWorkspaceData]);

  // Cross-tab logout sync
  useEffect(() => {
    const handleStorageChange = (e: StorageEvent) => {
      if (e.key === 'zepgo_auth_token' && !e.newValue) {
        setIsAuthenticated(false);
        setUser(null);
        setVehicles([]);
        setTrips([]);
      }
    };
    window.addEventListener('storage', handleStorageChange);
    return () => window.removeEventListener('storage', handleStorageChange);
  }, []);

  const login = async (email: string, password: string): Promise<{ ok: boolean; error?: string }> => {
    setAuthError(null);
    setIsLoading(true);
    try {
      const res = await fetch(`${API_BASE_URL}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = (json as { detail?: string }).detail || 'Invalid email or password.';
        setAuthError(msg);
        setIsLoading(false);
        return { ok: false, error: msg };
      }
      const data = json as { token: string; user: User };
      storage.setAuthToken(data.token);
      await loadWorkspaceData(data.user, data.token);
      setIsLoading(false);
      return { ok: true };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to sign in.';
      setAuthError(msg);
      setIsLoading(false);
      return { ok: false, error: msg };
    }
  };

  const register = async (payload: RegisterPayload): Promise<{ ok: boolean; error?: string }> => {
    setAuthError(null);
    setIsLoading(true);
    try {
      const res = await fetch(`${API_BASE_URL}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = (json as { detail?: string }).detail || 'Registration failed.';
        setAuthError(msg);
        setIsLoading(false);
        return { ok: false, error: msg };
      }
      const data = json as { token: string; user: User; vehicles?: Vehicle[] };
      storage.setAuthToken(data.token);
      storage.setCurrentUserSession(data.user, data.token);
      const list = data.vehicles || [];
      storage.setGarageVehicles(list);
      storage.setTripHistory([]);
      storage.setSafetyReserve(data.user.preferences?.safety_reserve_percent ?? 18);
      setUser(data.user);
      setVehicles(list);
      setTrips([]);
      setIsAuthenticated(true);
      setIsLoading(false);
      return { ok: true };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to register account.';
      setAuthError(msg);
      setIsLoading(false);
      return { ok: false, error: msg };
    }
  };

  const logout = async (): Promise<void> => {
    const token = storage.getAuthToken();
    try {
      if (token) {
        await fetch(`${API_BASE_URL}/api/auth/logout`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
        });
      }
    } catch {
      // Always clear local session even if backend call fails
    } finally {
      storage.clearAuth();
      setIsAuthenticated(false);
      setUser(null);
      setVehicles([]);
      setTrips([]);
      setAuthError(null);
    }
  };

  const requestPasswordReset = async (email: string) => {
    try {
      const res = await fetch(`${API_BASE_URL}/api/auth/forgot-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        detail?: string;
        message?: string;
        verification_code_local_preview?: string;
      };
      if (!res.ok) {
        return { ok: false, message: json.detail || 'Could not request password reset.' };
      }
      return {
        ok: true,
        message: json.message || 'Verification code generated.',
        verificationCodePreview: json.verification_code_local_preview,
      };
    } catch (err) {
      return { ok: false, message: err instanceof Error ? err.message : 'Network error.' };
    }
  };

  const resetPassword = async (email: string, code: string, newPassword: string) => {
    try {
      const res = await fetch(`${API_BASE_URL}/api/auth/reset-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, code, newPassword }),
      });
      const json = (await res.json().catch(() => ({}))) as { detail?: string; message?: string };
      if (!res.ok) {
        return { ok: false, message: json.detail || 'Password reset failed.' };
      }
      return { ok: true, message: json.message || 'Password updated.' };
    } catch (err) {
      return { ok: false, message: err instanceof Error ? err.message : 'Network error.' };
    }
  };

  const updateProfile = async (patch: {
    name?: string;
    phone?: string;
    preferences?: Partial<UserPreferences>;
  }): Promise<{ ok: boolean; error?: string }> => {
    try {
      const res = await authFetch<{ user: User }>('/api/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      storage.setCurrentUserSession(res.user);
      if (res.user.preferences?.safety_reserve_percent) {
        storage.setSafetyReserve(res.user.preferences.safety_reserve_percent);
      }
      setUser(res.user);
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Profile update failed.' };
    }
  };

  const refreshWorkspace = async (): Promise<void> => {
    if (!storage.getAuthToken()) return;
    const me = await authFetch<{ user: User }>('/api/auth/me');
    await loadWorkspaceData(me.user);
  };

  const addVehicle = async (input: Partial<Vehicle>): Promise<Vehicle[]> => {
    const res = await authFetch<{ vehicles: Vehicle[] }>('/api/user/vehicles', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    const list = res.vehicles || [];
    storage.setGarageVehicles(list);
    setVehicles(list);
    return list;
  };

  const updateVehicle = async (vehicleId: string, patch: Partial<Vehicle>): Promise<Vehicle[]> => {
    const res = await authFetch<{ vehicles: Vehicle[] }>(`/api/user/vehicles/${encodeURIComponent(vehicleId)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    const list = res.vehicles || [];
    storage.setGarageVehicles(list);
    setVehicles(list);
    return list;
  };

  const setActiveVehicle = async (vehicleId: string): Promise<Vehicle[]> => {
    const res = await authFetch<{ vehicles: Vehicle[] }>(
      `/api/user/vehicles/${encodeURIComponent(vehicleId)}/activate`,
      { method: 'POST' }
    );
    const list = res.vehicles || [];
    storage.setGarageVehicles(list);
    setVehicles(list);
    if (user) {
      const updatedUser = { ...user, active_vehicle_id: vehicleId };
      storage.setCurrentUserSession(updatedUser);
      setUser(updatedUser);
    }
    return list;
  };

  const removeVehicle = async (vehicleId: string): Promise<Vehicle[]> => {
    const res = await authFetch<{ vehicles: Vehicle[] }>(`/api/user/vehicles/${encodeURIComponent(vehicleId)}`, {
      method: 'DELETE',
    });
    const list = res.vehicles || [];
    storage.setGarageVehicles(list);
    setVehicles(list);
    return list;
  };

  const logTrip = async (trip: Omit<TripHistoryRecord, 'id' | 'createdAt'>): Promise<TripHistoryRecord[]> => {
    const res = await authFetch<{ trips: TripHistoryRecord[] }>('/api/user/trips', {
      method: 'POST',
      body: JSON.stringify(trip),
    });
    const list = res.trips || [];
    storage.setTripHistory(list);
    setTrips(list);
    return list;
  };

  const deleteTrip = async (tripId: string): Promise<TripHistoryRecord[]> => {
    const res = await authFetch<{ trips: TripHistoryRecord[] }>(`/api/user/trips/${encodeURIComponent(tripId)}`, {
      method: 'DELETE',
    });
    const list = res.trips || [];
    storage.setTripHistory(list);
    setTrips(list);
    return list;
  };

  const activeVehicle = vehicles.find((v) => v.status === 'Active') || vehicles[0] || null;
  const safetyReserve = user?.preferences?.safety_reserve_percent ?? 18;

  return (
    <AuthContext.Provider
      value={{
        isAuthenticated,
        user,
        isLoading,
        authError,
        vehicles,
        activeVehicle,
        trips,
        safetyReserve,
        login,
        register,
        logout,
        requestPasswordReset,
        resetPassword,
        updateProfile,
        addVehicle,
        updateVehicle,
        setActiveVehicle,
        removeVehicle,
        logTrip,
        deleteTrip,
        refreshWorkspace,
        clearAuthError: () => setAuthError(null),
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = (): AuthContextType => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return context;
};

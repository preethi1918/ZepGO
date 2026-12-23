import React, { createContext, useContext, useState, useEffect } from 'react';
import type { AuthContextType, User } from '../types';
import { storage } from '../utils/storage';
import { DEMO_USER } from '../data/mockAuth';
import { AuthService } from '../services/auth';
import { getAuthToken } from '../services/api';

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(() => storage.isAuthenticated());
  const [user, setUser] = useState<User | null>(
    () => storage.getUserData() || (storage.isAuthenticated() ? DEMO_USER : null)
  );
  const [isLoading, setIsLoading] = useState<boolean>(false);

  useEffect(() => {
    const syncSession = async () => {
      if (getAuthToken()) {
        const profile = await AuthService.fetchProfile();
        if (profile) {
          setUser({
            id: profile.id,
            email: profile.email,
            name: profile.name,
            vehicleModel: 'ZepGO EV Connected',
          });
          setIsAuthenticated(true);
        }
      }
    };
    void syncSession();

    const handleStorageChange = () => {
      const auth = storage.isAuthenticated();
      setIsAuthenticated(auth);
      if (!auth) {
        setUser(null);
      }
    };
    window.addEventListener('storage', handleStorageChange);
    return () => window.removeEventListener('storage', handleStorageChange);
  }, []);

  const login = async (email: string, password: string = 'password123'): Promise<boolean> => {
    setIsLoading(true);
    const result = await AuthService.login(email, password);
    setIsLoading(false);

    if (result.success && result.user) {
      const mappedUser: User = {
        id: result.user.id,
        email: result.user.email,
        name: result.user.name,
        vehicleModel: 'ZepGO EV Connected',
      };
      setUser(mappedUser);
      setIsAuthenticated(true);
      return true;
    }
    return false;
  };

  const loginAsDemo = async (): Promise<void> => {
    setIsLoading(true);
    await AuthService.login('preethi@zepgo.in', 'password123');
    const active = AuthService.getCurrentUser();
    setUser({
      id: active.id,
      email: active.email,
      name: active.name,
      vehicleModel: 'Tata Nexon EV Max',
    });
    setIsAuthenticated(true);
    setIsLoading(false);
  };

  const logout = (): void => {
    AuthService.logout();
    setIsAuthenticated(false);
    setUser(null);
  };

  return (
    <AuthContext.Provider
      value={{
        isAuthenticated,
        user,
        isLoading,
        login,
        loginAsDemo,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = (): AuthContextType => {
  const context = useContext(AuthContext);
  if (!context) {
    return {
      isAuthenticated: storage.isAuthenticated(),
      user: storage.getUserData() || DEMO_USER,
      isLoading: false,
      login: async () => true,
      loginAsDemo: async () => {},
      logout: () => {},
    };
  }
  return context;
};

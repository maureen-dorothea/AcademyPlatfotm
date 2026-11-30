import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  ActiveDelegation,
  AuthUser,
  apiFetch,
  getStoredToken,
  registerAuthHandlers,
  setStoredToken,
} from '../api/client';

interface AuthContextValue {
  user: AuthUser | null;
  activeDelegations: ActiveDelegation[];
  allowedSections: string[];
  loading: boolean;
  login: (nik: string, password: string) => Promise<AuthUser>;
  logout: () => void;
  refreshMe: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [activeDelegations, setActiveDelegations] = useState<ActiveDelegation[]>([]);
  const [allowedSections, setAllowedSections] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);

  const logout = useCallback(() => {
    setStoredToken(null);
    setUser(null);
    setActiveDelegations([]);
    setAllowedSections([]);
  }, []);

  const refreshMe = useCallback(async () => {
    const token = getStoredToken();
    if (!token) {
      setUser(null);
      setActiveDelegations([]);
      setAllowedSections([]);
      setLoading(false);
      return;
    }
    try {
      const res = await apiFetch<{
        user: AuthUser;
        active_delegations: ActiveDelegation[];
        allowed_sections: string[];
      }>('/api/auth/me');
      setUser(res.user);
      setActiveDelegations(res.active_delegations || []);
      setAllowedSections(res.allowed_sections || []);
    } catch {
      setStoredToken(null);
      setUser(null);
      setActiveDelegations([]);
      setAllowedSections([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    registerAuthHandlers({
      onUnauthorized: () => {
        setUser(null);
        setActiveDelegations([]);
        setAllowedSections([]);
      },
      onPasswordChangeRequired: () => {
        setUser((prev) => (prev ? { ...prev, must_change_password: true } : prev));
      },
    });
    void refreshMe();
  }, [refreshMe]);

  const login = useCallback(
    async (nik: string, password: string) => {
      const res = await apiFetch<{ token: string; user: AuthUser }>('/api/auth/login', {
        method: 'POST',
        skipAuth: true,
        body: JSON.stringify({ nik: nik.trim(), password }),
      });
      setStoredToken(res.token);
      setUser(res.user);
      await refreshMe();
      return res.user;
    },
    [refreshMe]
  );

  return (
    <AuthContext.Provider
      value={{ user, activeDelegations, allowedSections, loading, login, logout, refreshMe }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

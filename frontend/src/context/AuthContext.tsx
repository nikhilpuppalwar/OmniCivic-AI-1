import { createContext, useContext, useState, useEffect, useCallback, type ReactNode } from 'react';
import {
  api,
  type AuthUser,
  type Capabilities,
  type UserRole,
  getStoredAuthToken,
  setStoredAuthToken,
  registerUnauthorizedHandler,
} from '../lib/api';

const DEFAULT_CAPABILITIES: Capabilities = {
  can_view_all_reports: false,
  can_run_analysis: false,
  can_approve_plan: false,
  can_edit_chain: false,
  can_assign_field_officer: false,
  can_submit_resolution: false,
  can_advance_time: false,
  can_reset_demo: false,
  can_manage_users: false,
  can_manage_ai_settings: false,
  can_view_audit_log: false,
  read_only: false,
};

export function friendlyRoleName(role?: UserRole | string | null): string {
  switch (role) {
    case 'CITIZEN':
      return 'Citizen';
    case 'FIELD_OFFICER':
      return 'Field Officer';
    case 'OFFICER':
      return 'Officer';
    case 'ADMIN':
      return 'Admin';
    default:
      return 'Guest';
  }
}

interface AuthContextValue {
  user: AuthUser | null;
  role: UserRole | null;
  token: string;
  loading: boolean;
  sessionExpiredMsg: string;
  clearSessionExpiredMsg: () => void;
  login: (email: string, password: string) => Promise<AuthUser>;
  signup: (name: string, email: string, password: string, preferredLanguage?: string) => Promise<AuthUser>;
  demoLogin: (role: 'citizen' | 'officer' | 'field_officer' | 'admin') => Promise<AuthUser>;
  logout: () => Promise<void>;
  refreshMe: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function defaultLandingForRole(role?: UserRole | null): string {
  switch (role) {
    case 'CITIZEN':
      return '/my-complaints';
    case 'FIELD_OFFICER':
      return '/assignments';
    case 'OFFICER':
      return '/dashboard';
    case 'ADMIN':
      return '/admin/users';
    default:
      return '/';
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [token, setToken] = useState<string>(() => getStoredAuthToken());
  const [loading, setLoading] = useState<boolean>(() => Boolean(getStoredAuthToken()));
  const [sessionExpiredMsg, setSessionExpiredMsg] = useState<string>('');

  const handleUnauthorized = useCallback(() => {
    setStoredAuthToken('');
    setToken('');
    setUser(null);
    setSessionExpiredMsg('Your session expired. Please sign in again.');
  }, []);

  useEffect(() => {
    registerUnauthorizedHandler(handleUnauthorized);
  }, [handleUnauthorized]);

  const refreshMe = useCallback(async () => {
    const t = getStoredAuthToken();
    if (!t) {
      setUser(null);
      setLoading(false);
      return;
    }
    try {
      const me = await api.authMe();
      setUser(me);
      setToken(t);
    } catch {
      setStoredAuthToken('');
      setToken('');
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshMe();
  }, [refreshMe]);

  const login = async (email: string, password: string): Promise<AuthUser> => {
    const res = await api.authLogin({ email, password });
    setStoredAuthToken(res.access_token);
    setToken(res.access_token);
    setUser(res.user);
    setSessionExpiredMsg('');
    return res.user;
  };

  const signup = async (
    name: string,
    email: string,
    password: string,
    preferredLanguage = 'en',
  ): Promise<AuthUser> => {
    const res = await api.authSignup({ name, email, password, preferred_language: preferredLanguage });
    setStoredAuthToken(res.access_token);
    setToken(res.access_token);
    setUser(res.user);
    setSessionExpiredMsg('');
    return res.user;
  };

  const demoLogin = async (demoRole: 'citizen' | 'officer' | 'field_officer' | 'admin'): Promise<AuthUser> => {
    const res = await api.authDemoLogin(demoRole);
    setStoredAuthToken(res.access_token);
    setToken(res.access_token);
    setUser(res.user);
    setSessionExpiredMsg('');
    return res.user;
  };

  const logout = async () => {
    try {
      if (getStoredAuthToken()) {
        await api.authLogout().catch(() => {});
      }
    } finally {
      setStoredAuthToken('');
      setToken('');
      setUser(null);
      setSessionExpiredMsg('');
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        role: user?.role ?? null,
        token,
        loading,
        sessionExpiredMsg,
        clearSessionExpiredMsg: () => setSessionExpiredMsg(''),
        login,
        signup,
        demoLogin,
        logout,
        refreshMe,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

export function useCapabilities(): Capabilities {
  const { user } = useAuth();
  return user?.capabilities ?? DEFAULT_CAPABILITIES;
}

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type Dispatch, type ReactNode, type SetStateAction } from 'react';
import { Auth, Users } from '../services/api';
import { session, setUnauthorizedHandler } from '../services/http';
import { isDemo, setDemoSession } from '../services/config';
import { hideSplash } from '../services/platform';
import { useSettings } from './SettingsContext';
import type { SelfUser, SessionPayload } from '../types/api';

interface AuthValue {
  user: SelfUser | null;
  setUser: Dispatch<SetStateAction<SelfUser | null>>;
  ready: boolean;
  demo: boolean;
  login: (p: SessionPayload) => Promise<void>;
  logout: () => Promise<void>;
  showOnboarding: boolean;
  finishOnboarding: () => Promise<void>;
  replayOnboarding: () => void;
  showTour: boolean;
  finishTour: () => Promise<void>;
  startTour: () => void;
}

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const { applyServerPrefs } = useSettings();
  const [user, setUser] = useState<SelfUser | null>(null);
  const [ready, setReady] = useState(false);
  const [replayTutorial, setReplayTutorial] = useState(false);
  const [replayTour, setReplayTour] = useState(false);

  const logout = useCallback(async () => {
    await session.clear();
    setDemoSession(false);
    setUser(null);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => { void logout(); });
    (async () => {
      const token = await session.load();
      if (token) {
        try {
          const r = await Auth.me();
          setUser(r.user);
          applyServerPrefs(r.preferences);
        } catch {
          await session.clear();
        }
      }
      setReady(true);
      void hideSplash();
    })();
  }, [logout, applyServerPrefs]);

  const login = useCallback(async (payload: SessionPayload) => {
    await session.set(payload.token);
    setUser(payload.user);
    applyServerPrefs(payload.preferences);
  }, [applyServerPrefs]);

  const finishOnboarding = useCallback(async () => {
    setReplayTutorial(false);
    if (user && !user.onboardingCompleted) {
      setUser((u) => (u ? { ...u, onboardingCompleted: true } : u));
      try { setUser((await Users.onboarding(true)).user); } catch { /* shown again next time */ }
    }
  }, [user]);

  const finishTour = useCallback(async () => {
    setReplayTour(false);
    if (user && !user.tourCompleted) {
      setUser((u) => (u ? { ...u, tourCompleted: true } : u));
      try { setUser((await Users.tour(true)).user); } catch { /* shown again next time */ }
    }
  }, [user]);

  const showOnboarding = !!user && !!user.name && (!user.onboardingCompleted || replayTutorial);
  const showTour = !!user && !!user.name && !showOnboarding && (!user.tourCompleted || replayTour);

  const value = useMemo<AuthValue>(() => ({
    user, setUser, ready, demo: isDemo(), login, logout,
    showOnboarding, finishOnboarding, replayOnboarding: () => setReplayTutorial(true),
    showTour, finishTour, startTour: () => setReplayTour(true),
  }), [user, ready, login, logout, showOnboarding, finishOnboarding, showTour, finishTour]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const v = useContext(AuthContext);
  if (!v) throw new Error('useAuth must be used inside AuthProvider');
  return v;
}

/** For screens inside RequireAuth, where a signed-in user is guaranteed */
export function useUser(): SelfUser {
  const { user } = useAuth();
  if (!user) throw new Error('useUser used outside a protected route');
  return user;
}

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Auth, Users, setUnauthorizedHandler, tokenStore } from '../services/api';
import { useSettings } from './SettingsContext';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const { applyServerPrefs } = useSettings();
  const [user, setUser] = useState(null);
  const [ready, setReady] = useState(false);
  const [replayTutorial, setReplayTutorial] = useState(false);
  const [replayTour, setReplayTour] = useState(false);

  const logout = useCallback(() => {
    tokenStore.clear();
    setUser(null);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(logout);
    if (!tokenStore.get()) {
      setReady(true);
      return;
    }
    Auth.me()
      .then((r) => {
        setUser(r.user);
        applyServerPrefs(r.preferences);
      })
      .catch(() => tokenStore.clear())
      .finally(() => setReady(true));
  }, [logout, applyServerPrefs]);

  /** Called with the payload of /auth/otp/verify, /auth/google or /auth/apple */
  const login = useCallback((payload) => {
    tokenStore.set(payload.token);
    setUser(payload.user);
    applyServerPrefs(payload.preferences);
  }, [applyServerPrefs]);

  const refreshUser = useCallback(async () => {
    const r = await Auth.me();
    setUser(r.user);
    return r.user;
  }, []);

  /** Onboarding: shown to new users until completed/skipped (stored in MongoDB); replayable from Help */
  const finishOnboarding = useCallback(async () => {
    setReplayTutorial(false);
    if (user && !user.onboardingCompleted) {
      setUser((u) => ({ ...u, onboardingCompleted: true }));
      try {
        const r = await Users.onboarding(true);
        setUser(r.user);
      } catch (e) { /* will show again next time if it failed to save */ }
    }
  }, [user]);

  const showOnboarding = !!user && !!user.name && (!user.onboardingCompleted || replayTutorial);

  /** Help tour: guided coach marks on Home, right after onboarding (stored in MongoDB); replayable from Help */
  const showTour = !!user && !!user.name && !showOnboarding && (!user.tourCompleted || replayTour);
  const finishTour = useCallback(async () => {
    setReplayTour(false);
    if (user && !user.tourCompleted) {
      setUser((u) => ({ ...u, tourCompleted: true }));
      try {
        const r = await Users.tour(true);
        setUser(r.user);
      } catch (e) { /* shows again next time if saving failed */ }
    }
  }, [user]);

  const value = useMemo(
    () => ({
      user, setUser, ready, login, logout, refreshUser,
      showOnboarding, finishOnboarding, replayOnboarding: () => setReplayTutorial(true),
      showTour, finishTour, startTour: () => setReplayTour(true),
    }),
    [user, ready, login, logout, refreshUser, showOnboarding, finishOnboarding, showTour, finishTour]
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);

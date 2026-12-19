import { createContext, useCallback, useEffect, useMemo, useState } from "react";
import {
  clearAccessToken,
  registerUnauthorizedHandler,
  setAccessToken,
} from "../services/apiClient";
import { authService } from "../services/authService";

export const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [isInitializing, setIsInitializing] = useState(true);

  const resetSession = useCallback(() => {
    clearAccessToken();
    setUser(null);
  }, []);

  useEffect(() => {
    let isMounted = true;
    registerUnauthorizedHandler(resetSession);

    const restoreSession = async () => {
      try {
        await authService.refresh();
        const profile = await authService.fetchCurrentUser();
        if (isMounted) {
          setUser(profile);
        }
      } catch {
        if (isMounted) {
          resetSession();
        }
      } finally {
        if (isMounted) {
          setIsInitializing(false);
        }
      }
    };

    restoreSession();

    return () => {
      isMounted = false;
      registerUnauthorizedHandler(null);
    };
  }, [resetSession]);

  const login = useCallback(async (email, password) => {
    const tokenData = await authService.login(email, password);
    setAccessToken(tokenData.access_token);
    const profile = await authService.fetchCurrentUser();
    setUser(profile);
    return profile;
  }, []);

  const logout = useCallback(async () => {
    try {
      await authService.logout();
    } catch {
      // Clear local state even if the cookie/session was already expired or revoked
    } finally {
      resetSession();
    }
  }, [resetSession]);

  const refreshProfile = useCallback(async () => {
    const profile = await authService.fetchCurrentUser();
    setUser(profile);
    return profile;
  }, []);

  const value = useMemo(
    () => ({
      user,
      role: user?.role || null,
      isAuthenticated: Boolean(user),
      isInitializing,
      login,
      logout,
      refreshProfile,
    }),
    [user, isInitializing, login, logout, refreshProfile]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

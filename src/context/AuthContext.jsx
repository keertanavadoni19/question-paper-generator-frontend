import { createContext, useContext, useEffect, useMemo, useState } from "react";
import * as authService from "../services/authService";
import { UNAUTHORIZED_EVENT, USE_MOCK } from "../services/api";

const AuthContext = createContext(null);

// Holds the logged-in user for the whole app. Any component can call useAuth().
export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => authService.getCurrentUser());
  // Why the user was signed out (expired session etc.), shown on the Login page.
  const [sessionNotice, setSessionNotice] = useState("");

  // Any API call rejected with 401 ends the session; ProtectedRoute then redirects to /login.
  useEffect(() => {
    const onUnauthorized = (e) => {
      setUser(null);
      setSessionNotice(e.detail || "Your session has expired. Please log in again.");
    };
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
  }, []);

  // After a page refresh, confirm the stored session with the backend (and pick up role/status changes).
  // A 401 is handled by the listener above; network errors keep the user signed in.
  const hasUser = Boolean(user);
  useEffect(() => {
    if (!hasUser || USE_MOCK) return;
    let alive = true;
    authService.refreshSession().then((fresh) => alive && setUser(fresh)).catch(() => {});
    return () => {
      alive = false;
    };
  }, [hasUser]);

  const value = useMemo(
    () => ({
      user,
      isAuthenticated: Boolean(user),
      isAdmin: user?.role === "admin",
      sessionNotice,
      async login(credentials) {
        const loggedIn = await authService.login(credentials);
        setSessionNotice("");
        setUser(loggedIn);
        return loggedIn;
      },
      signup: authService.signup,
      logout() {
        authService.logout();
        setSessionNotice("");
        setUser(null);
      },
      async updateProfile(changes) {
        const updated = await authService.updateProfile(user.id, changes);
        setUser(updated);
        return updated;
      },
    }),
    [user, sessionNotice]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>");
  return ctx;
}

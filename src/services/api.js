// Central API client. Every service checks USE_MOCK:
//   true  -> uses mock data in localStorage (works with no backend; opt-in with VITE_USE_MOCK=true)
//   false -> calls your backend at VITE_API_URL with the same function names (the default)
import { storage } from "./storage";

export const API_URL = import.meta.env.VITE_API_URL || "/api";
export const USE_MOCK = import.meta.env.VITE_USE_MOCK === "true";

// Fired when the backend rejects the stored session; AuthContext logs the user out.
export const UNAUTHORIZED_EVENT = "qpg:unauthorized";

const apiError = (message, status) => Object.assign(new Error(message), { status });

export async function request(path, { method = "GET", body, headers = {} } = {}) {
  const token = storage.get("token");
  let response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      method,
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...headers,
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw apiError("Can't reach the server. Check your connection, or that the backend is running.", 0);
  }

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = data.message || `Request failed (${response.status})`;
    // A rejected session (expired, invalid or a leftover mock token): end it everywhere.
    if (response.status === 401 && token) {
      storage.remove("session");
      storage.remove("token");
      window.dispatchEvent(new CustomEvent(UNAUTHORIZED_EVENT, { detail: message }));
    }
    throw apiError(message, response.status);
  }
  return data;
}

import { USE_MOCK, request } from "./api";
import { storage } from "./storage";
import { sleep, uid } from "../utils/helpers";

// ── Mock user store ─────────────────────────────────────────────
// Demo accounts (shown on the Login page):
//   admin@qpgen.com   / Admin@123   (Admin)
//   teacher@qpgen.com / Teacher@123 (Teacher)
const SEED_USERS = [
  { id: "u-admin", fullName: "Anita Rao", email: "admin@qpgen.com", password: "Admin@123", role: "admin", status: "active", createdAt: "2026-06-01T09:00:00.000Z" },
  { id: "u-teacher", fullName: "Rahul Verma", email: "teacher@qpgen.com", password: "Teacher@123", role: "teacher", subject: "physics", status: "active", createdAt: "2026-06-05T09:00:00.000Z" },
  { id: "u-t2", fullName: "Meera Iyer", email: "meera@qpgen.com", password: "Teacher@123", role: "teacher", subject: "chemistry", status: "active", createdAt: "2026-07-12T09:00:00.000Z" },
  { id: "u-t3", fullName: "Karthik Gowda", email: "karthik@qpgen.com", password: "Teacher@123", role: "teacher", subject: "mathematics", status: "inactive", createdAt: "2026-08-20T09:00:00.000Z" },
];

export function getMockUsers() {
  let users = storage.get("users");
  if (!users) {
    users = SEED_USERS;
    storage.set("users", users);
  } else if (users.some((u) => u.subject === undefined && SEED_USERS.some((s) => s.id === u.id && s.subject))) {
    // demo data saved before departments existed: give the seed teachers their department
    users = users.map((u) => (u.subject === undefined ? { ...u, subject: SEED_USERS.find((s) => s.id === u.id)?.subject ?? "" } : u));
    storage.set("users", users);
  }
  return users;
}
export const saveMockUsers = (users) => storage.set("users", users);

const publicUser = ({ password: _password, ...user }) => user;

// ── Session helpers ────────────────────────────────────────────
// "Remember me" keeps the session in localStorage, otherwise sessionStorage (cleared when the tab closes).
function saveSession(user, token, remember) {
  storage.remove("session");
  storage.remove("token");
  storage.set("session", user, { session: !remember });
  storage.set("token", token, { session: !remember });
}

// Updates the stored user/token in whichever storage the session already lives in.
function updateSession(user, token) {
  const remember = localStorage.getItem("qpg:session") !== null;
  storage.set("session", user, { session: !remember });
  if (token) storage.set("token", token, { session: !remember });
}

const isMockToken = (token) => typeof token === "string" && token.startsWith("mock-");

// Seconds-since-epoch expiry of a JWT, or null if it isn't one. (Read only: the backend verifies the signature.)
function jwtExpiry(token) {
  try {
    const payload = JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
    return typeof payload.exp === "number" ? payload.exp : null;
  } catch {
    return null;
  }
}

// The stored user, but only if the stored token belongs to the current mode and has not expired.
// A session left over from demo mode (mock token) is never sent to the real backend.
export function getCurrentUser() {
  const user = storage.get("session");
  const token = storage.get("token");
  const valid = Boolean(user && token) && (USE_MOCK ? isMockToken(token) : !isMockToken(token) && (jwtExpiry(token) ?? 0) * 1000 > Date.now());
  if (!valid) {
    logout();
    return null;
  }
  return user;
}

// Asks the backend whether the stored session is still valid; returns the fresh user record.
export async function refreshSession() {
  if (USE_MOCK) return getCurrentUser();
  const data = await request("/auth/me");
  updateSession(data.user, data.token);
  return data.user;
}

export function logout() {
  storage.remove("session");
  storage.remove("token");
}

// ── API ────────────────────────────────────────────────────────
export async function login({ email, password, role, remember }) {
  if (!USE_MOCK) {
    const data = await request("/auth/login", { method: "POST", body: { email, password, role } });
    saveSession(data.user, data.token, remember);
    return data.user;
  }

  await sleep(700);
  const user = getMockUsers().find((u) => u.email.toLowerCase() === email.trim().toLowerCase());
  if (!user || user.password !== password) throw new Error("Invalid email or password.");
  if (user.role !== role) throw new Error(`This account is registered as ${user.role === "admin" ? "an Admin" : "a Teacher"}. Select the correct role.`);
  if (user.status !== "active") throw new Error("Your account is inactive. Please contact the administrator.");

  const safe = publicUser(user);
  saveSession(safe, `mock-${uid("token")}`, remember);
  return safe;
}

export async function signup({ fullName, email, password, role }) {
  if (!USE_MOCK) {
    return request("/auth/signup", { method: "POST", body: { fullName, email, password, role } });
  }

  await sleep(900);
  const users = getMockUsers();
  if (users.some((u) => u.email.toLowerCase() === email.trim().toLowerCase())) {
    throw new Error("An account with this email already exists.");
  }
  const user = {
    id: uid("u"),
    fullName: fullName.trim(),
    email: email.trim().toLowerCase(),
    password, // mock only — a real backend must hash passwords
    role,
    status: "active",
    createdAt: new Date().toISOString(),
  };
  saveMockUsers([...users, user]);
  return publicUser(user);
}

export async function updateProfile(userId, changes) {
  if (!USE_MOCK) {
    const updated = await request(`/users/${userId}`, { method: "PATCH", body: changes });
    updateSession(updated);
    return updated;
  }
  await sleep(400);
  const users = getMockUsers().map((u) => (u.id === userId ? { ...u, ...changes } : u));
  saveMockUsers(users);
  const updated = publicUser(users.find((u) => u.id === userId));
  updateSession(updated);
  return updated;
}

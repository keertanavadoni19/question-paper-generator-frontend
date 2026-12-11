// Builds the Express app from the environment. Shared by the local server (server.js)
// and the Vercel serverless entry (/api/index.js at the repository root).
import { createClient } from "@supabase/supabase-js";
import { loadConfig } from "./config.js";
import { createApp } from "./app.js";

export function bootstrap({ log = console } = {}) {
  const config = loadConfig();
  for (const p of config.problems) log.warn(`[config] ${p}`);

  const configured = config.databases.filter((d) => d.url && d.key);
  const clients = new Map(configured.map((d) => [d.id, createClient(d.url, d.key, { auth: { persistSession: false, autoRefreshToken: false } })]));
  if (!clients.has(config.mainDb)) log.warn(`[config] MAIN_DB=${config.mainDb} is not configured: login and papers will not work.`);

  const fatal = config.jwtSecret ? "" : "JWT_SECRET is required. Copy backend/.env.example to backend/.env (or set it in Vercel) and fill it in.";
  const { app, index } = createApp({ config, clients, log });
  return { app, index, config, clients, fatal };
}

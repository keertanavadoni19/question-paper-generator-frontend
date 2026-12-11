// Vercel serverless entry for the backend. vercel.json rewrites every /api/* request here,
// and Express routes it by the original URL (/api/auth/login, /api/papers, ...).
// Secrets come from the Vercel project's Environment Variables (never from the frontend build).
import { bootstrap } from "../backend/src/bootstrap.js";

const { app, index, config, clients, fatal } = bootstrap();

// No long-running process on serverless: warm the question index when an instance starts,
// and refresh it in the background once it is older than INDEX_REFRESH_MINUTES.
if (clients.size && !fatal) index.load().catch((err) => console.error("[index]", err.message));
const stale = () => {
  const at = Date.parse(index.status.loadedAt ?? "");
  return index.status.state === "ready" && Number.isFinite(at) && Date.now() - at > config.indexRefreshMinutes * 60000;
};

export default function handler(req, res) {
  if (fatal) {
    res.statusCode = 500;
    res.setHeader("Content-Type", "application/json");
    return res.end(JSON.stringify({ message: `Server is not configured: ${fatal}` }));
  }
  if (stale()) index.load().catch(() => {});
  return app(req, res);
}

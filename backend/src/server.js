// Starts the QP Generator API: node src/server.js (or `npm run server` from the project root)
import { bootstrap } from "./bootstrap.js";

const { app, index, config, clients, fatal } = bootstrap();
if (fatal) {
  console.error(`[config] ${fatal}`);
  process.exit(1);
}

app.listen(config.port, () => console.log(`QP Generator API on http://localhost:${config.port}/api  (${clients.size}/8 databases configured)`));

if (clients.size) {
  index.load().catch((err) => console.error("[index]", err.message));
  setInterval(() => index.load().catch(() => {}), config.indexRefreshMinutes * 60000).unref();
}

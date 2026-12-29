import 'dotenv/config';
import { createApp } from './app.js';
import { loadKey } from './utils/crypto.js';
import { startNotificationListener } from './services/notifications.service.js';

for (const key of ['DATABASE_URL', 'DIRECT_URL', 'SUPABASE_URL', 'SUPABASE_PUBLISHABLE_KEY', 'SUPABASE_SERVICE_ROLE_KEY', 'FRONTEND_URL']) {
  if (!process.env[key]) {
    console.error(`Missing required environment variable ${key}. See backend/.env.example`);
    process.exit(1);
  }
}
loadKey();

const stopNotificationListener = await startNotificationListener();
const port = Number(process.env.PORT) || 4000;
const server = createApp().listen(port, () => {
  console.log(`[server] listening on :${port} (${process.env.NODE_ENV || 'development'})`);
});

const shutdown = (signal) => {
  console.log(`[server] ${signal}: shutting down`);
  server.close(async () => {
    await stopNotificationListener();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10_000).unref();
};
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('unhandledRejection', (reason) => console.error('[server] unhandled rejection:', reason));

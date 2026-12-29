import express from 'express';
import helmet from 'helmet';
import swaggerUi from 'swagger-ui-express';
import { errorHandler } from './middleware/errorHandler.js';
import { wrap } from './utils/wrap.js';
import { openapi } from './docs/openapi.js';
import authRoutes from './routes/auth.routes.js';
import itemRoutes from './routes/items.routes.js';
import claimRoutes from './routes/claims.routes.js';
import notificationRoutes from './routes/notifications.routes.js';
import adminRoutes from './routes/admin.routes.js';
import fileRoutes from './routes/files.routes.js';
import { searchRouter, recommendationsRouter } from './routes/search.routes.js';
import dashboardRoutes from './routes/dashboard.routes.js';
import accountRoutes from './routes/account.routes.js';
import { locations } from './controllers/items.controller.js';

const isProd = () => process.env.NODE_ENV === 'production';

/** Rejects cross-origin state-changing requests; API authentication uses Supabase bearer tokens. */
export function originGuard(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const origin = req.get('origin');
  if (!origin) return next(); // non-browser clients (curl, tests) don't send Origin
  const allowed = new URL(process.env.FRONTEND_URL || 'http://localhost:5173').origin;
  if (origin === allowed || origin === `${req.protocol}://${req.get('host')}`) return next();
  res.status(403).json({ message: 'Cross-origin request blocked' });
}

/** Test seam: `beforeRoutes` can inject a test user before routes are registered. */
export function createApp({ beforeRoutes } = {}) {
  const app = express();
  app.disable('x-powered-by');
  const tp = process.env.TRUST_PROXY ?? (isProd() ? '1' : '');
  if (tp) app.set('trust proxy', /^\d+$/.test(tp) ? Number(tp) : tp);

  app.use(
    helmet({
      frameguard: { action: 'deny' },
      referrerPolicy: { policy: 'no-referrer' },
      hsts: isProd(),
    }),
  );
  app.use((req, res, next) => {
    // CORS for a frontend on another origin (same-origin via the Vite proxy needs none)
    const origin = process.env.FRONTEND_URL;
    if (origin && req.get('origin') === new URL(origin).origin) {
      res.set({
        'Access-Control-Allow-Origin': req.get('origin'),
        'Access-Control-Allow-Credentials': 'true',
        'Access-Control-Allow-Methods': 'GET,POST,PATCH,DELETE,OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type,Authorization,Last-Event-ID',
        Vary: 'Origin',
      });
      if (req.method === 'OPTIONS') return res.sendStatus(204);
    }
    next();
  });
  app.use(express.json({ limit: '100kb' }));
  app.use(originGuard);
  beforeRoutes?.(app);

  app.get('/health', (_req, res) => res.json({ status: 'ok' }));
  if (!isProd()) {
    app.get('/api/v1/docs.json', (_req, res) => res.json(openapi));
    app.use('/api/v1/docs', swaggerUi.serve, swaggerUi.setup(openapi));
  }

  app.use('/api/v1/auth', authRoutes); // Supabase Auth bearer-token verification
  app.get('/api/v1/locations', wrap(locations));
  app.use('/api/v1/items', itemRoutes);
  app.use('/api/v1/search', searchRouter);
  app.use('/api/v1/recommendations', recommendationsRouter);
  app.use('/api/v1/claims', claimRoutes);
  app.use('/api/v1/notifications', notificationRoutes);
  app.use('/api/v1/dashboard', dashboardRoutes);
  app.use('/api/v1/files', fileRoutes);
  app.use('/api/v1/account', accountRoutes);
  app.use('/api/v1/admin', adminRoutes);

  app.use((_req, res) => res.status(404).json({ message: 'Not found' }));
  app.use(errorHandler);
  return app;
}

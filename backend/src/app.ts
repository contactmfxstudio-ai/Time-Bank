import cookieParser from 'cookie-parser';
import express, { Router } from 'express';
import helmet from 'helmet';
import { checkDatabaseReadiness } from './config/db.ts';
import type { AppConfig } from './config/env.ts';
import { createLogger, type AppLogger } from './config/logger.ts';
import { createOptionalAuthMiddleware, requireAuth } from './middleware/auth.ts';
import { createCsrfProtection } from './middleware/csrf.ts';
import { errorHandler, notFoundApiHandler } from './middleware/errorHandler.ts';
import { attachRequestId, createHttpLoggerMiddleware } from './middleware/requestId.ts';
import { requirePlatformRole, requireTenantRole, resolveTenantContext } from './middleware/tenant.ts';
import { createAdminRouter } from './modules/admin/admin.routes.ts';
import { createAuthRouter } from './modules/auth/auth.routes.ts';
import { createBookingsRouter } from './modules/bookings/booking.routes.ts';
import { createDashboardRouter } from './modules/dashboard/dashboard.routes.ts';
import { createDiscoveryRouter } from './modules/discovery/discovery.routes.ts';
import { createPublicRouter } from './modules/discovery/public.routes.ts';
import { createMemberBlockRouter, createProfileRouter } from './modules/members/member.routes.ts';
import { createReportsRouter, createSupportRouter } from './modules/moderation/moderation.routes.ts';
import { createNotificationsRouter } from './modules/notifications/notification.routes.ts';
import { createOpsRouter } from './modules/ops/ops.routes.ts';
import { createWalletRouter } from './modules/wallet/wallet.routes.ts';

export function createApp(config: AppConfig, logger: AppLogger = createLogger(config.logLevel)) {
  const app = express();

  if (config.trustProxy) {
    app.set('trust proxy', 1);
  }

  app.disable('x-powered-by');
  app.use(attachRequestId);
  app.use(createHttpLoggerMiddleware(logger));

  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginResourcePolicy: { policy: 'same-site' },
    })
  );

  // Explicit CORS allowlist only for configured browser origins (Vite dev / Vercel prod)
  app.use((req, res, next) => {
    const origin = req.header('origin');
    if (origin && config.corsOrigins.includes(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-CSRF-Token, X-Request-Id');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
      res.setHeader('Vary', 'Origin');
      if (req.method === 'OPTIONS') {
        res.status(204).send();
        return;
      }
    }
    next();
  });

  app.use(cookieParser());
  app.use(express.json({ limit: '64kb' }));

  // Liveness & readiness probes (root and /api prefixed for proxy compatibility)
  const handleHealthz = (_req: express.Request, res: express.Response) => {
    res.status(200).json({ status: 'ok', service: 'timebank-api' });
  };

  const handleReadyz = async (_req: express.Request, res: express.Response) => {
    const db = await checkDatabaseReadiness();
    if (!db.ready) {
      res.status(503).json({
        status: 'degraded',
        service: 'timebank-api',
        checks: { mongodb: 'down', detail: db.detail },
      });
      return;
    }
    res.status(200).json({
      status: 'ok',
      service: 'timebank-api',
      checks: { mongodb: 'up' },
    });
  };

  app.get('/healthz', handleHealthz);
  app.get('/api/healthz', handleHealthz);
  app.get('/readyz', handleReadyz);
  app.get('/api/readyz', handleReadyz);

  // Session loading + same-origin CSRF protection for all /api/* routes
  app.use('/api', createOptionalAuthMiddleware(config));
  app.use('/api', createCsrfProtection(config));

  // Public discovery & Auth lifecycle routes
  app.use('/api/public', createPublicRouter());
  app.use('/api/auth', createAuthRouter(config));

  // Tenant-scoped routes
  const tenantRouter = Router({ mergeParams: true });
  tenantRouter.use(requireAuth, resolveTenantContext);
  tenantRouter.use('/dashboard', createDashboardRouter());
  tenantRouter.use('/notifications', createNotificationsRouter());
  tenantRouter.use('/profile', createProfileRouter());
  tenantRouter.use('/members', createMemberBlockRouter());
  tenantRouter.use('/bookings', createBookingsRouter());
  tenantRouter.use('/wallet', createWalletRouter());
  tenantRouter.use('/reports', createReportsRouter());
  tenantRouter.use('/support', createSupportRouter());
  tenantRouter.use('/', createDiscoveryRouter());

  // Tenant Admin workspace (strictly gated to tenant_admin in :slug)
  tenantRouter.use('/admin', requireTenantRole('tenant_admin'), createAdminRouter());

  app.use('/api/t/:slug', tenantRouter);

  // Platform Operations workspace (strictly gated to platform_operator)
  app.use('/api/ops', requireAuth, requirePlatformRole('platform_operator'), createOpsRouter());

  // Unimplemented or unknown /api routes return structured JSON matching ApiErrorPayload
  app.use('/api', notFoundApiHandler);

  app.use(errorHandler);
  return app;
}

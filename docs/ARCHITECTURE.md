# TimeBank Backend Architecture (Phase 1)

## Modular Monolith Structure

```text
backend/
  src/
    app.ts                     # Express application factory createApp() (testable without listen)
    server.ts                  # Runtime entrypoint: MongoDB connect, graceful SIGINT/SIGTERM shutdown
    config/
      env.ts                   # Zod-validated environment schema & dev/prod boundary checks
      logger.ts                # Pino JSON logger with secret/cookie/token redaction
      db.ts                    # Mongoose connection & readiness ping helper
    middleware/
      requestId.ts             # X-Request-Id propagation + pino-http binding
      errorHandler.ts          # AppError, ZodError, Mongo E11000, and 404/500 JSON formatting
      csrf.ts                  # GET /api/auth/csrf + Origin/Referer + timing-safe X-CSRF-Token check
      auth.ts                  # Optional session loader (rolling idle + absolute expiry) & requireAuth
      tenant.ts                # resolveTenantContext, requireTenantRole, requirePlatformRole
      rateLimit.ts             # express-rate-limit limiters for login & auth reads
    modules/
      auth/                    # UserIdentity, AuthSession, login/logout/session/switchTenant
      tenants/                 # Tenant, TenantMembership, SkillCategory, SkillItem models
      members/                 # MemberProfile model
      bookings/                # Booking read model (Phase 1 dashboard summary)
      wallet/                  # Wallet & LedgerTransaction models (integer hundredths)
      notifications/           # Notification model & GET /api/t/:slug/notifications
      dashboard/               # GET /api/t/:slug/dashboard aggregator
      moderation/              # AuditLog model & recordAuditLog helper
    seed/
      devSeed.ts               # Idempotent development seed (reuses src/api/seedData.ts fixtures)
  tests/
    setup.ts                   # Supertest + isolated MongoDB test harness
    withLocalMongo.mjs         # Ephemeral single-node rs0 MongoDB runner for Vitest
    auth.integration.test.ts   # Auth, CSRF, lockout, session expiry & logout tests
    tenant.isolation.test.ts   # Cross-tenant 403, RBAC 403, suspension & scoped read tests
```

## Request Pipeline Order

1. `attachRequestId`: Assigns/validates `X-Request-Id` and attaches it to response headers and Pino logs.
2. `createHttpLoggerMiddleware`: Structured request logs with sensitive header/field redaction.
3. `helmet` & explicit `CORS_ORIGIN` allowlist (supports same-origin Vite proxy and configured split-origin deployments).
4. `cookieParser` & `express.json({ limit: '64kb' })`.
5. Health & Readiness probes (`/healthz`, `/readyz`, `/api/healthz`, `/api/readyz`).
6. `/api` `attachOptionalAuth`: Verifies `tb_sid` cookie via `sha256(sid)` in `auth_sessions`, enforces idle & absolute timeouts, detects suspended accounts, and updates rolling `idleExpiresAt`.
7. `/api` `verifyCsrf`: Enforces `Origin`/`Referer` allowlist and HMAC-SHA256 `X-CSRF-Token` bound to `sidHash` (when authenticated) or `tb_csrf_key` cookie (when anonymous) on all non-GET/HEAD/OPTIONS requests.
8. Feature routers (`/api/auth`, `/api/t/:slug`, plus `/api/t/:slug/admin` and `/api/ops` RBAC guards).
9. `notFoundApiHandler` -> structured `404 NOT_FOUND` JSON -> `errorHandler`.

## Frontend & Hosting Integration

- **Local Development**: [vite.config.ts](file:///d:/College%20project%20for%20ysm/vite.config.ts) proxies `/api`, `/healthz`, and `/readyz` to `http://127.0.0.1:${BACKEND_PORT ?? 4000}` with `changeOrigin: false`, keeping `HttpApiAdapter` same-origin so `HttpOnly`, `SameSite=Lax` cookies and CSRF work without CORS friction.
- **Production Deployment Note**: When hosting the static Vite bundle on Vercel alongside a separate Express service, either configure Vercel `/api/*` rewrites to the backend origin (recommended so cookies stay same-origin) or configure `CORS_ORIGIN` + `TRUST_PROXY=true` + cross-site cookie policy if split-origin is chosen.

# TimeBank Backend Requirements Traceability

## Implemented Scope (Phases 1–5)

| Req ID | Description | Backend Module / Route | Verification |
|---|---|---|---|
| `FR-AUTH-01/02` | Registration, 24h single-use verification token, 3/hr resend, 2.00 cr bonus once per user | `auth.service.ts` (`register`, `verify-email`, `resend-verification`) | `phase2.auth-discovery.test.ts` |
| `FR-AUTH-03/04` | Verified login, Argon2id, 5-attempt lockout, opaque `tb_sid`, session regeneration, logout, `switchTenant` | `auth.service.ts`, `auth.ts`, `auth.routes.ts` | `auth.integration.test.ts` |
| `FR-AUTH-05/06` | Non-enumerating password reset, single-use 60m token, revoke all user sessions | `auth.service.ts` (`forgot-password`, `reset-password`) | `phase2.auth-discovery.test.ts` |
| `FR-AUTH-07/08` | Tenant isolation (`403 TENANT_ISOLATION_DENIED`), `member`, `tenant_admin`, `platform_operator` RBAC | `tenant.ts` (`resolveTenantContext`, `requireTenantRole`, `requirePlatformRole`) | `tenant.isolation.test.ts` |
| `FR-MEM-01..04` | Dashboard, public & member discovery, profile/skills/availability CRUD, blocking | `dashboard/*`, `discovery/*`, `members/*` | `phase2.auth-discovery.test.ts` |
| `FR-BOOK-01..07` | Request hold, HTTPS accept, decline, withdraw, cancel (`>=24h` / `<24h` 50/50 split), delivery/receipt, messages, expiry/auto-release sweep | `bookings/*`, `wallet/*`, `jobs/bookingSweep.ts` | `phase3.bookings-wallet.test.ts` |
| `FR-SAFE-01..04` | No-show claim & contestation, dispute open/respond, single reviews, 24h merged reports, support tickets | `moderation/*`, `bookings/:id/*` | `phase4.moderation-disputes.test.ts` |
| `FR-ADM-01..05` | Tenant admin KPIs, reconciliation check, suspend/reactivate (auto-cancels pending requests), taxonomy CRUD, dispute resolution, report moderation, audit log | `admin/*` | `phase5.admin-ops.test.ts` |
| `FR-OPS-01..03` | Platform health overview, tenant provisioning/pause, 30m audited `ElevatedAccessGrant` | `ops/*` | `phase5.admin-ops.test.ts` |
| `FR-AUD-01`, `NFR-SEC-*`, `NFR-OBS-01` | Audit logging, HMAC CSRF, Zod input checks, Helmet, Pino redaction + `X-Request-Id`, `/healthz`, `/readyz` | `middleware/*`, `audit.models.ts`, `app.ts` | All 6 Vitest suites |

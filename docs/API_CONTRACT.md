# TimeBank API Contract (Complete Coverage)

All endpoints defined in [src/api/endpoints.ts](file:///d:/College%20project%20for%20ysm/src/api/endpoints.ts) and consumed by `HttpApiAdapter` ([src/api/client.ts](file:///d:/College%20project%20for%20ysm/src/api/client.ts)) are implemented and return direct domain payloads matching [src/types/domain.ts](file:///d:/College%20project%20for%20ysm/src/types/domain.ts).

## Centralized Error Format

```json
{
  "code": "VALIDATION_ERROR | UNAUTHORIZED | SESSION_EXPIRED | FORBIDDEN | TENANT_ISOLATION_DENIED | NOT_FOUND | CONFLICT | INSUFFICIENT_CREDITS | RATE_LIMITED",
  "message": "Human-readable actionable explanation",
  "details": { "field": "Optional per-field validation message" }
}
```

## Implemented Endpoint Inventory

### Health & Auth
- `GET /healthz`, `GET /api/healthz` — Liveness probe
- `GET /readyz`, `GET /api/readyz` — MongoDB readiness ping
- `GET /api/auth/csrf` — CSRF token bootstrap (`tb_csrf_key` / session-bound HMAC)
- `GET /api/auth/session` — Restore authenticated `SessionState` or report `sessionExpired`
- `POST /api/auth/login` — Argon2id authentication, 5-failure 15m lockout, session regeneration
- `POST /api/auth/logout` — Delete server session & clear `tb_sid`
- `POST /api/auth/session/tenant` — Switch active campus (`403 TENANT_ISOLATION_DENIED` if unauthorized)
- `POST /api/auth/register` — Create unverified account, membership, profile, wallet & hashed verify token
- `POST /api/auth/verify-email` — Consume single-use token, verify email & grant one-time 2.00 cr signup bonus
- `POST /api/auth/resend-verification` — Non-enumerating resend (max 3/hr per account)
- `POST /api/auth/forgot-password` — Non-enumerating single-use 60m reset token dispatch
- `POST /api/auth/reset-password` — Consume single-use token, update Argon2id hash & revoke all sessions

### Public Discovery (`/api/public`)
- `GET /api/public/tenants` — Active communities
- `GET /api/public/t/:slug/explore` — Public teacher discovery (filtering, sorting, pagination, no private PII)
- `GET /api/public/t/:slug/teachers/:userId` — Public teacher profile

### Member Workspace (`/api/t/:slug`, requires `requireAuth` + `resolveTenantContext`)
- `GET /dashboard` — Member dashboard KPIs, incoming requests, upcoming sessions, recommendations, demand counts
- `GET /explore`, `GET /categories`, `GET /members/:userId` — Authenticated discovery (excludes blocked pairs, includes wanted-skill recommendations & reviews)
- `GET/PATCH /profile`, `POST/DELETE /profile/offered-skills`, `POST/DELETE /profile/wanted-skills`, `POST/DELETE /profile/availability`, `GET /profile/blocked`, `POST/DELETE /members/:userId/block`
- `GET/POST /bookings`, `GET /bookings/:id`, `POST /bookings/:id/{accept,decline,withdraw,cancel,confirm-delivery,confirm-receipt,report-no-show,contest-no-show,dispute,dispute/respond,messages,review}`, `PATCH /bookings/:id/meeting-link`
- `GET /wallet` — Scoped wallet balance + paginated/filtered ledger
- `GET /notifications`, `POST /notifications/:id/read`, `POST /notifications/read-all`
- `GET/POST /reports`, `POST /support`

### Tenant Admin (`/api/t/:slug/admin`, requires `tenant_admin` in `:slug`)
- `GET /dashboard`, `GET /users`, `PATCH /users/:userId/status`, `GET /skills`, `POST /categories`, `POST /skills`, `PATCH /skills/:skillId`, `GET /bookings`, `GET /transactions`, `GET /disputes`, `POST /disputes/:disputeId/resolve`, `GET /reports`, `POST /reports/:reportId/action`, `GET /audit`

### Platform Operations (`/api/ops`, requires `platform_operator`)
- `GET /overview`, `POST /tenants`, `PATCH /tenants/:slug/status`, `POST /elevate`, `GET /t/:slug/bookings/:bookingId?grantId=...`

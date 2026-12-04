# PROJECT MEMORY

## Current State
- Backend Status: Complete (Phases 1–5 implemented, wired, and verified: 6 suites / 31 integration tests passing, `tsc --noEmit` & `vite build` passing).
- Current Module: All backend modules complete.
- Current Implementation Phase: Phase 5 of 5 complete.

## Completed
- **Phase 1**: Express app/server split, Zod env validation, MongoDB `rs0` connection, Pino redacted logging + `X-Request-Id`, Helmet, CORS allowlist, centralized `{ code, message, details? }` error handler, Argon2id login + 5-attempt lockout, opaque `tb_sid` sessions (`sha256` hashed, regenerated on login, idle + absolute TTL), HMAC session/anon CSRF, tenant isolation & RBAC middleware, dashboard & notification reads, dev seed (`fergusson-campus` + `indie-makers-blr`).
- **Phase 2**: Registration, single-use hashed email verification (`verify-email`) with atomic 2.00 cr signup bonus, `resend-verification` (3/hr limit), `forgot-password` + `reset-password` (revokes all sessions), `dev_mail_outbox` sink, public & member discovery (`/explore`, `/categories`, `/members/:id`), profile/skills/availability CRUD & member blocking.
- **Phase 3**: Transactional bookings (`create`, `accept`, `decline`, `withdraw`, `cancel` with 24h 50/50 split, `meeting-link`, `confirm-delivery`, `confirm-receipt`), atomic escrow wallet & immutable hundredths ledger with `IdempotencyModel`, booking message thread, notification `read`/`read-all`, and `bookingSweep.ts` worker.
- **Phase 4**: No-show claims (`report-no-show`, `contest-no-show`), disputes (`dispute`, `dispute/respond`), single-review enforcement + rating recalculation, safety reports (24h merge without escrow freeze), support tickets.
- **Phase 5**: Tenant admin workspace (`/api/t/:slug/admin/*` — KPIs + reconciliation check, user suspend/reactivate with auto-cancel of pending requests, skill catalogue CRUD, dispute adjudication, report actions, audit log) and Platform Ops (`/api/ops/*` — overview, tenant provisioning/status, 30m audited `ElevatedAccessGrant`).

## In Progress
- None (all known backend requirements complete).

## Important Decisions
- `DEC-01`: Integer hundredths (`availableHundredths`, `heldHundredths`) across DB & API (1.00 cr = 100).
- `DEC-02`: Tenant-aware `/api/t/:slug/...` routes enforced via `Tenant` + `TenantMembership`.
- `DEC-03`: Unified `POST /api/auth/login` with server-side RBAC (`member`, `tenant_admin`, `platform_operator`).
- `DEC-04`: Session/anon-bound HMAC CSRF (`tb_csrf_key` pre-login, `sidHash` post-login).
- `DEC-05`: Stale unconfirmed `Scheduled` bookings (without `noShowClaim`) remain untouched by `bookingSweep` pending PO sign-off between v1.1 and v1.2 Draft.

## Important Constraints
- Preserve `src/api/endpoints.ts`, `HttpApiAdapter`, and `src/types/domain.ts` contract (no wrapper object).
- Root `tsconfig.json` includes `backend/` (`npm run lint` checks all `.ts` files).
- MongoDB must run as a replica set (`rs0`) for multi-document escrow/auth transactions.

## Known Issues
- Chrome DevTools MCP (`DevToolsActivePort`) unavailable on host; HTTP/Vite-proxy round-trip verified via Supertest & Node proxy verification script.

## Next Actions
- Configure the implemented Resend sender, managed MongoDB replica set, persistent Express host and Vercel API rewrite. Verify email and API behavior in a preview deployment. See [deployment setup](DEPLOYMENT.md).

## Important Files
- `backend/src/app.ts` & `server.ts` — Express app factory, middleware, background sweep scheduler
- `backend/src/modules/auth/*` — Identity, opaque sessions, verification/reset tokens, dev mail outbox
- `backend/src/modules/discovery/*` & `members/*` — Public/member teacher search, profiles, blocking
- `backend/src/modules/bookings/*` & `wallet/*` — Escrow transactions, ledger, idempotency
- `backend/src/modules/moderation/*` — No-show claims, disputes, reviews, safety reports, support, audit log
- `backend/src/modules/admin/*` & `ops/*` — Tenant Admin & Platform Operations APIs
- `backend/src/jobs/bookingSweep.ts` — Scheduled expiry, 48h auto-release & uncontested no-show worker

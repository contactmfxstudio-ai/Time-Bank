# Changelog

## 2026-12-04 — Complete TimeBank Backend (Phases 1–5)
- **Phase 1**: Express modular-monolith bootstrap (`app.ts`, `server.ts`), Zod env config, MongoDB `rs0` connectivity, Pino redacted logging, Helmet/CORS/CSRF/session middleware, tenant isolation & RBAC guards, `/api/auth/{csrf,session,login,logout,session/tenant}`, `/api/t/:slug/{dashboard,notifications}`, dev seed, Vite `/api` proxy, and 16 integration tests.
- **Phase 2**: Registration, single-use hashed email verification with one-time 2.00 cr signup bonus, resend-verification rate limiting, forgot/reset password with full session revocation, `dev_mail_outbox` sink, `/api/public/*`, `/api/t/:slug/{explore,categories,members/:userId,profile*,members/:userId/block}`, and 5 integration tests.
- **Phase 3**: Transactional booking lifecycle (`create`, `accept`, `decline`, `withdraw`, `cancel`, `meeting-link`, `confirm-delivery`, `confirm-receipt`, `messages`), atomic hundredths escrow wallet & ledger with `idempotency_keys`, notification read mutations, `bookingSweep.ts` worker, and 4 integration tests.
- **Phase 4**: No-show claim & contestation, dispute opening & response, single-review enforcement & profile rating recalculation, safety reports (24h follow-up merge), support tickets, and 3 integration tests.
- **Phase 5**: Tenant admin workspace (`/api/t/:slug/admin/*`), Platform Ops (`/api/ops/*` including 30m audited elevated support grants), and 3 integration tests (total 6 suites / 31 passing tests).

# Testing & Local Verification Guide

## Automated Verification Commands

```powershell
# 1. TypeScript type-check across frontend and backend
npm run lint

# 2. Backend integration suite (starts an ephemeral single-node rs0 MongoDB on port 27018)
npm run backend:test

# 3. Frontend production bundle check
npm run build
```

## Local Real-Mode Startup (Windows PowerShell)

**Terminal 1 — MongoDB Replica Set (`rs0`)**
```powershell
New-Item -ItemType Directory -Force -Path ".\.local-mongo" | Out-Null
& "C:\Program Files\MongoDB\Server\8.3\bin\mongod.exe" --dbpath ".\.local-mongo" --port 27017 --bind_ip 127.0.0.1 --replSet rs0
```
Initialize the replica set once from another PowerShell window:
```powershell
& "C:\Users\Student\AppData\Local\Programs\mongosh\mongosh.exe" "mongodb://127.0.0.1:27017" --quiet --eval "rs.initiate({_id:'rs0', members:[{_id:0, host:'127.0.0.1:27017'}]})"
```

**Terminal 2 — Seed & Express Backend (`:4000`)**
```powershell
$env:NODE_ENV = "development"
$env:ALLOW_DEV_SEED = "true"
$env:MONGODB_URI = "mongodb://127.0.0.1:27017/timebank_dev?replicaSet=rs0"
npm run backend:seed
npm run backend:dev
```

**Terminal 3 — Vite Frontend in Real Mode (`:3000`)**
```powershell
$env:VITE_API_ADAPTER = "real"
npm run dev
```

## Observed Verification Summary (Phases 1–5)

- `npm run lint`: passed (`tsc --noEmit`, exit code 0).
- `npm run backend:test`: **6 test files, 31/31 integration tests passed** against MongoDB `8.3.8` (`rs0`):
  - `auth.integration.test.ts` (10/10): health/readiness, session check, CSRF & Origin rejection (`403`), NoSQL `$ne` rejection (`422`), Argon2id login + `HttpOnly`/`SameSite=Lax` cookie + `sha256(sid)`, session rotation, unverified/suspended rejection (`403`), 5-failure lockout (`429`), idle expiry (`401 SESSION_EXPIRED`), and logout revocation.
  - `tenant.isolation.test.ts` (6/6): scoped dashboard & notifications, multi-campus switching, cross-tenant `403 TENANT_ISOLATION_DENIED` + audit logs, `404`/`422` slug handling, RBAC gates, and mid-session suspension.
  - `phase2.auth-discovery.test.ts` (5/5): registration, single-use email verification + 2.00 cr bonus, resend 3/hr limit, forgot/reset password + full session revocation, public/member discovery + blocking, profile/skills/availability CRUD.
  - `phase3.bookings-wallet.test.ts` (4/4): transactional escrow booking + idempotent retry + HTTPS accept + messaging, `<24h` 50/50 split cancellation, mutual receipt/delivery single settlement, notification read/read-all + scheduled expiry/auto-release sweep.
  - `phase4.moderation-disputes.test.ts` (3/3): no-show claim & learner contestation into dispute + response, completed booking single review, 24h duplicate safety report merge & support ticket.
  - `phase5.admin-ops.test.ts` (3/3): admin KPIs + zero reconciliation mismatch, cross-tenant & atomic `split_equal` dispute resolution, skill catalogue + member suspension auto-cancel + report action, ops tenant provisioning/pause + audited 30m `ElevatedAccessGrant`.
- `npm run build`: passed (`vite build`, exit code 0).
- Live Vite-proxy -> Express -> MongoDB round-trip check (`verify_e2e.mjs`): passed across `/api/readyz`, SPA HTML, CSRF + login, session restore, dashboard, notifications, logout, post-logout `401`, invalid login `401`, cross-tenant `403 TENANT_ISOLATION_DENIED`, and admin RBAC `403 FORBIDDEN`.

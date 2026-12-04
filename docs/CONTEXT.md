# TimeBank Backend — Context & Handoff

## Project Summary

TimeBank is a campus peer-to-peer skill-exchange web application (`1 hour = 1.00 Time Credit`, 30/60/90/120 min sessions, integer hundredths internal precision). The React + TypeScript + Vite frontend lives in `src/`, and the Node.js + Express + MongoDB modular-monolith backend lives in `backend/`.

## Authoritative References Used

| Source | Role | Location |
|---|---|---|
| Frontend API contract & domain types | Integration contract (`HttpApiAdapter`, `API_ENDPOINTS`, `src/types/domain.ts`) | [src/api/endpoints.ts](file:///d:/College%20project%20for%20ysm/src/api/endpoints.ts), [src/api/client.ts](file:///d:/College%20project%20for%20ysm/src/api/client.ts), [src/types/domain.ts](file:///d:/College%20project%20for%20ysm/src/types/domain.ts) |
| Baseline PRD | Product requirements, RBAC, wallet/booking rules | `TimeBank_PRD_v1.1_MERN_shaikh_Maviya.pdf` |
| Stakeholder Review Draft PRD | Proposed updates (pending PO sign-off where differing from v1.1) | `output/pdf/TimeBank_PRD_v1.2_Stakeholder_Review.pdf` |
| Multi-Tenant SaaS Architecture | Tenant scoping (`/api/t/:slug/...`), hundredths unit (`Decision 02`), session/CSRF/audit rules | `TimeBank_Production_Grade_Multi_Tenant_SaaS_Architecture.pdf` |
| Modular Monolith Architecture | Base module boundaries, security headers, error handling, MongoDB patterns | `TimeBank Production-Ready Modular Monolith Architecture (MERN).pdf` |

> Note: Duplicate PDF copies exist in `public/assets/aistudio/` and `dist/assets/aistudio/`; root / `output/pdf/` copies above are treated as authoritative.

## Current Phase Status

- **Phase 1 (Complete)**: Express app & startup separation, environment validation, MongoDB connection & readiness probes, opaque server-managed sessions (`tb_sid` SHA-256 hashed), Argon2id password hashing + 5-failure lockout, HMAC session/anon-bound CSRF (`tb_csrf_key` + `X-CSRF-Token`), Zod validation, Pino redacted structured logs with `X-Request-Id`, centralized error JSON, tenant-isolated reads (`GET /api/t/:slug/dashboard`, `GET /api/t/:slug/notifications`), RBAC gates on `/api/t/:slug/admin/*` and `/api/ops/*`, Vite `/api` proxy for `VITE_API_ADAPTER=real`, dev seed (`fergusson-campus` + isolated `indie-makers-blr` fixture), and 16 integration tests.
- **Phases 2–5 (Pending)**: See [TODO.md](file:///d:/College%20project%20for%20ysm/docs/TODO.md).

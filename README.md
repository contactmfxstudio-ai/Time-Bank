# TimeBank — Multi-Tenant Skill-Exchange Frontend (Phase 1 / P0)

Responsive React + TypeScript frontend for **TimeBank**, a non-commercial community skill-exchange marketplace (`1 hour = 1.00 Time Credit`, 30/60/90/120 min sessions, integer hundredths precision).

## Running Locally

```bash
npm install
npm run dev
```

Build, typecheck, and backend Phase 1 integration tests:

```bash
npm run lint
npm run backend:test
npm run build
```

For full Phase 1 local real-mode backend startup (MongoDB `rs0`, dev seed, Express API on `:4000`, Vite proxy on `:3000`), architecture notes, and API coverage, see [docs/CONTEXT.md](file:///d:/College%20project%20for%20ysm/docs/CONTEXT.md) and [docs/TESTING.md](file:///d:/College%20project%20for%20ysm/docs/TESTING.md).

## Switching Between Mock Demo & Real Express API

All requests flow through a typed `TimeBankApiClient` (`/src/api/client.ts`) with centralized tenant-scoped endpoints (`/api/t/:tenantSlug/...`) defined in `/src/api/endpoints.ts`.

- **Mock Seeded Mode (default)**: `VITE_API_ADAPTER=mock` runs `/src/api/mockEngine.ts` in memory with fictional members, multi-tenant memberships, atomic hundredths ledger updates, role checks, idempotency keys, and simulated network faults.
- **Real Express HTTP Mode**: Set `VITE_API_ADAPTER=real` (or toggle **HTTP /api** in the bottom-right **DEMO MODE** bar). `HttpApiAdapter` uses same-origin `credentials: 'include'` session cookies and fetches/attaches `X-CSRF-Token` on all mutations.

## Demo Accounts & Key Verification Flows

Use the collapsible **DEMO MODE** bar in the bottom-right corner (or sign in at `/login`):

| Fictional Persona | Role & Scope | Email |
| :--- | :--- | :--- |
| Maviya Shaikh | Member in **Fergusson Campus** & **Indie Makers Bengaluru** | `maviya.shaikh@fergusson.edu` |
| Rahul Sharma | Member (Python teacher) in **Fergusson Campus** | `rahul.sharma@fergusson.edu` |
| Sana Ansari | Tenant Admin in **Fergusson Campus** | `sana.ansari@fergusson.edu` |
| Vikram Rao | Tenant Admin in **Indie Makers Bengaluru** | `vikram.rao@indiemakers.in` |
| Meera Kulkarni | Platform Operator (`/ops`) | `meera.kulkarni@timebank.ops` |

### Reviewing the 5 Core Acceptance Scenarios

1. **Booking, Escrow Hold & Mutual Settlement**: As Maviya, request a 60-min session (`1.00 cr` held) -> switch to Rahul to accept with an `https://` meeting link -> open `#TB-2088` (past end time) to confirm receipt/delivery in either order and verify atomic ledger settlement.
2. **30-Minute Late Cancellation Split (`0.25 cr`)**: Open `#TB-2095` (scheduled < 24h away) as Maviya and cancel -> `0.50 cr` hold splits cleanly into `0.25 cr` refunded to learner and `0.25 cr` awarded to teacher in Wallet & Ledger.
3. **Dispute Freeze & Moderator Adjudication**: Switch to Sana Ansari (`Tenant Admin`), open **Disputes**, and adjudicate `#TB-2070` / `DISP-107` with a written reason (>=10 chars).
4. **Tenant Isolation & Role Boundaries**: Switch between `fergusson-campus` and `indie-makers-blr` in the sidebar switcher; click **Test cross-tenant 403** in the DEMO bar or try opening `/ops` as a member/tenant admin to verify `403 Access Denied`.
5. **Idempotent Retry on Network Timeout**: In DEMO bar, choose **Simulate timeout on next write**, submit a booking request, and retry using the preserved `submissionKey` to confirm zero duplicate bookings or credit holds.

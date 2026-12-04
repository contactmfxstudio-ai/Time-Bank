# TimeBank Database Design & Seeding

## MongoDB Deployment Requirement

TimeBank requires a MongoDB replica set (`replicaSet=rs0`) so multi-document transactions execute atomically across wallets, ledger transactions, bookings, disputes, tokens, and idempotency records.

## Credit Representation Convention

All balances and ledger deltas store **integer hundredths of a Time Credit** (`1.00 cr = 100`, `0.50 cr = 50`, `0.25 cr = 25`).

## Collections & Indexes

| Collection | Purpose | Key Indexes |
|---|---|---|
| `users` | Global identity, Argon2id `passwordHash`, lockout counters | `id` (unique), `email` (unique) |
| `auth_sessions` | Opaque hashed sessions (`sidHash`), `idleExpiresAt`, `expiresAt` | `sidHash` (unique), `userId`, TTL `expiresAt` |
| `auth_tokens` | Single-use hashed verification & password-reset tokens | `tokenHash` (unique), `userId`, TTL `expiresAt` |
| `dev_mail_outbox` | Non-production verification/reset email sink (`NODE_ENV !== 'production'`) | `id` (unique), `to` |
| `tenants` | Campus/community configs & policy windows | `id` (unique), `slug` (unique) |
| `tenant_memberships` | Per-campus role, status, `authVersion` | `{ tenantId, userId }` (unique), `{ tenantSlug, userId }` (unique) |
| `skill_categories`, `skill_items` | Campus-scoped skill taxonomy | `id` (unique), `tenantId` |
| `member_profiles` | Campus-scoped profile, offered/wanted skills, availability, ratings | `{ tenantId, userId }` (unique) |
| `member_blocks` | Campus-scoped member block pairs | `{ tenantId, blockerId, blockedId }` (unique) |
| `wallets` | Campus-scoped `availableHundredths` & `heldHundredths` (`>= 0`) | `{ tenantId, userId }` (unique) |
| `ledger_transactions` | Immutable hundredths audit ledger | `id` (unique), `{ tenantId, userId, createdAtUtc: -1 }` |
| `bookings` | Campus-scoped sessions & timelines | `id` (unique), `{ tenantId, referenceCode }` (unique), `{ tenantId, teacherId, status }`, `{ tenantId, learnerId, status }` |
| `booking_messages` | Participant message threads | `id` (unique), `{ tenantId, bookingId, createdAtUtc: 1 }` |
| `reviews` | Session ratings (`removedByModeration` flag) | `id` (unique), `{ tenantId, bookingId, authorId }` (unique) |
| `disputes` | Frozen escrow dispute cases & resolutions | `id` (unique), `caseNumber` (unique), `{ tenantId, bookingId }` (unique) |
| `safety_reports` | Safety reports with 24h follow-up merge | `id` (unique), `referenceNumber` (unique), `{ tenantId, reporterId, targetId, createdAtUtc: -1 }` |
| `support_tickets` | Campus-scoped support requests | `id` (unique), `referenceNumber` (unique) |
| `notifications` | Campus-scoped member notifications | `id` (unique), `{ tenantId, userId, createdAtUtc: -1 }` |
| `audit_logs` | Immutable security, admin & ops audit log | `id` (unique), `{ scope, createdAtUtc: -1 }`, `{ tenantId, createdAtUtc: -1 }` |
| `idempotency_keys` | Atomic `submissionKey` deduplication cache | `key` (unique), TTL `createdAt` (30d) |
| `counters` | Atomic booking reference sequences | `_id` (unique) |
| `elevated_access_grants` | Time-boxed 30m platform support elevation grants | `id` (unique), `operatorId` |

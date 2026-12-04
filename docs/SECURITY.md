# TimeBank Security Architecture & Controls

1. **Identity, Passwords & Lockout**:
   - Passwords are hashed with **Argon2id** (`memoryCost: 65536`, `timeCost: 3`, `parallelism: 1`).
   - Account lockout activates after `5` failed login attempts for `15` minutes (`429 RATE_LIMITED`), persisted on the user record and recorded in `audit_logs`.
   - Generic responses prevent email enumeration on login (`401 UNAUTHORIZED`), `resend-verification` (`200`), and `forgot-password` (`200`).
2. **Sessions & Cookies**:
   - Opaque random 32-byte session tokens (`tb_sid`) stored in MongoDB `auth_sessions` strictly as `sha256(sid)` digests (`sidHash`).
   - Cookies use `HttpOnly: true`, `SameSite: 'lax'`, `Path: '/'`, and `Secure: true` when `NODE_ENV === 'production'`.
   - Session IDs are rotated on every sign-in, invalidated on logout, and wiped across all devices on `reset-password`. Rolling idle (`60m`) and absolute (`168h`) expirations apply.
3. **Single-Use Verification & Reset Tokens**:
   - Random tokens are stored as `sha256(token)` in `auth_tokens` with TTL expiration (`24h` verify, `60m` reset) and atomic single-use `usedAt` consumption inside transactions.
   - Plaintext action tokens are withheld from normal JSON API responses and production logs (`dev_mail_outbox` captures dev/test emails only when `NODE_ENV !== 'production'`).
4. **CSRF & Origin Protection**:
   - `GET /api/auth/csrf` sets `HttpOnly` `tb_csrf_key` if missing and returns `HMAC-SHA256(CSRF_SECRET, 'sid:' + sidHash | 'anon:' + tb_csrf_key)`.
   - All `POST`/`PATCH`/`DELETE` requests require matching `X-CSRF-Token` (constant-time comparison) plus allowlisted `Origin`/`Referer`.
5. **Authorization, Validation & Safe Operations**:
   - Actor identity (`userId`), roles (`member`, `tenant_admin`, `platform_operator`), and tenant scope (`tenantId`) are derived solely server-side via `attachOptionalAuth`, `resolveTenantContext`, `requireTenantRole`, and `requirePlatformRole`.
   - Strict `.strict()` Zod schemas validate bodies, params, and queries (rejecting unexpected fields and NoSQL `$` operator payloads with `422 VALIDATION_ERROR`).
   - Helmet security headers, explicit `CORS_ORIGIN` allowlist, rate limiting (`express-rate-limit`), and Pino header/token redaction (`cookie`, `x-csrf-token`, `set-cookie`, `password`, `token`) protect runtime telemetry and responses.

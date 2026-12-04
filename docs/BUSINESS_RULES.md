# TimeBank Business Rules & Invariants

1. **Time Credit Valuation**:
   - `1 hour = 1.00 Time Credit`, stored internally as **integer hundredths** (`100` per credit).
   - Valid session durations: `30` (`50`), `60` (`100`), `90` (`150`), or `120` (`200`) minutes.
2. **Wallet & Ledger Invariants**:
   - Wallet balances are strictly scoped by `{ tenantId, userId }` and never transferable across communities.
   - Conditional `$inc` updates inside MongoDB transactions ensure `availableHundredths >= 0` and `heldHundredths >= 0`.
   - Every wallet balance mutation appends an immutable `LedgerTransaction` with post-transaction `availableAfterHundredths` and `heldAfterHundredths`.
   - Platform-wide single signup bonus guard (`User.signupBonusGrantedTenantId`) grants `200` hundredths only once across a user's lifetime upon first email verification.
3. **Booking Escrow & Cancellation Policy**:
   - `createBooking` validates future start time inside teacher weekly availability (`Intl.DateTimeFormat` timezone check), no calendar overlap (`Scheduled`/`Delivered`), active non-blocked members, sufficient `availableHundredths`, and deduplicates via `IdempotencyModel`.
   - `accept` requires an `https://` meeting link and no calendar conflict.
   - `decline` and `withdraw` release `100%` of the hold back to the learner.
   - `cancel` is allowed only before `startTimeUtc`: teacher cancel or learner cancel `>= 24h` refunds `100%` (teacher cancel increments `strikesLast90Days`); learner cancel `< 24h` splits `Math.floor(cost / 2)` to teacher and `cost - teacherShare` to learner (`0.25 cr` each on 30-min sessions).
   - `confirm-delivery` & `confirm-receipt` open after `endTimeUtc`; mutual confirmation settles `held -> spend + earn` once; teacher delivery opens a 48h auto-release window (`autoReleaseAtUtc`).
4. **Disputes, No-Shows, Reviews & Moderation**:
   - No-show claims open at `startTimeUtc + 15m`; learners have 48h to contest into a `Disputed` freeze before `bookingSweep` settles uncontested claims.
   - Opening a dispute freezes escrow (`status = Disputed`, clears `autoReleaseAtUtc`). Tenant Admin resolutions (`refund_learner`, `release_to_teacher`, `split_equal`) require `>= 10` char reason, execute atomically once, and write `AuditLog`.
   - One review per participant per `Completed` booking; `ratingAvg` displays once `>= 3` non-removed reviews exist.
   - Safety reports do not freeze escrow and merge follow-ups from the same reporter on the same target within 24h.
5. **Suspended Memberships & Privacy**:
   - Suspending a teacher auto-cancels their pending `Requested` bookings and refunds learner holds.
   - Tenant Admins may read booking messages only if a `DisputeCase` or `SafetyReport` exists on that booking; Platform Operators require an unexpired, explicitly justified 30m `ElevatedAccessGrant` (`ELEVATED_RECORD_INSPECTED` audited).

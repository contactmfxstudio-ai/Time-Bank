# Remaining External & Product Items

All application backend endpoints for Phases 1–5 are implemented and tested. Remaining items are deployment/external configuration or deferred policy sign-off only:

1. **Production mail configuration and verification**: The Resend sender and verification/reset links are implemented. Configure the API key and verified sender, then confirm inbox delivery through the deployed frontend.
2. **Stale Unconfirmed Booking Policy (`DEC-05`)**:
   - Confirm Product Owner sign-off on whether unconfirmed `Scheduled` bookings past `end + 48h` (with no delivery confirmation and no no-show claim) should auto-refund as proposed in PRD v1.2 Draft or remain manual/moderator-handled per v1.1 (`bookingSweep.ts`).
3. **Production Deployment Wiring**:
   - Configure Vercel `/api/*` rewrites (or `CORS_ORIGIN` + `TRUST_PROXY=true`) and managed MongoDB Atlas replica-set URI + 32+ char `SESSION_SECRET` / `CSRF_SECRET` environment variables.

# TimeBank production deployment

## Express host

Run the Express app as a persistent Node service with `npm run backend:start`. Run `npm ci` with development dependencies included because this command uses tsx. The booking scheduler runs in this process.

Set these variables on the backend host:

- `NODE_ENV=production` and the host-provided `PORT`
- `MONGODB_URI` for a managed replica set with a least-privilege application database user
- `SESSION_SECRET` and `CSRF_SECRET` with separate random values of at least 32 characters
- `PUBLIC_APP_ORIGIN` and `CORS_ORIGIN` to the exact public HTTPS origin of the frontend
- `RESEND_API_KEY` and `EMAIL_FROM`, using a sender on a verified domain
- Configure `TRUST_PROXY=true` only where the host has one trusted proxy hop that overwrites forwarded headers

Verify the API host returns a healthy response from `/api/healthz`. Set up the initial legitimate community and admin membership before opening registrations. The development seed is disabled in production and must not be used with the production database.

## Vercel frontend

Use `VITE_API_ADAPTER=real` for the production frontend build after the backend and mail sender are configured. Add the API rewrite ahead of the SPA fallback. Replace the example origin with the deployed Express origin in the Vercel project config.

    {
      "rewrites": [
        { "source": "/api/:path*", "destination": "https://api.example.com/api/:path*" },
        { "source": "/(.*)", "destination": "/index.html" }
      ]
    }

Test in a preview before switching the public site. Verify `/api/healthz` on the frontend domain, then register with a test inbox, open the verification link, sign in, refresh, sign out, and test password reset. Check that the session cookie works through the same public origin and that direct links to /register and /login load. Verify a test booking through settlement and confirm the credit ledger balances.

Verification and reset emails are sent using Resend in production. Development and integration tests use the local MongoDB outbox. Provider acceptance is not a guarantee of inbox delivery, so the preview inbox check is required.

The stale unconfirmed booking policy still awaits product approval. The existing worker behavior remains in effect.

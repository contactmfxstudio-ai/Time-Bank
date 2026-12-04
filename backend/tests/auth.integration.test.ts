import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { SESSION_COOKIE_NAME, sha256Hex } from '../src/middleware/csrf.ts';
import { AuthSessionModel } from '../src/modules/auth/auth.models.ts';
import { AuditLogModel } from '../src/modules/moderation/audit.models.ts';
import { seedDatabase } from '../src/seed/devSeed.ts';
import { getCsrfToken, initTestApp, signInAs, teardownTestApp } from './setup.ts';

function extractCookieValue(setCookieHeaders: string[] | undefined, cookieName: string): string | null {
  if (!setCookieHeaders) return null;
  for (const raw of setCookieHeaders) {
    if (raw.startsWith(`${cookieName}=`)) {
      return raw.slice(cookieName.length + 1).split(';')[0] ?? null;
    }
  }
  return null;
}

describe('Phase 1 Authentication, CSRF & Session Integration', () => {
  let app: Awaited<ReturnType<typeof initTestApp>>['app'];

  beforeAll(async () => {
    const initialized = await initTestApp();
    app = initialized.app;
  });

  beforeEach(async () => {
    await seedDatabase({ reset: true });
  });

  afterAll(async () => {
    await teardownTestApp();
  });

  it('serves /healthz and /readyz with MongoDB readiness', async () => {
    const health = await request(app).get('/healthz').expect(200);
    expect(health.body).toEqual({ status: 'ok', service: 'timebank-api' });

    const ready = await request(app).get('/readyz').expect(200);
    expect(ready.body).toEqual({
      status: 'ok',
      service: 'timebank-api',
      checks: { mongodb: 'up' },
    });

    const apiReady = await request(app).get('/api/readyz').expect(200);
    expect(apiReady.body.status).toBe('ok');
  });

  it('returns unauthenticated session state without error when no cookie is present', async () => {
    const res = await request(app).get('/api/auth/session').expect(200);
    expect(res.body).toEqual({
      authenticated: false,
      user: null,
      memberships: [],
      activeTenantSlug: null,
    });
  });

  it('rejects state-changing requests missing CSRF token, invalid CSRF token, or disallowed Origin', async () => {
    const missingCsrf = await request(app)
      .post('/api/auth/login')
      .send({ email: 'maviya.shaikh@fergusson.edu', password: 'DemoPass1!' })
      .expect(403);
    expect(missingCsrf.body.code).toBe('FORBIDDEN');

    const agent = request.agent(app);
    await getCsrfToken(agent);

    const badCsrf = await agent
      .post('/api/auth/login')
      .set('X-CSRF-Token', 'tampered-invalid-token')
      .send({ email: 'maviya.shaikh@fergusson.edu', password: 'DemoPass1!' })
      .expect(403);
    expect(badCsrf.body.code).toBe('FORBIDDEN');

    const validCsrf = await getCsrfToken(agent);
    const badOrigin = await agent
      .post('/api/auth/login')
      .set('Origin', 'https://malicious.example.com')
      .set('X-CSRF-Token', validCsrf)
      .send({ email: 'maviya.shaikh@fergusson.edu', password: 'DemoPass1!' })
      .expect(403);
    expect(badOrigin.body.code).toBe('FORBIDDEN');
  });

  it('rejects malformed input and NoSQL operator objects with 422 VALIDATION_ERROR', async () => {
    const agent = request.agent(app);
    const csrf = await getCsrfToken(agent);

    const injectionRes = await agent
      .post('/api/auth/login')
      .set('X-CSRF-Token', csrf)
      .send({ email: { $ne: null }, password: { $ne: '' } })
      .expect(422);

    expect(injectionRes.body.code).toBe('VALIDATION_ERROR');
    expect(injectionRes.body.details).toBeDefined();
  });

  it('signs in verified seeded member, sets HttpOnly cookie, hashes sid in DB, and restores session', async () => {
    const agent = request.agent(app);
    const loginRes = await signInAs(agent, 'maviya.shaikh@fergusson.edu', 'DemoPass1!');

    expect(loginRes.status).toBe(200);
    expect(loginRes.body.authenticated).toBe(true);
    expect(loginRes.body.user.id).toBe('usr-maviya');
    expect(loginRes.body.user.passwordHash).toBeUndefined();
    expect(loginRes.body.activeTenantSlug).toBe('fergusson-campus');
    expect(loginRes.body.memberships.map((m: { tenantSlug: string }) => m.tenantSlug)).toEqual([
      'fergusson-campus',
      'indie-makers-blr',
    ]);

    const setCookies = loginRes.headers['set-cookie'] as unknown as string[];
    const sidHeader = setCookies.find((c) => c.startsWith(`${SESSION_COOKIE_NAME}=`));
    expect(sidHeader).toBeDefined();
    expect(sidHeader).toContain('HttpOnly');
    expect(sidHeader).toContain('SameSite=Lax');

    const rawSid = decodeURIComponent(extractCookieValue(setCookies, SESSION_COOKIE_NAME)!);
    const dbSession = await AuthSessionModel.findOne({ sidHash: sha256Hex(rawSid) }).lean();
    expect(dbSession).not.toBeNull();
    expect(dbSession?.sidHash).not.toBe(rawSid);

    const restored = await agent.get('/api/auth/session').expect(200);
    expect(restored.body.authenticated).toBe(true);
    expect(restored.body.user.email).toBe('maviya.shaikh@fergusson.edu');
  });

  it('regenerates session ID on re-login and invalidates prior session', async () => {
    const agent = request.agent(app);
    const first = await signInAs(agent, 'maviya.shaikh@fergusson.edu', 'DemoPass1!');
    expect(first.status).toBe(200);
    const firstRawSid = decodeURIComponent(
      extractCookieValue(first.headers['set-cookie'] as unknown as string[], SESSION_COOKIE_NAME)!
    );

    const second = await signInAs(agent, 'maviya.shaikh@fergusson.edu', 'DemoPass1!');
    expect(second.status).toBe(200);
    const secondRawSid = decodeURIComponent(
      extractCookieValue(second.headers['set-cookie'] as unknown as string[], SESSION_COOKIE_NAME)!
    );

    expect(secondRawSid).not.toBe(firstRawSid);
    expect(await AuthSessionModel.findOne({ sidHash: sha256Hex(firstRawSid) })).toBeNull();
    expect(await AuthSessionModel.findOne({ sidHash: sha256Hex(secondRawSid) })).not.toBeNull();
  });

  it('rejects unverified and suspended accounts cleanly', async () => {
    const agent = request.agent(app);

    const unverified = await signInAs(agent, 'unverified.student@fergusson.edu', 'DemoPass1!');
    expect(unverified.status).toBe(403);
    expect(unverified.body.code).toBe('FORBIDDEN');

    const suspended = await signInAs(agent, 'suspended.member@fergusson.edu', 'DemoPass1!');
    expect(suspended.status).toBe(403);
    expect(suspended.body.code).toBe('FORBIDDEN');

    const session = await agent.get('/api/auth/session').expect(200);
    expect(session.body.authenticated).toBe(false);
  });

  it('rejects invalid credentials and locks account after 5 consecutive failures', async () => {
    const agent = request.agent(app);

    for (let i = 1; i <= 4; i++) {
      const fail = await signInAs(agent, 'rahul.sharma@fergusson.edu', 'WrongPass1!');
      expect(fail.status).toBe(401);
      expect(fail.body.code).toBe('UNAUTHORIZED');
    }

    const fifth = await signInAs(agent, 'rahul.sharma@fergusson.edu', 'WrongPass1!');
    expect(fifth.status).toBe(429);
    expect(fifth.body.code).toBe('RATE_LIMITED');

    // Even the real password must be blocked while locked
    const duringLock = await signInAs(agent, 'rahul.sharma@fergusson.edu', 'DemoPass1!');
    expect(duringLock.status).toBe(429);
    expect(duringLock.body.code).toBe('RATE_LIMITED');

    const auditCount = await AuditLogModel.countDocuments({
      actorId: 'usr-rahul',
      action: 'AUTH_LOGIN_LOCKED',
    });
    expect(auditCount).toBeGreaterThanOrEqual(1);
  });

  it('detects expired idle sessions and rejects protected calls with 401 SESSION_EXPIRED', async () => {
    const agent = request.agent(app);
    const loginRes = await signInAs(agent, 'rahul.sharma@fergusson.edu', 'DemoPass1!');
    expect(loginRes.status).toBe(200);

    await AuthSessionModel.updateMany(
      { userId: 'usr-rahul' },
      { $set: { idleExpiresAt: new Date(Date.now() - 60_000) } }
    );

    const dashRes = await agent.get('/api/t/fergusson-campus/dashboard').expect(401);
    expect(dashRes.body.code).toBe('SESSION_EXPIRED');

    // Fresh request with expired session cookie on /session clears cookie and marks sessionExpired
    const agent2 = request.agent(app);
    await signInAs(agent2, 'maviya.shaikh@fergusson.edu', 'DemoPass1!');
    await AuthSessionModel.updateMany(
      { userId: 'usr-maviya' },
      { $set: { idleExpiresAt: new Date(Date.now() - 60_000) } }
    );
    const sessionRes = await agent2.get('/api/auth/session').expect(200);
    expect(sessionRes.body.authenticated).toBe(false);
    expect(sessionRes.body.sessionExpired).toBe(true);
  });

  it('invalidates server session on logout and revokes protected access', async () => {
    const agent = request.agent(app);
    await signInAs(agent, 'maviya.shaikh@fergusson.edu', 'DemoPass1!');

    await agent.get('/api/t/fergusson-campus/dashboard').expect(200);

    const csrfAfterLogin = await getCsrfToken(agent);
    await agent.post('/api/auth/logout').set('X-CSRF-Token', csrfAfterLogin).expect(204);

    const afterLogoutSession = await agent.get('/api/auth/session').expect(200);
    expect(afterLogoutSession.body.authenticated).toBe(false);

    const dashAfterLogout = await agent.get('/api/t/fergusson-campus/dashboard').expect(401);
    expect(dashAfterLogout.body.code).toBe('UNAUTHORIZED');
  });
});

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { AuditLogModel } from '../src/modules/moderation/audit.models.ts';
import { TenantMembershipModel } from '../src/modules/tenants/tenant.models.ts';
import { seedDatabase } from '../src/seed/devSeed.ts';
import { getCsrfToken, initTestApp, signInAs, teardownTestApp } from './setup.ts';

describe('Phase 1 Tenant Isolation, RBAC & Scoped Reads', () => {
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

  it('returns scoped dashboard and notifications for an authorized campus member', async () => {
    const agent = request.agent(app);
    await signInAs(agent, 'maviya.shaikh@fergusson.edu', 'DemoPass1!');

    const dash = await agent.get('/api/t/fergusson-campus/dashboard').expect(200);
    expect(dash.body.tenant.slug).toBe('fergusson-campus');
    expect(dash.body.profile.userId).toBe('usr-maviya');
    expect(dash.body.profile.tenantId).toBe('tenant-fergusson');
    expect(dash.body.wallet.tenantId).toBe('tenant-fergusson');
    expect(typeof dash.body.wallet.availableHundredths).toBe('number');
    expect(typeof dash.body.wallet.heldHundredths).toBe('number');
    expect(Array.isArray(dash.body.recommendedTeachers)).toBe(true);
    expect(Array.isArray(dash.body.demandForMySkills)).toBe(true);

    const notifs = await agent.get('/api/t/fergusson-campus/notifications').expect(200);
    expect(Array.isArray(notifs.body)).toBe(true);
    expect(notifs.body.length).toBeGreaterThan(0);
    for (const item of notifs.body) {
      expect(item.tenantId).toBe('tenant-fergusson');
      expect(item.userId).toBe('usr-maviya');
    }
  });

  it('allows multi-campus member to switch to their second authorized tenant cleanly', async () => {
    const agent = request.agent(app);
    await signInAs(agent, 'maviya.shaikh@fergusson.edu', 'DemoPass1!');

    const csrf = await getCsrfToken(agent);
    const switched = await agent
      .post('/api/auth/session/tenant')
      .set('X-CSRF-Token', csrf)
      .send({ tenantSlug: 'indie-makers-blr' })
      .expect(200);
    expect(switched.body.activeTenantSlug).toBe('indie-makers-blr');

    const indieDash = await agent.get('/api/t/indie-makers-blr/dashboard').expect(200);
    expect(indieDash.body.tenant.slug).toBe('indie-makers-blr');
    expect(indieDash.body.wallet.tenantId).toBe('tenant-indie-blr');
    expect(indieDash.body.profile.tenantId).toBe('tenant-indie-blr');
  });

  it('denies cross-tenant reads and tenant switching with 403 TENANT_ISOLATION_DENIED', async () => {
    // Rahul is ONLY in fergusson-campus
    const rahulAgent = request.agent(app);
    const login = await signInAs(rahulAgent, 'rahul.sharma@fergusson.edu', 'DemoPass1!');
    expect(login.status).toBe(200);

    const crossDash = await rahulAgent.get('/api/t/indie-makers-blr/dashboard').expect(403);
    expect(crossDash.body.code).toBe('TENANT_ISOLATION_DENIED');

    const crossNotifs = await rahulAgent.get('/api/t/indie-makers-blr/notifications').expect(403);
    expect(crossNotifs.body.code).toBe('TENANT_ISOLATION_DENIED');

    const csrf = await getCsrfToken(rahulAgent);
    const crossSwitch = await rahulAgent
      .post('/api/auth/session/tenant')
      .set('X-CSRF-Token', csrf)
      .send({ tenantSlug: 'indie-makers-blr' })
      .expect(403);
    expect(crossSwitch.body.code).toBe('TENANT_ISOLATION_DENIED');

    const deniedLogs = await AuditLogModel.countDocuments({
      actorId: 'usr-rahul',
      action: 'TENANT_ACCESS_DENIED',
    });
    expect(deniedLogs).toBeGreaterThanOrEqual(3);

    // Arjun is ONLY in indie-makers-blr
    const arjunAgent = request.agent(app);
    await signInAs(arjunAgent, 'arjun.menon@indiemakers.in', 'DemoPass1!');
    const reverseCross = await arjunAgent.get('/api/t/fergusson-campus/dashboard').expect(403);
    expect(reverseCross.body.code).toBe('TENANT_ISOLATION_DENIED');
  });

  it('returns 404 NOT_FOUND for unknown tenant and 422 VALIDATION_ERROR for malformed slug', async () => {
    const agent = request.agent(app);
    await signInAs(agent, 'maviya.shaikh@fergusson.edu', 'DemoPass1!');

    const unknown = await agent.get('/api/t/does-not-exist/dashboard').expect(404);
    expect(unknown.body.code).toBe('NOT_FOUND');

    const badSlug = await agent.get('/api/t/bad$slug!/dashboard').expect(422);
    expect(badSlug.body.code).toBe('VALIDATION_ERROR');
  });

  it('enforces tenant_admin and platform_operator RBAC before unimplemented endpoints', async () => {
    const memberAgent = request.agent(app);
    await signInAs(memberAgent, 'rahul.sharma@fergusson.edu', 'DemoPass1!');

    const memberToAdmin = await memberAgent
      .get('/api/t/fergusson-campus/admin/dashboard')
      .expect(403);
    expect(memberToAdmin.body.code).toBe('FORBIDDEN');

    const memberToOps = await memberAgent.get('/api/ops/overview').expect(403);
    expect(memberToOps.body.code).toBe('FORBIDDEN');

    const adminAgent = request.agent(app);
    await signInAs(adminAgent, 'sana.ansari@fergusson.edu', 'AdminPass1!');

    // Sana is admin in Fergusson, not in Indie Makers
    const adminCrossTenant = await adminAgent
      .get('/api/t/indie-makers-blr/admin/dashboard')
      .expect(403);
    expect(adminCrossTenant.body.code).toBe('TENANT_ISOLATION_DENIED');
  });

  it('blocks access immediately if an active membership is suspended mid-session', async () => {
    const agent = request.agent(app);
    await signInAs(agent, 'rahul.sharma@fergusson.edu', 'DemoPass1!');
    await agent.get('/api/t/fergusson-campus/dashboard').expect(200);

    await TenantMembershipModel.updateOne(
      { userId: 'usr-rahul', tenantId: 'tenant-fergusson' },
      { $set: { status: 'suspended', suspensionReason: 'Policy check' } }
    );

    const blocked = await agent.get('/api/t/fergusson-campus/dashboard').expect(403);
    expect(blocked.body.code).toBe('FORBIDDEN');
  });
});

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { BookingModel } from '../src/modules/bookings/booking.models.ts';
import { AuditLogModel } from '../src/modules/moderation/audit.models.ts';
import { WalletModel } from '../src/modules/wallet/wallet.models.ts';
import { seedDatabase } from '../src/seed/devSeed.ts';
import { getCsrfToken, initTestApp, signInAs, teardownTestApp } from './setup.ts';

describe('Phase 5 Tenant Admin & Platform Operations', () => {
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

  it('serves admin KPIs with zero reconciliation mismatch, resolves dispute #disp-107, and audits actions', async () => {
    const sana = request.agent(app);
    await signInAs(sana, 'sana.ansari@fergusson.edu', 'AdminPass1!');
    const csrf = await getCsrfToken(sana);

    const dash = await sana.get('/api/t/fergusson-campus/admin/dashboard').expect(200);
    expect(dash.body.tenant.slug).toBe('fergusson-campus');
    expect(dash.body.reconciliationMismatchCount).toBe(0);
    expect(dash.body.openDisputesCount).toBeGreaterThanOrEqual(1);

    const users = await sana.get('/api/t/fergusson-campus/admin/users?q=Kabir').expect(200);
    expect(users.body.length).toBe(1);
    expect(users.body[0].userId).toBe('usr-kabir');

    // Cross-tenant dispute resolution attempt blocked
    const vikram = request.agent(app);
    await signInAs(vikram, 'vikram.rao@indiemakers.in', 'AdminPass1!');
    const vCsrf = await getCsrfToken(vikram);
    await vikram
      .post('/api/t/indie-makers-blr/admin/disputes/disp-107/resolve')
      .set('X-CSRF-Token', vCsrf)
      .send({
        resolution: 'refund_learner',
        reason: 'Attempting cross-tenant dispute resolution.',
        submissionKey: 'cross-disp',
      })
      .expect(403);

    // Sana resolves disp-107 (bk-tb-2070) via split_equal atomically
    const kabirBefore = await WalletModel.findOne({
      tenantId: 'tenant-fergusson',
      userId: 'usr-kabir',
    }).lean();
    const rohanBefore = await WalletModel.findOne({
      tenantId: 'tenant-fergusson',
      userId: 'usr-rohan',
    }).lean();

    const resolved = await sana
      .post('/api/t/fergusson-campus/admin/disputes/disp-107/resolve')
      .set('X-CSRF-Token', csrf)
      .send({
        resolution: 'split_equal',
        reason: 'Both parties had partial connectivity evidence; splitting hold 50/50.',
        submissionKey: 'resolve-disp-107',
      })
      .expect(200);
    expect(resolved.body.status).toBe('Resolved');
    expect(resolved.body.resolution).toBe('split_equal');

    // Duplicate resolution attempt rejected with 409 CONFLICT
    await sana
      .post('/api/t/fergusson-campus/admin/disputes/disp-107/resolve')
      .set('X-CSRF-Token', csrf)
      .send({
        resolution: 'refund_learner',
        reason: 'Trying to re-adjudicate resolved dispute.',
        submissionKey: 'resolve-disp-107-second',
      })
      .expect(409);

    const kabirAfter = await WalletModel.findOne({
      tenantId: 'tenant-fergusson',
      userId: 'usr-kabir',
    }).lean();
    const rohanAfter = await WalletModel.findOne({
      tenantId: 'tenant-fergusson',
      userId: 'usr-rohan',
    }).lean();
    expect(kabirAfter!.availableHundredths).toBe(kabirBefore!.availableHundredths + 50);
    expect(kabirAfter!.heldHundredths).toBe(kabirBefore!.heldHundredths - 100);
    expect(rohanAfter!.availableHundredths).toBe(rohanBefore!.availableHundredths + 50);

    const dashAfter = await sana.get('/api/t/fergusson-campus/admin/dashboard').expect(200);
    expect(dashAfter.body.reconciliationMismatchCount).toBe(0);

    const audit = await sana.get('/api/t/fergusson-campus/admin/audit').expect(200);
    expect(audit.body.some((a: { action: string }) => a.action === 'DISPUTE_RESOLVED')).toBe(true);
  });

  it('manages admin skill catalogue, member suspension auto-cancel, and report moderation', async () => {
    const sana = request.agent(app);
    await signInAs(sana, 'sana.ansari@fergusson.edu', 'AdminPass1!');
    const csrf = await getCsrfToken(sana);

    const cat = await sana
      .post('/api/t/fergusson-campus/admin/categories')
      .set('X-CSRF-Token', csrf)
      .send({ name: 'Cloud & DevOps' })
      .expect(201);

    const skill = await sana
      .post('/api/t/fergusson-campus/admin/skills')
      .set('X-CSRF-Token', csrf)
      .send({ categoryId: cat.body.id, name: 'Docker Basics' })
      .expect(201);

    const renamed = await sana
      .patch(`/api/t/fergusson-campus/admin/skills/${skill.body.id}`)
      .set('X-CSRF-Token', csrf)
      .send({ name: 'Docker & Containers' })
      .expect(200);
    expect(renamed.body.name).toBe('Docker & Containers');

    // Suspending Maviya auto-cancels pending Requested bookings addressed to Maviya (#bk-tb-2091)
    const musabBefore = await WalletModel.findOne({
      tenantId: 'tenant-fergusson',
      userId: 'usr-musab',
    }).lean();

    const suspended = await sana
      .patch('/api/t/fergusson-campus/admin/users/usr-maviya/status')
      .set('X-CSRF-Token', csrf)
      .send({ status: 'suspended', reason: 'Temporary review of repeated late responses.' })
      .expect(200);
    expect(suspended.body.status).toBe('suspended');

    const bk2091 = await BookingModel.findOne({ id: 'bk-tb-2091' }).lean();
    expect(bk2091?.status).toBe('Cancelled');

    const musabAfter = await WalletModel.findOne({
      tenantId: 'tenant-fergusson',
      userId: 'usr-musab',
    }).lean();
    expect(musabAfter!.availableHundredths).toBe(musabBefore!.availableHundredths + 100);
    expect(musabAfter!.heldHundredths).toBe(musabBefore!.heldHundredths - 100);

    // Admin report moderation
    const reports = await sana.get('/api/t/fergusson-campus/admin/reports').expect(200);
    if (reports.body.length > 0) {
      const actioned = await sana
        .post(`/api/t/fergusson-campus/admin/reports/${reports.body[0].id}/action`)
        .set('X-CSRF-Token', csrf)
        .send({ action: 'warn', note: 'Issued formal conduct reminder to participant.' })
        .expect(200);
      expect(actioned.body.status).toBe('Actioned');
    }
  });

  it('provisions tenants, pauses/resumes tenants, and enforces audited support elevation grants', async () => {
    const ops = request.agent(app);
    await signInAs(ops, 'meera.kulkarni@timebank.ops', 'OpsPass1!');
    const csrf = await getCsrfToken(ops);

    const overview = await ops.get('/api/ops/overview').expect(200);
    expect(overview.body.reconciliationMismatchCount).toBe(0);
    expect(overview.body.tenants.length).toBe(2);

    const newTenant = await ops
      .post('/api/ops/tenants')
      .set('X-CSRF-Token', csrf)
      .send({
        name: 'IIT Madras Skill Guild',
        slug: 'iitm-guild',
        region: 'Chennai, India',
        timezone: 'Asia/Kolkata',
      })
      .expect(201);
    expect(newTenant.body.slug).toBe('iitm-guild');

    const paused = await ops
      .patch('/api/ops/tenants/iitm-guild/status')
      .set('X-CSRF-Token', csrf)
      .send({ status: 'paused', reason: 'Scheduled pilot maintenance window.' })
      .expect(200);
    expect(paused.body.status).toBe('paused');

    // Without elevation grant, operator cannot inspect private tenant booking
    await ops.get('/api/ops/t/fergusson-campus/bookings/bk-tb-2070?grantId=fake').expect(403);

    const grant = await ops
      .post('/api/ops/elevate')
      .set('X-CSRF-Token', csrf)
      .send({
        tenantSlug: 'fergusson-campus',
        reason: 'Investigating ticket INC-402 on disputed booking TB-2070.',
      })
      .expect(201);
    expect(grant.body.id).toMatch(/^grant-/);

    const detail = await ops
      .get(`/api/ops/t/fergusson-campus/bookings/bk-tb-2070?grantId=${grant.body.id}`)
      .expect(200);
    expect(detail.body.booking.referenceCode).toBe('TB-2070');

    // Wrong tenant with Fergusson grant rejected
    await ops
      .get(`/api/ops/t/indie-makers-blr/bookings/bk-im-1018?grantId=${grant.body.id}`)
      .expect(403);

    const auditCount = await AuditLogModel.countDocuments({
      scope: 'platform',
      actorId: 'usr-ops',
      action: 'ELEVATED_RECORD_INSPECTED',
    });
    expect(auditCount).toBe(1);
  });
});

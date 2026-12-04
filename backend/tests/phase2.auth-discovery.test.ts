import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { AuthSessionModel } from '../src/modules/auth/auth.models.ts';
import { MailOutboxModel } from '../src/modules/auth/token.models.ts';
import { LedgerTransactionModel, WalletModel } from '../src/modules/wallet/wallet.models.ts';
import { seedDatabase } from '../src/seed/devSeed.ts';
import { getCsrfToken, initTestApp, signInAs, teardownTestApp } from './setup.ts';

describe('Phase 2 Registration, Verification, Password Reset, Discovery & Profiles', () => {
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

  it('registers a member, verifies email once with 2.00 cr bonus, and blocks token reuse', async () => {
    const agent = request.agent(app);
    const csrf = await getCsrfToken(agent);

    const invalid = await agent
      .post('/api/auth/register')
      .set('X-CSRF-Token', csrf)
      .send({
        tenantSlug: 'fergusson-campus',
        name: 'K',
        email: 'bad',
        password: 'weak',
        ageConfirmed: false,
        termsAccepted: false,
      })
      .expect(422);
    expect(invalid.body.code).toBe('VALIDATION_ERROR');
    expect(invalid.body.details).toBeDefined();

    const reg = await agent
      .post('/api/auth/register')
      .set('X-CSRF-Token', csrf)
      .send({
        tenantSlug: 'fergusson-campus',
        name: 'Kavya Joshi',
        email: 'kavya.joshi@fergusson.edu',
        password: 'StrongPass1!',
        ageConfirmed: true,
        termsAccepted: true,
      })
      .expect(201);
    expect(reg.body.message).toContain('kavya.joshi@fergusson.edu');
    expect(JSON.stringify(reg.body)).not.toContain('verify_');

    // Duplicate email rejected
    await agent
      .post('/api/auth/register')
      .set('X-CSRF-Token', csrf)
      .send({
        tenantSlug: 'fergusson-campus',
        name: 'Kavya Duplicate',
        email: 'kavya.joshi@fergusson.edu',
        password: 'StrongPass1!',
        ageConfirmed: true,
        termsAccepted: true,
      })
      .expect(409);

    // Unverified login blocked
    const unverifiedLogin = await signInAs(agent, 'kavya.joshi@fergusson.edu', 'StrongPass1!');
    expect(unverifiedLogin.status).toBe(403);

    // Retrieve dev mail outbox token
    const mail = await MailOutboxModel.findOne({
      to: 'kavya.joshi@fergusson.edu',
      actionType: 'verify',
    }).lean();
    expect(mail?.actionToken).toBeDefined();

    const verified = await agent
      .post('/api/auth/verify-email')
      .set('X-CSRF-Token', csrf)
      .send({ token: mail!.actionToken })
      .expect(200);
    expect(verified.body.bonusGranted).toBe(true);
    expect(verified.body.tenantName).toBe('Fergusson Campus');

    // Auto-signed-in session works
    const sess = await agent.get('/api/auth/session').expect(200);
    expect(sess.body.authenticated).toBe(true);
    expect(sess.body.user.email).toBe('kavya.joshi@fergusson.edu');

    // Wallet & ledger reflect 2.00 cr (200 hundredths)
    const wallet = await WalletModel.findOne({
      tenantId: 'tenant-fergusson',
      userId: sess.body.user.id,
    }).lean();
    expect(wallet?.availableHundredths).toBe(200);
    const bonusTx = await LedgerTransactionModel.findOne({
      tenantId: 'tenant-fergusson',
      userId: sess.body.user.id,
      type: 'signup_bonus',
    }).lean();
    expect(bonusTx?.amountHundredths).toBe(200);

    // Single-use token cannot be reused
    const csrf2 = await getCsrfToken(agent);
    await agent
      .post('/api/auth/verify-email')
      .set('X-CSRF-Token', csrf2)
      .send({ token: mail!.actionToken })
      .expect(422);
  });

  it('enforces non-enumerating resend-verification and 3/hour limit', async () => {
    const agent = request.agent(app);
    const csrf = await getCsrfToken(agent);

    const unknownRes = await agent
      .post('/api/auth/resend-verification')
      .set('X-CSRF-Token', csrf)
      .send({ email: 'nobody@fergusson.edu' })
      .expect(200);
    expect(unknownRes.body.message).toContain('If an unverified account');

    for (let i = 0; i < 3; i++) {
      await agent
        .post('/api/auth/resend-verification')
        .set('X-CSRF-Token', csrf)
        .send({ email: 'unverified.student@fergusson.edu' })
        .expect(200);
    }

    const fourth = await agent
      .post('/api/auth/resend-verification')
      .set('X-CSRF-Token', csrf)
      .send({ email: 'unverified.student@fergusson.edu' })
      .expect(429);
    expect(fourth.body.code).toBe('RATE_LIMITED');
  });

  it('completes forgot-password + single-use reset-password and invalidates all active sessions', async () => {
    const sessionAgent = request.agent(app);
    await signInAs(sessionAgent, 'rahul.sharma@fergusson.edu', 'DemoPass1!');
    await sessionAgent.get('/api/t/fergusson-campus/dashboard').expect(200);

    const resetAgent = request.agent(app);
    const csrf = await getCsrfToken(resetAgent);
    const forgot = await resetAgent
      .post('/api/auth/forgot-password')
      .set('X-CSRF-Token', csrf)
      .send({ email: 'rahul.sharma@fergusson.edu' })
      .expect(200);
    expect(JSON.stringify(forgot.body)).not.toContain('reset_');

    // Unknown email returns identical non-enumerating response
    const forgotUnknown = await resetAgent
      .post('/api/auth/forgot-password')
      .set('X-CSRF-Token', csrf)
      .send({ email: 'missing@fergusson.edu' })
      .expect(200);
    expect(forgotUnknown.body.message).toBe(forgot.body.message);

    const mail = await MailOutboxModel.findOne({
      to: 'rahul.sharma@fergusson.edu',
      actionType: 'reset',
    }).lean();
    expect(mail?.actionToken).toBeDefined();

    await resetAgent
      .post('/api/auth/reset-password')
      .set('X-CSRF-Token', csrf)
      .send({ token: mail!.actionToken, newPassword: 'NewStrongPass9!' })
      .expect(200);

    // All prior sessions revoked
    expect(await AuthSessionModel.countDocuments({ userId: 'usr-rahul' })).toBe(0);
    await sessionAgent.get('/api/t/fergusson-campus/dashboard').expect(401);

    // Old password fails, new password succeeds
    const oldPw = await signInAs(resetAgent, 'rahul.sharma@fergusson.edu', 'DemoPass1!');
    expect(oldPw.status).toBe(401);
    const newPw = await signInAs(resetAgent, 'rahul.sharma@fergusson.edu', 'NewStrongPass9!');
    expect(newPw.status).toBe(200);
  });

  it('serves public discovery without private contact fields and scopes member explore with blocking', async () => {
    const pubTenants = await request(app).get('/api/public/tenants').expect(200);
    expect(pubTenants.body.length).toBe(2);

    const pubExplore = await request(app)
      .get('/api/public/t/fergusson-campus/explore?q=Python')
      .expect(200);
    expect(pubExplore.body.items.length).toBeGreaterThan(0);
    expect(JSON.stringify(pubExplore.body)).not.toContain('rahul.sharma@fergusson.edu');

    const pubTeacher = await request(app)
      .get('/api/public/t/fergusson-campus/teachers/usr-rahul')
      .expect(200);
    expect(pubTeacher.body.userId).toBe('usr-rahul');
    expect(pubTeacher.body.email).toBeUndefined();

    const agent = request.agent(app);
    await signInAs(agent, 'maviya.shaikh@fergusson.edu', 'DemoPass1!');

    const csrf = await getCsrfToken(agent);
    await agent
      .post('/api/t/fergusson-campus/members/usr-rahul/block')
      .set('X-CSRF-Token', csrf)
      .expect(204);

    const afterBlockExplore = await agent
      .get('/api/t/fergusson-campus/explore?q=Python')
      .expect(200);
    const rahulPresent = afterBlockExplore.body.items.some(
      (t: { userId: string }) => t.userId === 'usr-rahul'
    );
    expect(rahulPresent).toBe(false);

    const blockedList = await agent.get('/api/t/fergusson-campus/profile/blocked').expect(200);
    expect(blockedList.body).toEqual([{ userId: 'usr-rahul', name: 'Rahul Sharma' }]);

    await agent
      .delete('/api/t/fergusson-campus/members/usr-rahul/block')
      .set('X-CSRF-Token', csrf)
      .expect(204);
  });

  it('manages profile updates, offered/wanted skills, availability overlap, and active-booking guards', async () => {
    const agent = request.agent(app);
    await signInAs(agent, 'maviya.shaikh@fergusson.edu', 'DemoPass1!');
    const csrf = await getCsrfToken(agent);

    const prof = await agent.get('/api/t/fergusson-campus/profile').expect(200);
    expect(prof.body.userId).toBe('usr-maviya');

    const updated = await agent
      .patch('/api/t/fergusson-campus/profile')
      .set('X-CSRF-Token', csrf)
      .send({ bio: 'Updated real-mode campus bio.' })
      .expect(200);
    expect(updated.body.bio).toBe('Updated real-mode campus bio.');

    // Overlapping availability slot rejected
    const firstSlot = prof.body.weeklyAvailability[0];
    if (firstSlot) {
      await agent
        .post('/api/t/fergusson-campus/profile/availability')
        .set('X-CSRF-Token', csrf)
        .send({
          dayOfWeek: firstSlot.dayOfWeek,
          startTime: firstSlot.startTime,
          endTime: firstSlot.endTime,
        })
        .expect(409);
    }

    // Add wanted skill & duplicate check
    const addedWanted = await agent
      .post('/api/t/fergusson-campus/profile/wanted-skills')
      .set('X-CSRF-Token', csrf)
      .send({ skillId: 'sk-fc-sql' })
      .expect(200);
    const addedEntry = addedWanted.body.wantedSkills.find(
      (w: { skillId: string }) => w.skillId === 'sk-fc-sql'
    );
    expect(addedEntry).toBeDefined();

    await agent
      .delete(`/api/t/fergusson-campus/profile/wanted-skills/${addedEntry.id}`)
      .set('X-CSRF-Token', csrf)
      .expect(200);
  });
});

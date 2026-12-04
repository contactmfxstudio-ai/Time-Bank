import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { WalletModel } from '../src/modules/wallet/wallet.models.ts';
import { seedDatabase } from '../src/seed/devSeed.ts';
import { getCsrfToken, initTestApp, signInAs, teardownTestApp } from './setup.ts';

describe('Phase 4 Reviews, No-Show Claims, Disputes, Safety Reports & Support', () => {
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

  it('handles teacher no-show claim, learner contestation into DisputeCase, and teacher response', async () => {
    const rahul = request.agent(app);
    await signInAs(rahul, 'rahul.sharma@fergusson.edu', 'DemoPass1!');
    const rCsrf = await getCsrfToken(rahul);

    const claim = await rahul
      .post('/api/t/fergusson-campus/bookings/bk-tb-2088/report-no-show')
      .set('X-CSRF-Token', rCsrf)
      .send({ submissionKey: 'noshow-2088' })
      .expect(200);
    expect(claim.body.noShowClaim.contested).toBe(false);

    const maviya = request.agent(app);
    await signInAs(maviya, 'maviya.shaikh@fergusson.edu', 'DemoPass1!');
    const mCsrf = await getCsrfToken(maviya);

    const contested = await maviya
      .post('/api/t/fergusson-campus/bookings/bk-tb-2088/contest-no-show')
      .set('X-CSRF-Token', mCsrf)
      .send({
        statement: 'I joined the Jitsi room at 6:30 PM and waited for 20 minutes.',
        submissionKey: 'contest-2088',
      })
      .expect(200);
    expect(contested.body.booking.status).toBe('Disputed');
    expect(contested.body.dispute.reasonCategory).toBe('learner_no_show_contested');
    expect(contested.body.dispute.status).toBe('Open');

    // Opener cannot respond to own dispute
    await maviya
      .post('/api/t/fergusson-campus/bookings/bk-tb-2088/dispute/respond')
      .set('X-CSRF-Token', mCsrf)
      .send({ statement: 'Trying to self-reply should fail.', submissionKey: 'resp-self' })
      .expect(403);

    // Teacher responds cleanly
    const responded = await rahul
      .post('/api/t/fergusson-campus/bookings/bk-tb-2088/dispute/respond')
      .set('X-CSRF-Token', rCsrf)
      .send({
        statement: 'My connection dropped briefly and I rejoined 5 minutes later.',
        submissionKey: 'resp-teacher-2088',
      })
      .expect(200);
    expect(responded.body.dispute.status).toBe('Responded');
    expect(responded.body.dispute.responderStatement).toContain('connection dropped');
  });

  it('submits a single review on a completed booking and prevents duplicate reviews', async () => {
    const ananya = request.agent(app);
    await signInAs(ananya, 'ananya.iyer@fergusson.edu', 'DemoPass1!');
    const csrf = await getCsrfToken(ananya);

    // Ananya was teacher on bk-tb-2055 (Completed)
    const rev = await ananya
      .post('/api/t/fergusson-campus/bookings/bk-tb-2055/review')
      .set('X-CSRF-Token', csrf)
      .send({ rating: 5, comment: 'Maviya asked thoughtful Figma layout questions.' })
      .expect(201);
    expect(rev.body.rating).toBe(5);
    expect(rev.body.subjectId).toBe('usr-maviya');

    // Duplicate review rejected with 409 CONFLICT
    await ananya
      .post('/api/t/fergusson-campus/bookings/bk-tb-2055/review')
      .set('X-CSRF-Token', csrf)
      .send({ rating: 4, comment: 'Duplicate attempt.' })
      .expect(409);
  });

  it('merges duplicate safety reports within 24h without freezing escrow and creates support tickets', async () => {
    const maviya = request.agent(app);
    await signInAs(maviya, 'maviya.shaikh@fergusson.edu', 'DemoPass1!');
    const csrf = await getCsrfToken(maviya);

    const walletBefore = await WalletModel.findOne({
      tenantId: 'tenant-fergusson',
      userId: 'usr-maviya',
    }).lean();

    const firstRep = await maviya
      .post('/api/t/fergusson-campus/reports')
      .set('X-CSRF-Token', csrf)
      .send({
        targetType: 'booking',
        targetId: 'bk-tb-2084',
        targetLabel: 'Booking #TB-2084',
        category: 'conduct',
        description: 'Member sent off-topic promotional link before our session.',
      })
      .expect(201);

    const secondRep = await maviya
      .post('/api/t/fergusson-campus/reports')
      .set('X-CSRF-Token', csrf)
      .send({
        targetType: 'booking',
        targetId: 'bk-tb-2084',
        targetLabel: 'Booking #TB-2084',
        category: 'conduct',
        description: 'Follow-up screenshot timestamp added for review.',
      })
      .expect(201);

    expect(secondRep.body.id).toBe(firstRep.body.id);
    expect(secondRep.body.description).toContain('[Follow-up]:');

    const walletAfter = await WalletModel.findOne({
      tenantId: 'tenant-fergusson',
      userId: 'usr-maviya',
    }).lean();
    expect(walletAfter!.heldHundredths).toBe(walletBefore!.heldHundredths);

    const myReports = await maviya.get('/api/t/fergusson-campus/reports').expect(200);
    expect(myReports.body.length).toBe(1);

    const ticket = await maviya
      .post('/api/t/fergusson-campus/support')
      .set('X-CSRF-Token', csrf)
      .send({
        email: 'maviya.shaikh@fergusson.edu',
        subject: 'Timezone display question',
        message: 'Can I confirm how IST slots display when travelling abroad?',
      })
      .expect(201);
    expect(ticket.body.referenceNumber).toMatch(/^SUP-/);
  });
});

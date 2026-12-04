import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { runScheduledBookingSweep } from '../src/jobs/bookingSweep.ts';
import { BookingModel } from '../src/modules/bookings/booking.models.ts';
import { MemberProfileModel } from '../src/modules/members/member.models.ts';
import { LedgerTransactionModel, WalletModel } from '../src/modules/wallet/wallet.models.ts';
import { seedDatabase } from '../src/seed/devSeed.ts';
import { getCsrfToken, initTestApp, signInAs, teardownTestApp } from './setup.ts';

function nextFutureSlotIso(dayOfWeek: string, hour: number, minute: number): string {
  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const targetDay = days.indexOf(dayOfWeek);
  // Build next occurrence in Asia/Kolkata (+05:30)
  const now = new Date();
  for (let offsetDays = 1; offsetDays <= 8; offsetDays++) {
    const candidateUtc = new Date(now.getTime() + offsetDays * 24 * 3600 * 1000);
    const fmt = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      weekday: 'short',
    });
    const parts = fmt.formatToParts(candidateUtc);
    const wk = parts.find((p) => p.type === 'weekday')?.value;
    if (wk === days[targetDay]) {
      const y = parts.find((p) => p.type === 'year')!.value;
      const m = parts.find((p) => p.type === 'month')!.value;
      const d = parts.find((p) => p.type === 'day')!.value;
      const hh = String(hour).padStart(2, '0');
      const mm = String(minute).padStart(2, '0');
      return new Date(`${y}-${m}-${d}T${hh}:${mm}:00+05:30`).toISOString();
    }
  }
  throw new Error(`Could not compute slot for ${dayOfWeek}`);
}

describe('Phase 3 Bookings, Escrow Wallet, Notifications & Sweeps', () => {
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

  it('creates a booking with atomic escrow hold, idempotent retry, and teacher acceptance', async () => {
    const rahulProf = await MemberProfileModel.findOne({
      tenantId: 'tenant-fergusson',
      userId: 'usr-rahul',
    }).lean();
    const slot = rahulProf!.weeklyAvailability[0]!;
    const [sh, sm] = slot.startTime.split(':').map(Number);
    const startTimeUtc = nextFutureSlotIso(slot.dayOfWeek, sh, sm);

    const maviya = request.agent(app);
    await signInAs(maviya, 'maviya.shaikh@fergusson.edu', 'DemoPass1!');
    const mCsrf = await getCsrfToken(maviya);

    const beforeWallet = await maviya.get('/api/t/fergusson-campus/wallet').expect(200);
    const availBefore = beforeWallet.body.wallet.availableHundredths as number;
    const heldBefore = beforeWallet.body.wallet.heldHundredths as number;

    const payload = {
      teacherId: 'usr-rahul',
      skillId: rahulProf!.offeredSkills[0]!.skillId,
      startTimeUtc,
      durationMinutes: 60,
      message: 'Looking forward to practicing!',
      submissionKey: 'sub-phase3-create-001',
    };

    const created = await maviya
      .post('/api/t/fergusson-campus/bookings')
      .set('X-CSRF-Token', mCsrf)
      .send(payload)
      .expect(201);
    expect(created.body.booking.status).toBe('Requested');
    expect(created.body.wallet.availableHundredths).toBe(availBefore - 100);
    expect(created.body.wallet.heldHundredths).toBe(heldBefore + 100);

    // Idempotent retry does not double-hold credits
    const retry = await maviya
      .post('/api/t/fergusson-campus/bookings')
      .set('X-CSRF-Token', mCsrf)
      .send(payload)
      .expect(201);
    expect(retry.body.booking.id).toBe(created.body.booking.id);
    expect(retry.body.wallet.availableHundredths).toBe(availBefore - 100);

    // Non-participant blocked from viewing details
    const kabir = request.agent(app);
    await signInAs(kabir, 'kabir.verma@fergusson.edu', 'DemoPass1!');
    await kabir.get(`/api/t/fergusson-campus/bookings/${created.body.booking.id}`).expect(403);

    // Teacher rejects http link and accepts https link
    const rahul = request.agent(app);
    await signInAs(rahul, 'rahul.sharma@fergusson.edu', 'DemoPass1!');
    const rCsrf = await getCsrfToken(rahul);

    await rahul
      .post(`/api/t/fergusson-campus/bookings/${created.body.booking.id}/accept`)
      .set('X-CSRF-Token', rCsrf)
      .send({ meetingLink: 'http://insecure.example.com', submissionKey: 'acc-1' })
      .expect(422);

    const accepted = await rahul
      .post(`/api/t/fergusson-campus/bookings/${created.body.booking.id}/accept`)
      .set('X-CSRF-Token', rCsrf)
      .send({ meetingLink: 'https://meet.jit.si/tb-phase3-room', submissionKey: 'acc-1' })
      .expect(200);
    expect(accepted.body.status).toBe('Scheduled');
    expect(accepted.body.meetingLink).toBe('https://meet.jit.si/tb-phase3-room');

    // Messaging & notifications work
    const msgs = await rahul
      .post(`/api/t/fergusson-campus/bookings/${created.body.booking.id}/messages`)
      .set('X-CSRF-Token', rCsrf)
      .send({ body: 'See you in the session!' })
      .expect(200);
    expect(msgs.body.length).toBe(2);
  });

  it('splits late learner cancellation (<24h) 50/50 atomically on 30-min booking #bk-tb-2095', async () => {
    const maviya = request.agent(app);
    await signInAs(maviya, 'maviya.shaikh@fergusson.edu', 'DemoPass1!');
    const csrf = await getCsrfToken(maviya);

    const mWalletBefore = await WalletModel.findOne({
      tenantId: 'tenant-fergusson',
      userId: 'usr-maviya',
    }).lean();
    const aWalletBefore = await WalletModel.findOne({
      tenantId: 'tenant-fergusson',
      userId: 'usr-ananya',
    }).lean();

    const cancelled = await maviya
      .post('/api/t/fergusson-campus/bookings/bk-tb-2095/cancel')
      .set('X-CSRF-Token', csrf)
      .send({ submissionKey: 'cancel-late-2095' })
      .expect(200);
    expect(cancelled.body.status).toBe('Cancelled');
    expect(cancelled.body.outcomeCode).toBe('learner_cancel_split');

    const mWalletAfter = await WalletModel.findOne({
      tenantId: 'tenant-fergusson',
      userId: 'usr-maviya',
    }).lean();
    const aWalletAfter = await WalletModel.findOne({
      tenantId: 'tenant-fergusson',
      userId: 'usr-ananya',
    }).lean();

    expect(mWalletAfter!.availableHundredths).toBe(mWalletBefore!.availableHundredths + 25);
    expect(mWalletAfter!.heldHundredths).toBe(mWalletBefore!.heldHundredths - 50);
    expect(aWalletAfter!.availableHundredths).toBe(aWalletBefore!.availableHundredths + 25);
  });

  it('settles hold once upon mutual receipt and delivery confirmation (#bk-tb-2088)', async () => {
    const maviya = request.agent(app);
    await signInAs(maviya, 'maviya.shaikh@fergusson.edu', 'DemoPass1!');
    const mCsrf = await getCsrfToken(maviya);

    const rahul = request.agent(app);
    await signInAs(rahul, 'rahul.sharma@fergusson.edu', 'DemoPass1!');
    const rCsrf = await getCsrfToken(rahul);

    const rWalletBefore = await WalletModel.findOne({
      tenantId: 'tenant-fergusson',
      userId: 'usr-rahul',
    }).lean();

    const receipt = await maviya
      .post('/api/t/fergusson-campus/bookings/bk-tb-2088/confirm-receipt')
      .set('X-CSRF-Token', mCsrf)
      .send({ submissionKey: 'rcpt-2088' })
      .expect(200);
    expect(receipt.body.learnerConfirmedAtUtc).toBeDefined();
    expect(receipt.body.status).toBe('Scheduled');

    const delivery = await rahul
      .post('/api/t/fergusson-campus/bookings/bk-tb-2088/confirm-delivery')
      .set('X-CSRF-Token', rCsrf)
      .send({ submissionKey: 'deliv-2088' })
      .expect(200);
    expect(delivery.body.status).toBe('Completed');
    expect(delivery.body.outcomeCode).toBe('mutual_confirmation');

    // Duplicate confirmation with new submissionKey still settles only once
    await rahul
      .post('/api/t/fergusson-campus/bookings/bk-tb-2088/confirm-delivery')
      .set('X-CSRF-Token', rCsrf)
      .send({ submissionKey: 'deliv-2088-second' })
      .expect(200);

    const rWalletAfter = await WalletModel.findOne({
      tenantId: 'tenant-fergusson',
      userId: 'usr-rahul',
    }).lean();
    expect(rWalletAfter!.availableHundredths).toBe(rWalletBefore!.availableHundredths + 100);

    const earnCount = await LedgerTransactionModel.countDocuments({
      tenantId: 'tenant-fergusson',
      userId: 'usr-rahul',
      bookingId: 'bk-tb-2088',
      type: 'earn',
    });
    expect(earnCount).toBe(1);
  });

  it('marks notifications read and runs scheduled booking expiry & auto-release sweep', async () => {
    const maviya = request.agent(app);
    await signInAs(maviya, 'maviya.shaikh@fergusson.edu', 'DemoPass1!');
    const csrf = await getCsrfToken(maviya);

    const listBefore = await maviya.get('/api/t/fergusson-campus/notifications').expect(200);
    const firstUnread = listBefore.body.find((n: { read: boolean }) => !n.read);
    expect(firstUnread).toBeDefined();

    await maviya
      .post(`/api/t/fergusson-campus/notifications/${firstUnread.id}/read`)
      .set('X-CSRF-Token', csrf)
      .expect(204);

    await maviya
      .post('/api/t/fergusson-campus/notifications/read-all')
      .set('X-CSRF-Token', csrf)
      .expect(204);

    const listAfter = await maviya.get('/api/t/fergusson-campus/notifications').expect(200);
    expect(listAfter.body.every((n: { read: boolean }) => n.read)).toBe(true);

    // Advance sweep clock +50 hours to expire pending Requested & auto-release Delivered bookings
    const sweep = await runScheduledBookingSweep(Date.now() + 50 * 3600 * 1000);
    expect(sweep.expiredCount + sweep.autoReleasedCount).toBeGreaterThanOrEqual(1);

    const deliveredCheck = await BookingModel.findOne({ id: 'bk-tb-2084' }).lean();
    if (deliveredCheck?.status === 'Expired') {
      expect(deliveredCheck.outcomeCode).toBe('expired');
    }
  });
});

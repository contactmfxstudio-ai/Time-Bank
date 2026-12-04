import crypto from 'node:crypto';
import mongoose from 'mongoose';
import type { AppLogger } from '../config/logger.ts';
import { BookingModel } from '../modules/bookings/booking.models.ts';
import { MemberProfileModel } from '../modules/members/member.models.ts';
import {
  applyWalletDeltaInSession,
  pushNotificationInSession,
  settleHoldToTeacherInSession,
} from '../modules/wallet/wallet.service.ts';
import { formatCredits } from '../utils/format.ts';

let lastWorkerRunUtc = new Date().toISOString();

export function getLastWorkerRunUtc(): string {
  return lastWorkerRunUtc;
}

export async function runScheduledBookingSweep(
  nowMs: number = Date.now()
): Promise<{ expiredCount: number; autoReleasedCount: number }> {
  const nowIso = new Date(nowMs).toISOString();
  lastWorkerRunUtc = nowIso;

  let expiredCount = 0;
  let autoReleasedCount = 0;

  // 1. Expire unanswered Requested bookings past expiresAtUtc or startTimeUtc
  const requestedCandidates = await BookingModel.find({ status: 'Requested' }).select('id expiresAtUtc startTimeUtc').lean();
  for (const cand of requestedCandidates) {
    const expMs = cand.expiresAtUtc ? new Date(cand.expiresAtUtc).getTime() : Infinity;
    const startMs = new Date(cand.startTimeUtc).getTime();
    if (nowMs < Math.min(expMs, startMs)) continue;

    const dbSession = await mongoose.startSession();
    try {
      await dbSession.withTransaction(async () => {
        const bk = await BookingModel.findOne({ id: cand.id, status: 'Requested' }).session(dbSession);
        if (!bk) return;
        bk.status = 'Expired';
        bk.outcomeCode = 'expired';
        bk.timeline.push({
          id: `tl-${crypto.randomUUID()}`,
          timestampUtc: nowIso,
          actorName: 'System Worker',
          title: 'Request expired (48h / start time reached)',
          detail: `${formatCredits(bk.creditCostHundredths)} released from escrow to learner.`,
        });
        await bk.save({ session: dbSession });

        await applyWalletDeltaInSession({
          session: dbSession,
          tenantId: bk.tenantId,
          userId: bk.learnerId,
          type: 'release',
          displayAmountHundredths: bk.creditCostHundredths,
          availableDeltaHundredths: bk.creditCostHundredths,
          heldDeltaHundredths: -bk.creditCostHundredths,
          booking: bk,
          description: `Hold released (request expired) · ${bk.skillName} (#${bk.referenceCode})`,
        });

        await pushNotificationInSession({
          session: dbSession,
          tenantId: bk.tenantId,
          userId: bk.learnerId,
          eventType: 'request_expired',
          title: `Booking #${bk.referenceCode} expired`,
          body: `${formatCredits(bk.creditCostHundredths)} returned to your available balance.`,
          bookingId: bk.id,
        });

        expiredCount += 1;
      });
    } finally {
      await dbSession.endSession();
    }
  }

  // 2. Auto-release Delivered bookings past 48h without dispute
  const deliveredCandidates = await BookingModel.find({
    status: 'Delivered',
    autoReleaseAtUtc: { $exists: true, $lte: nowIso },
  })
    .select('id')
    .lean();

  for (const cand of deliveredCandidates) {
    const dbSession = await mongoose.startSession();
    try {
      await dbSession.withTransaction(async () => {
        const bk = await BookingModel.findOne({ id: cand.id, status: 'Delivered' }).session(dbSession);
        if (!bk || !bk.autoReleaseAtUtc || new Date(bk.autoReleaseAtUtc).getTime() > nowMs) return;

        bk.status = 'Completed';
        bk.outcomeCode = 'auto_release';
        bk.timeline.push({
          id: `tl-${crypto.randomUUID()}`,
          timestampUtc: nowIso,
          actorName: 'System Worker',
          title: 'Auto-released after 48h without dispute',
          detail: `${formatCredits(bk.creditCostHundredths)} settled to ${bk.teacherName}.`,
        });
        await bk.save({ session: dbSession });
        await settleHoldToTeacherInSession(dbSession, bk.toObject(), 'Auto-released settlement');
        autoReleasedCount += 1;
      });
    } finally {
      await dbSession.endSession();
    }
  }

  // 3. Uncontested learner no-show claims past contestDeadlineUtc
  const noShowCandidates = await BookingModel.find({
    status: 'Scheduled',
    'noShowClaim.contested': false,
    'noShowClaim.contestDeadlineUtc': { $lte: nowIso },
  })
    .select('id')
    .lean();

  for (const cand of noShowCandidates) {
    const dbSession = await mongoose.startSession();
    try {
      await dbSession.withTransaction(async () => {
        const bk = await BookingModel.findOne({ id: cand.id, status: 'Scheduled' }).session(dbSession);
        if (
          !bk ||
          !bk.noShowClaim ||
          bk.noShowClaim.contested ||
          new Date(bk.noShowClaim.contestDeadlineUtc).getTime() > nowMs
        ) {
          return;
        }

        bk.status = 'Completed';
        bk.outcomeCode = 'no_show_uncontested';
        bk.timeline.push({
          id: `tl-${crypto.randomUUID()}`,
          timestampUtc: nowIso,
          actorName: 'System Worker',
          title: 'Uncontested no-show settled',
          detail: `${formatCredits(bk.creditCostHundredths)} released to teacher; strike recorded for learner.`,
        });
        await bk.save({ session: dbSession });
        await settleHoldToTeacherInSession(dbSession, bk.toObject(), 'Uncontested no-show settlement');

        const prof = await MemberProfileModel.findOne({
          tenantId: bk.tenantId,
          userId: bk.learnerId,
        }).session(dbSession);
        if (prof) {
          prof.strikesLast90Days += 1;
          if (prof.strikesLast90Days >= 2) {
            prof.reliabilityLabel = 'Needs attention';
          }
          await prof.save({ session: dbSession });
        }

        autoReleasedCount += 1;
      });
    } finally {
      await dbSession.endSession();
    }
  }

  return { expiredCount, autoReleasedCount };
}

export function startBookingSweepScheduler(logger: AppLogger, intervalMs = 60_000): NodeJS.Timeout {
  const timer = setInterval(() => {
    runScheduledBookingSweep().catch((err) => {
      logger.error({ err }, 'Scheduled booking sweep failed');
    });
  }, intervalMs);
  timer.unref();
  return timer;
}

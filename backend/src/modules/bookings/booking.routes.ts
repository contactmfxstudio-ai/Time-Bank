import { Router } from 'express';
import { z } from 'zod';
import {
  acceptBooking,
  cancelBooking,
  confirmDelivery,
  confirmReceipt,
  createBooking,
  declineBooking,
  getBookingDetail,
  listBookings,
  sendBookingMessage,
  updateMeetingLink,
  withdrawBooking,
} from './booking.service.ts';
import {
  contestNoShow,
  openBookingDispute,
  reportNoShow,
  respondToDispute,
  submitBookingReview,
} from '../moderation/moderation.service.ts';

export function createBookingsRouter(): Router {
  const router = Router();

  router.get('/', async (req, res, next) => {
    try {
      const bookings = await listBookings(
        req.tenantContext!.tenant.id,
        req.auth!.userId,
        req.query
      );
      res.status(200).json(bookings);
    } catch (err) {
      next(err);
    }
  });

  router.post('/', async (req, res, next) => {
    try {
      const result = await createBooking(
        req.tenantContext!.tenant,
        req.auth!.user,
        req.body
      );
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id', async (req, res, next) => {
    try {
      const id = z.string().trim().min(1).max(80).parse(req.params.id);
      const detail = await getBookingDetail(
        req.tenantContext!.tenant,
        req.auth!.userId,
        req.tenantContext!.membership.role,
        id
      );
      res.status(200).json(detail);
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/accept', async (req, res, next) => {
    try {
      const id = z.string().trim().min(1).max(80).parse(req.params.id);
      const booking = await acceptBooking(
        req.tenantContext!.tenant,
        req.auth!.user,
        id,
        req.body
      );
      res.status(200).json(booking);
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/decline', async (req, res, next) => {
    try {
      const id = z.string().trim().min(1).max(80).parse(req.params.id);
      const booking = await declineBooking(
        req.tenantContext!.tenant,
        req.auth!.user,
        id,
        req.body
      );
      res.status(200).json(booking);
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/withdraw', async (req, res, next) => {
    try {
      const id = z.string().trim().min(1).max(80).parse(req.params.id);
      const booking = await withdrawBooking(
        req.tenantContext!.tenant,
        req.auth!.user,
        id,
        req.body
      );
      res.status(200).json(booking);
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/cancel', async (req, res, next) => {
    try {
      const id = z.string().trim().min(1).max(80).parse(req.params.id);
      const booking = await cancelBooking(
        req.tenantContext!.tenant,
        req.auth!.user,
        id,
        req.body
      );
      res.status(200).json(booking);
    } catch (err) {
      next(err);
    }
  });

  router.patch('/:id/meeting-link', async (req, res, next) => {
    try {
      const id = z.string().trim().min(1).max(80).parse(req.params.id);
      const booking = await updateMeetingLink(
        req.tenantContext!.tenant,
        req.auth!.user,
        id,
        req.body
      );
      res.status(200).json(booking);
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/confirm-delivery', async (req, res, next) => {
    try {
      const id = z.string().trim().min(1).max(80).parse(req.params.id);
      const booking = await confirmDelivery(
        req.tenantContext!.tenant,
        req.auth!.user,
        id,
        req.body
      );
      res.status(200).json(booking);
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/confirm-receipt', async (req, res, next) => {
    try {
      const id = z.string().trim().min(1).max(80).parse(req.params.id);
      const booking = await confirmReceipt(
        req.tenantContext!.tenant,
        req.auth!.user,
        id,
        req.body
      );
      res.status(200).json(booking);
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/messages', async (req, res, next) => {
    try {
      const id = z.string().trim().min(1).max(80).parse(req.params.id);
      const messages = await sendBookingMessage(
        req.tenantContext!.tenant,
        req.auth!.user,
        id,
        req.body
      );
      res.status(200).json(messages);
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/report-no-show', async (req, res, next) => {
    try {
      const id = z.string().trim().min(1).max(80).parse(req.params.id);
      const booking = await reportNoShow(
        req.tenantContext!.tenant,
        req.auth!.user,
        id,
        req.body
      );
      res.status(200).json(booking);
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/contest-no-show', async (req, res, next) => {
    try {
      const id = z.string().trim().min(1).max(80).parse(req.params.id);
      const detail = await contestNoShow(
        req.tenantContext!.tenant,
        req.auth!.user,
        req.tenantContext!.membership.role,
        id,
        req.body
      );
      res.status(200).json(detail);
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/dispute', async (req, res, next) => {
    try {
      const id = z.string().trim().min(1).max(80).parse(req.params.id);
      const detail = await openBookingDispute(
        req.tenantContext!.tenant,
        req.auth!.user,
        req.tenantContext!.membership.role,
        id,
        req.body
      );
      res.status(200).json(detail);
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/dispute/respond', async (req, res, next) => {
    try {
      const id = z.string().trim().min(1).max(80).parse(req.params.id);
      const detail = await respondToDispute(
        req.tenantContext!.tenant,
        req.auth!.user,
        req.tenantContext!.membership.role,
        id,
        req.body
      );
      res.status(200).json(detail);
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/review', async (req, res, next) => {
    try {
      const id = z.string().trim().min(1).max(80).parse(req.params.id);
      const review = await submitBookingReview(
        req.tenantContext!.tenant,
        req.auth!.user,
        id,
        req.body
      );
      res.status(201).json(review);
    } catch (err) {
      next(err);
    }
  });

  return router;
}

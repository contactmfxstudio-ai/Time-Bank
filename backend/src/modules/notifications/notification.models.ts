import mongoose, { Schema } from 'mongoose';
import type { NotificationItem } from '../../../../src/types/domain.ts';

const notificationSchema = new Schema<NotificationItem>(
  {
    id: { type: String, required: true, unique: true },
    tenantId: { type: String, required: true, index: true },
    userId: { type: String, required: true, index: true },
    eventType: {
      type: String,
      enum: [
        'request_received',
        'request_accepted',
        'request_declined',
        'request_expired',
        'booking_cancelled',
        'session_completed',
        'credits_settled',
        'credits_refunded',
        'dispute_update',
        'new_message',
      ],
      required: true,
    },
    title: { type: String, required: true },
    body: { type: String, required: true },
    bookingId: { type: String },
    read: { type: Boolean, required: true, default: false },
    createdAtUtc: { type: String, required: true },
  },
  { collection: 'notifications' }
);

notificationSchema.index({ tenantId: 1, userId: 1, createdAtUtc: -1 });

export const NotificationModel = mongoose.model<NotificationItem>('Notification', notificationSchema);

export function toNotificationDto(doc: NotificationItem): NotificationItem {
  return {
    id: doc.id,
    tenantId: doc.tenantId,
    userId: doc.userId,
    eventType: doc.eventType,
    title: doc.title,
    body: doc.body,
    ...(doc.bookingId ? { bookingId: doc.bookingId } : {}),
    read: doc.read,
    createdAtUtc: doc.createdAtUtc,
  };
}

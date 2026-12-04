import mongoose, { Schema } from 'mongoose';
import type { BookingMessage } from '../../../../src/types/domain.ts';

const bookingMessageSchema = new Schema<BookingMessage>(
  {
    id: { type: String, required: true, unique: true },
    tenantId: { type: String, required: true, index: true },
    bookingId: { type: String, required: true, index: true },
    senderId: { type: String, required: true },
    senderName: { type: String, required: true },
    body: { type: String, required: true },
    createdAtUtc: { type: String, required: true },
  },
  { collection: 'booking_messages' }
);

bookingMessageSchema.index({ tenantId: 1, bookingId: 1, createdAtUtc: 1 });

export const BookingMessageModel = mongoose.model<BookingMessage>(
  'BookingMessage',
  bookingMessageSchema
);

export function toBookingMessageDto(doc: BookingMessage): BookingMessage {
  return {
    id: doc.id,
    tenantId: doc.tenantId,
    bookingId: doc.bookingId,
    senderId: doc.senderId,
    senderName: doc.senderName,
    body: doc.body,
    createdAtUtc: doc.createdAtUtc,
  };
}

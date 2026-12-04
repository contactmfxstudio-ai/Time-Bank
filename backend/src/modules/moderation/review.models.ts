import mongoose, { Schema } from 'mongoose';
import type { Review } from '../../../../src/types/domain.ts';

const reviewSchema = new Schema<Review>(
  {
    id: { type: String, required: true, unique: true },
    tenantId: { type: String, required: true, index: true },
    bookingId: { type: String, required: true, index: true },
    authorId: { type: String, required: true },
    authorName: { type: String, required: true },
    subjectId: { type: String, required: true, index: true },
    rating: { type: Number, required: true, min: 1, max: 5 },
    comment: { type: String, default: '' },
    removedByModeration: { type: Boolean, required: true, default: false },
    createdAtUtc: { type: String, required: true },
  },
  { collection: 'reviews' }
);

reviewSchema.index({ tenantId: 1, bookingId: 1, authorId: 1 }, { unique: true });

export const ReviewModel = mongoose.model<Review>('Review', reviewSchema);

export function toReviewDto(doc: Review): Review {
  return {
    id: doc.id,
    tenantId: doc.tenantId,
    bookingId: doc.bookingId,
    authorId: doc.authorId,
    authorName: doc.authorName,
    subjectId: doc.subjectId,
    rating: doc.rating,
    comment: doc.comment,
    removedByModeration: doc.removedByModeration,
    createdAtUtc: doc.createdAtUtc,
  };
}

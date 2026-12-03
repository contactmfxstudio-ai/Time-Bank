import React from 'react';
import { BookingTimelineEvent } from '../../types/domain';
import { formatDateTimeWithZone } from '../../utils/format';

interface BookingTimelineProps {
  events: BookingTimelineEvent[];
  timezone?: string;
}

export const BookingTimeline: React.FC<BookingTimelineProps> = ({
  events,
  timezone = 'Asia/Kolkata',
}) => {
  return (
    <ol className="relative border-l border-[#E2DFD7] ml-2 space-y-4 pl-5">
      {events.map((ev) => (
        <li key={ev.id} className="relative">
          <span
            aria-hidden="true"
            className="absolute -left-[25px] top-1.5 w-2.5 h-2.5 rounded-full bg-[#0D6E6E] border-2 border-white"
          />
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="text-sm font-semibold text-[#0F2137]">{ev.title}</p>
            <span className="font-mono text-xs text-[#64748B] tabular-nums">
              {formatDateTimeWithZone(ev.timestampUtc, timezone)}
            </span>
          </div>
          <p className="text-xs text-[#42546B] mt-0.5">
            Actor: {ev.actorName}
            {ev.detail ? ` — ${ev.detail}` : ''}
          </p>
        </li>
      ))}
    </ol>
  );
};

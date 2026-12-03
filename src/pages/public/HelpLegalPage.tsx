import React from 'react';
import { PublicHeader } from '../../components/layout/PublicHeader';

export const HelpLegalPage: React.FC = () => {
  return (
    <div className="min-h-screen flex flex-col bg-[#F9F8F5] text-[#0F2137]">
      <PublicHeader />
      <main className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 py-10 space-y-8">
        <div>
          <h1 className="font-display text-3xl font-bold text-[#0F2137]">
            Community Rules, Terms &amp; Privacy
          </h1>
          <p className="text-sm text-[#42546B] mt-1">
            Policy version 1.1 · Applies across TimeBank non-commercial skill-exchange communities.
          </p>
        </div>

        <section className="bg-white border border-[#E2DFD7] rounded-lg p-6 space-y-4 text-sm text-[#42546B] leading-relaxed">
          <h2 className="font-display text-lg font-semibold text-[#0F2137]">
            1. Time Credit Economy &amp; Tenant Scope
          </h2>
          <ul className="list-disc pl-5 space-y-1.5">
            <li>One hour (60 minutes) of live 1:1 skill exchange equals exactly 1.00 Time Credit.</li>
            <li>Allowed session durations are 30 (0.50 cr), 60 (1.00 cr), 90 (1.50 cr), and 120 (2.00 cr) minutes.</li>
            <li>Credits are strictly local to the community where they were earned or issued and have zero cash value.</li>
          </ul>

          <h2 className="font-display text-lg font-semibold text-[#0F2137] pt-2">
            2. Cancellation, No-Show &amp; Settlement Policy
          </h2>
          <ul className="list-disc pl-5 space-y-1.5">
            <li>Unanswered booking requests expire automatically after 48 hours or at the session start time, whichever comes first, releasing 100% of held credits.</li>
            <li>Learners cancelling at least 24 hours before start receive a 100% refund. Later learner cancellations split the escrow hold 50/50 between learner and teacher.</li>
            <li>Teacher cancellations before start return 100% of held credits to the learner and log a reliability strike.</li>
            <li>After the scheduled end time, teacher delivery and learner receipt confirmations settle the hold once.</li>
          </ul>

          <h2 className="font-display text-lg font-semibold text-[#0F2137] pt-2">
            3. Privacy &amp; Eligibility (18+)
          </h2>
          <p>
            Members must be 18 or older. Public profiles never display email addresses or private contact details. External HTTPS meeting links are visible only to session participants and authorized moderators during active review.
          </p>
        </section>
      </main>
    </div>
  );
};

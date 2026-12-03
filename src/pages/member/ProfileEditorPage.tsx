import React, { useEffect, useState } from 'react';
import { Calendar, Plus, Trash2, Upload } from 'lucide-react';
import { AppShell } from '../../components/layout/AppShell';
import { Avatar } from '../../components/ui/Avatar';
import { ErrorBanner, LoadingSkeleton } from '../../components/ui/StateViews';
import { useApp } from '../../context/AppContext';
import { MemberProfile, SkillItem, SkillLevel, WeeklyAvailabilitySlot } from '../../types/domain';

const DAYS: WeeklyAvailabilitySlot['dayOfWeek'][] = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const LEVELS: SkillLevel[] = ['Beginner', 'Intermediate', 'Advanced'];

export const ProfileEditorPage: React.FC<{ tenantSlug: string }> = ({ tenantSlug }) => {
  const { api, tenantEpoch, refreshSession, setGlobalNotice } = useApp();

  const [profile, setProfile] = useState<MemberProfile | null>(null);
  const [catalogue, setCatalogue] = useState<SkillItem[]>([]);
  const [blocked, setBlocked] = useState<Array<{ userId: string; name: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);

  // Basic info form
  const [name, setName] = useState('');
  const [city, setCity] = useState('');
  const [timezone, setTimezone] = useState('Asia/Kolkata');
  const [bio, setBio] = useState('');
  const [languagesText, setLanguagesText] = useState('');
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [savingBasic, setSavingBasic] = useState(false);

  // Add offered skill form
  const [offerSkillId, setOfferSkillId] = useState('');
  const [offerLevel, setOfferLevel] = useState<SkillLevel>('Intermediate');
  const [offerDesc, setOfferDesc] = useState('');
  const [offerExp, setOfferExp] = useState('');

  // Add wanted skill form
  const [wantSkillId, setWantSkillId] = useState('');

  // Add availability form
  const [slotDay, setSlotDay] = useState<WeeklyAvailabilitySlot['dayOfWeek']>('Sat');
  const [slotStart, setSlotStart] = useState('10:00');
  const [slotEnd, setSlotEnd] = useState('12:00');

  const [mutationError, setMutationError] = useState<unknown>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const [prof, explore, blk] = await Promise.all([
        api.getMyProfile(tenantSlug),
        api.exploreTeachers(tenantSlug, { page: 1, pageSize: 50 }),
        api.getBlockedMembers(tenantSlug),
      ]);
      setProfile(prof);
      setName(prof.name);
      setCity(prof.city);
      setTimezone(prof.timezone);
      setBio(prof.bio);
      setLanguagesText(prof.languages.join(', '));
      setCatalogue(explore.skills);
      setBlocked(blk);
      if (explore.skills.length > 0) {
        setOfferSkillId((prev) => prev || explore.skills[0].id);
        setWantSkillId((prev) => prev || explore.skills[0].id);
      }
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setProfile(null);
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tenantSlug, tenantEpoch]);

  const handlePhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setPhotoError(null);
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/jpeg', 'image/png'].includes(file.type)) {
      setPhotoError('Only JPG or PNG images are allowed.');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setPhotoError('Photo exceeds 2 MB maximum size. Existing photo kept.');
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      if (typeof reader.result === 'string') {
        try {
          const updated = await api.updateMyProfile(tenantSlug, { avatarUrl: reader.result });
          setProfile(updated);
          await refreshSession();
          setGlobalNotice({ type: 'success', text: 'Profile photo updated.' });
        } catch (err) {
          setMutationError(err);
        }
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSaveBasic = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingBasic(true);
    setMutationError(null);
    try {
      const langs = languagesText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const updated = await api.updateMyProfile(tenantSlug, {
        name,
        city,
        timezone,
        bio,
        languages: langs.length > 0 ? langs : ['English'],
      });
      setProfile(updated);
      await refreshSession();
      setGlobalNotice({ type: 'success', text: 'Profile details updated.' });
    } catch (err) {
      setMutationError(err);
    } finally {
      setSavingBasic(false);
    }
  };

  const completenessScore = profile
    ? [
        Boolean(profile.avatarUrl),
        profile.bio.trim().length > 0,
        profile.offeredSkills.length > 0,
        profile.wantedSkills.length > 0,
        profile.weeklyAvailability.length > 0,
      ].filter(Boolean).length
    : 0;

  return (
    <AppShell tenantSlug={tenantSlug} activeNav="profile" pageTitle="Profile & Skills">
      {loading && <LoadingSkeleton rows={4} label="Loading profile editor…" />}
      {!loading && error != null && <ErrorBanner error={error} onRetry={() => void load()} />}

      {!loading && profile && (
        <div className="space-y-6 max-w-4xl">
          {mutationError != null && <ErrorBanner error={mutationError} />}

          {/* Completeness Banner */}
          <section className="bg-white border border-[#E2DFD7] rounded-lg p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <p className="text-sm font-semibold text-[#0F2137]">
                Profile completeness:{' '}
                <span className="font-mono text-[#0D6E6E]">{completenessScore}/5</span>
              </p>
              <p className="text-xs text-[#42546B]">
                Listing at least 1 offered skill and 1 weekly availability slot makes you discoverable in teacher search.
              </p>
            </div>
            <div className="w-full sm:w-44 h-2 rounded-full bg-[#F2F0EB] overflow-hidden">
              <div
                className="h-full bg-[#0D6E6E] transition-all"
                style={{ width: `${(completenessScore / 5) * 100}%` }}
              />
            </div>
          </section>

          {/* Identity & Bio */}
          <section className="bg-white border border-[#E2DFD7] rounded-lg p-5 space-y-5">
            <h2 className="font-display text-base font-semibold text-[#0F2137]">
              Community profile details
            </h2>

            <div className="flex flex-wrap items-center gap-4">
              <Avatar name={profile.name} src={profile.avatarUrl} size="xl" />
              <div className="space-y-1.5">
                <label
                  htmlFor="profile-photo-input"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[#C5C0B4] bg-[#F9F8F5] text-xs font-medium text-[#0F2137] hover:bg-[#F2F0EB] cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Upload photo (JPG/PNG, max 2 MB)</span>
                </label>
                <input
                  id="profile-photo-input"
                  type="file"
                  accept="image/jpeg,image/png"
                  onChange={handlePhotoChange}
                  className="sr-only"
                />
                {photoError && <p className="text-xs text-[#991B1B]">{photoError}</p>}
              </div>
            </div>

            <form onSubmit={(e) => void handleSaveBasic(e)} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="prof-name" className="block text-xs font-medium text-[#0F2137] mb-1">
                  Display name (2–60 characters)
                </label>
                <input
                  id="prof-name"
                  type="text"
                  required
                  minLength={2}
                  maxLength={60}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full rounded-md border border-[#C5C0B4] px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label htmlFor="prof-city" className="block text-xs font-medium text-[#0F2137] mb-1">
                  City / Campus
                </label>
                <input
                  id="prof-city"
                  type="text"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="w-full rounded-md border border-[#C5C0B4] px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label htmlFor="prof-tz" className="block text-xs font-medium text-[#0F2137] mb-1">
                  Time zone
                </label>
                <select
                  id="prof-tz"
                  value={timezone}
                  onChange={(e) => setTimezone(e.target.value)}
                  className="w-full rounded-md border border-[#C5C0B4] bg-white px-3 py-2 text-sm"
                >
                  <option value="Asia/Kolkata">Asia/Kolkata (IST)</option>
                  <option value="UTC">UTC</option>
                </select>
              </div>

              <div>
                <label htmlFor="prof-langs" className="block text-xs font-medium text-[#0F2137] mb-1">
                  Languages (comma-separated)
                </label>
                <input
                  id="prof-langs"
                  type="text"
                  value={languagesText}
                  onChange={(e) => setLanguagesText(e.target.value)}
                  className="w-full rounded-md border border-[#C5C0B4] px-3 py-2 text-sm"
                />
              </div>

              <div className="sm:col-span-2">
                <label htmlFor="prof-bio" className="block text-xs font-medium text-[#0F2137] mb-1">
                  Bio (max 500 characters)
                </label>
                <textarea
                  id="prof-bio"
                  rows={3}
                  maxLength={500}
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  className="w-full rounded-md border border-[#C5C0B4] px-3 py-2 text-sm"
                />
                <p className="text-[11px] font-mono text-[#64748B] mt-1">{bio.length}/500</p>
              </div>

              <div className="sm:col-span-2 flex justify-end">
                <button
                  type="submit"
                  disabled={savingBasic}
                  className="px-4 py-2 rounded-md bg-[#0D6E6E] text-white text-xs font-semibold hover:bg-[#095656] disabled:opacity-50"
                >
                  {savingBasic ? 'Saving…' : 'Save profile'}
                </button>
              </div>
            </form>
          </section>

          {/* Offered Skills */}
          <section className="bg-white border border-[#E2DFD7] rounded-lg p-5 space-y-4">
            <h2 className="font-display text-base font-semibold text-[#0F2137]">
              Skills I offer to teach ({profile.offeredSkills.length}/10)
            </h2>

            {profile.offeredSkills.length > 0 && (
              <ul className="space-y-2.5">
                {profile.offeredSkills.map((sk) => (
                  <li
                    key={sk.id}
                    className="border border-[#E2DFD7] rounded-md p-3.5 bg-[#F9F8F5] flex items-start justify-between gap-3"
                  >
                    <div className="space-y-0.5 text-xs">
                      <p className="text-sm font-semibold text-[#0F2137]">
                        {sk.skillName} · <span className="text-[#0D6E6E]">{sk.level}</span>
                      </p>
                      <p className="text-[#42546B]">{sk.description}</p>
                      {sk.experienceNote && <p className="text-[#64748B]">{sk.experienceNote}</p>}
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        setMutationError(null);
                        try {
                          const updated = await api.removeOfferedSkill(tenantSlug, sk.id);
                          setProfile(updated);
                        } catch (err) {
                          setMutationError(err);
                        }
                      }}
                      aria-label={`Remove ${sk.skillName}`}
                      className="p-1.5 rounded text-[#991B1B] hover:bg-[#FEE2E2]"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </li>
                ))}
              </ul>
            )}

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setMutationError(null);
                try {
                  const updated = await api.addOfferedSkill(tenantSlug, {
                    skillId: offerSkillId,
                    level: offerLevel,
                    description: offerDesc,
                    experienceNote: offerExp,
                  });
                  setProfile(updated);
                  setOfferDesc('');
                  setOfferExp('');
                  setGlobalNotice({ type: 'success', text: 'Offered skill added.' });
                } catch (err) {
                  setMutationError(err);
                }
              }}
              className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 border-t border-[#E2DFD7]"
            >
              <div>
                <label htmlFor="offer-sk" className="block text-xs font-medium text-[#0F2137] mb-1">
                  Skill from community catalogue
                </label>
                <select
                  id="offer-sk"
                  value={offerSkillId}
                  onChange={(e) => setOfferSkillId(e.target.value)}
                  className="w-full rounded-md border border-[#C5C0B4] bg-white px-2.5 py-2 text-xs"
                >
                  {catalogue.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.categoryName})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="offer-lv" className="block text-xs font-medium text-[#0F2137] mb-1">
                  Teaching level
                </label>
                <select
                  id="offer-lv"
                  value={offerLevel}
                  onChange={(e) => setOfferLevel(e.target.value as SkillLevel)}
                  className="w-full rounded-md border border-[#C5C0B4] bg-white px-2.5 py-2 text-xs"
                >
                  {LEVELS.map((l) => (
                    <option key={l} value={l}>
                      {l}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="offer-desc" className="block text-xs font-medium text-[#0F2137] mb-1">
                  What learners will cover
                </label>
                <input
                  id="offer-desc"
                  type="text"
                  required
                  value={offerDesc}
                  onChange={(e) => setOfferDesc(e.target.value)}
                  placeholder="e.g., Loops, lists, functions, and debugging lab exercises"
                  className="w-full rounded-md border border-[#C5C0B4] px-3 py-2 text-xs"
                />
              </div>
              <div className="sm:col-span-2 flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={offerExp}
                  onChange={(e) => setOfferExp(e.target.value)}
                  placeholder="Optional experience note (e.g., 2 years peer tutoring)"
                  className="flex-1 rounded-md border border-[#C5C0B4] px-3 py-2 text-xs"
                />
                <button
                  type="submit"
                  className="inline-flex items-center justify-center gap-1 px-4 py-2 rounded-md bg-[#0D6E6E] text-white text-xs font-medium hover:bg-[#095656] whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Add offered skill</span>
                </button>
              </div>
            </form>
          </section>

          {/* Wanted Skills & Weekly Availability */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <section className="bg-white border border-[#E2DFD7] rounded-lg p-5 space-y-4">
              <h2 className="font-display text-base font-semibold text-[#0F2137]">
                Skills I want to learn ({profile.wantedSkills.length}/10)
              </h2>
              <ul className="space-y-2">
                {profile.wantedSkills.map((w) => (
                  <li
                    key={w.id}
                    className="flex items-center justify-between px-3 py-2 rounded bg-[#F9F8F5] border border-[#E2DFD7] text-xs"
                  >
                    <span className="font-medium text-[#0F2137]">
                      {w.skillName} <span className="text-[#64748B]">({w.categoryName})</span>
                    </span>
                    <button
                      type="button"
                      onClick={async () => {
                        const updated = await api.removeWantedSkill(tenantSlug, w.id);
                        setProfile(updated);
                      }}
                      aria-label={`Remove wanted skill ${w.skillName}`}
                      className="text-[#991B1B] hover:underline"
                    >
                      Remove
                    </button>
                  </li>
                ))}
              </ul>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setMutationError(null);
                  try {
                    const updated = await api.addWantedSkill(tenantSlug, wantSkillId);
                    setProfile(updated);
                  } catch (err) {
                    setMutationError(err);
                  }
                }}
                className="flex gap-2 pt-2 border-t border-[#E2DFD7]"
              >
                <select
                  aria-label="Select skill to learn"
                  value={wantSkillId}
                  onChange={(e) => setWantSkillId(e.target.value)}
                  className="flex-1 rounded-md border border-[#C5C0B4] bg-white px-2.5 py-1.5 text-xs"
                >
                  {catalogue.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
                <button
                  type="submit"
                  className="px-3 py-1.5 rounded-md bg-[#0F2137] text-white text-xs font-medium"
                >
                  Add
                </button>
              </form>
            </section>

            <section className="bg-white border border-[#E2DFD7] rounded-lg p-5 space-y-4">
              <div className="flex items-center gap-2">
                <Calendar className="w-4 h-4 text-[#0D6E6E]" aria-hidden="true" />
                <h2 className="font-display text-base font-semibold text-[#0F2137]">
                  Weekly availability ({profile.timezone})
                </h2>
              </div>

              <ul className="space-y-2">
                {profile.weeklyAvailability.map((slot) => (
                  <li
                    key={slot.id}
                    className="flex items-center justify-between px-3 py-2 rounded bg-[#F9F8F5] border border-[#E2DFD7] text-xs"
                  >
                    <span className="font-mono">
                      <strong className="text-[#0F2137]">{slot.dayOfWeek}</strong> · {slot.startTime} –{' '}
                      {slot.endTime}
                    </span>
                    <button
                      type="button"
                      onClick={async () => {
                        const updated = await api.removeAvailabilitySlot(tenantSlug, slot.id);
                        setProfile(updated);
                      }}
                      className="text-[#991B1B] hover:underline"
                    >
                      Remove
                    </button>
                  </li>
                ))}
              </ul>

              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setMutationError(null);
                  try {
                    const updated = await api.addAvailabilitySlot(tenantSlug, {
                      dayOfWeek: slotDay,
                      startTime: slotStart,
                      endTime: slotEnd,
                    });
                    setProfile(updated);
                  } catch (err) {
                    setMutationError(err);
                  }
                }}
                className="grid grid-cols-3 gap-2 pt-2 border-t border-[#E2DFD7]"
              >
                <select
                  aria-label="Day of week"
                  value={slotDay}
                  onChange={(e) => setSlotDay(e.target.value as WeeklyAvailabilitySlot['dayOfWeek'])}
                  className="rounded-md border border-[#C5C0B4] bg-white px-2 py-1.5 text-xs"
                >
                  {DAYS.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
                <input
                  aria-label="Start time"
                  type="time"
                  value={slotStart}
                  onChange={(e) => setSlotStart(e.target.value)}
                  className="rounded-md border border-[#C5C0B4] px-2 py-1.5 text-xs font-mono"
                />
                <input
                  aria-label="End time"
                  type="time"
                  value={slotEnd}
                  onChange={(e) => setSlotEnd(e.target.value)}
                  className="rounded-md border border-[#C5C0B4] px-2 py-1.5 text-xs font-mono"
                />
                <button
                  type="submit"
                  className="col-span-3 py-1.5 rounded-md bg-[#0D6E6E] text-white text-xs font-medium hover:bg-[#095656]"
                >
                  Add weekly slot (min 30 min, non-overlapping)
                </button>
              </form>
            </section>
          </div>

          {/* Blocked Members */}
          <section className="bg-white border border-[#E2DFD7] rounded-lg p-5 space-y-3">
            <h2 className="font-display text-base font-semibold text-[#0F2137]">
              Blocked members in this community
            </h2>
            {blocked.length === 0 ? (
              <p className="text-xs text-[#64748B]">You have not blocked any members here.</p>
            ) : (
              <ul className="space-y-2">
                {blocked.map((b) => (
                  <li
                    key={b.userId}
                    className="flex items-center justify-between px-3 py-2 rounded border border-[#E2DFD7] text-xs"
                  >
                    <span className="font-medium text-[#0F2137]">{b.name}</span>
                    <button
                      type="button"
                      onClick={async () => {
                        await api.toggleBlockMember(tenantSlug, b.userId, false);
                        setBlocked((prev) => prev.filter((x) => x.userId !== b.userId));
                      }}
                      className="text-[#0D6E6E] font-medium hover:underline"
                    >
                      Unblock
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </AppShell>
  );
};

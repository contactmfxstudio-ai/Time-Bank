import type { SkillItem } from '../../types/domain';

export function ExploreSkillCatalog({ skills, onSelect }: { skills: SkillItem[]; onSelect: (skill: SkillItem) => void }) {
  if (skills.length === 0) return null;

  return (
    <section aria-labelledby="explore-skill-catalog" className="space-y-3">
      <div>
        <h2 id="explore-skill-catalog" className="font-display text-xl font-semibold text-[#0F2137]">
          Campus skill catalog
        </h2>
        <p className="text-sm text-[#42546B]">
          Browse skills members can offer. Bookings open when a mentor lists the skill.
        </p>
      </div>
      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {skills.map((skill) => (
          <li key={skill.id}>
            <button type="button" onClick={() => onSelect(skill)}
              className="tb-mentor-card w-full border border-[#E2DFD7] bg-white p-4 text-left focus-visible:outline-2 focus-visible:outline-offset-2">
            <span className="text-xs text-[#42546B]">{skill.categoryName}</span>
            <span className="block font-display font-semibold text-[#0F2137]">{skill.name}</span>
              <span className="mt-1 block text-xs font-semibold text-[#0D6E6E]">Search mentors →</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

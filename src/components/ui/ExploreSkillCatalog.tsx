import type { SkillItem } from '../../types/domain';

export function ExploreSkillCatalog({ skills }: { skills: SkillItem[] }) {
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
          <li key={skill.id} className="tb-mentor-card border border-[#E2DFD7] bg-white p-4">
            <span className="text-xs text-[#42546B]">{skill.categoryName}</span>
            <p className="font-display font-semibold text-[#0F2137]">{skill.name}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

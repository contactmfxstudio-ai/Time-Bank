import type { PointerEvent } from 'react';
import { Code2, Languages, Search, Sparkles } from 'lucide-react';

function tilt(event: PointerEvent<HTMLDivElement>) {
  if (event.pointerType === 'touch' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  const { currentTarget, clientX, clientY } = event;
  const bounds = currentTarget.getBoundingClientRect();
  const x = (clientX - bounds.left) / bounds.width - 0.5;
  const y = (clientY - bounds.top) / bounds.height - 0.5;
  currentTarget.style.setProperty('--skill-tilt-x', `${-y * 20}deg`);
  currentTarget.style.setProperty('--skill-tilt-y', `${x * 26}deg`);
}

function resetTilt(event: PointerEvent<HTMLDivElement>) {
  event.currentTarget.style.removeProperty('--skill-tilt-x');
  event.currentTarget.style.removeProperty('--skill-tilt-y');
}

export function SkillDiscoveryScene() {
  return (
    <div
      aria-hidden="true"
      className="tb-skill-stage"
      onPointerMove={tilt}
      onPointerLeave={resetTilt}
      onPointerCancel={resetTilt}
    >
      <div className="tb-skill-scene">
        <div className="tb-skill-orbit tb-skill-orbit-outer" />
        <div className="tb-skill-orbit tb-skill-orbit-inner" />
        <div className="tb-skill-cube">
          <span className="tb-skill-face tb-skill-front"><Search strokeWidth={1.55} /></span>
          <span className="tb-skill-face tb-skill-back" />
          <span className="tb-skill-face tb-skill-top" />
          <span className="tb-skill-face tb-skill-bottom" />
          <span className="tb-skill-face tb-skill-left" />
          <span className="tb-skill-face tb-skill-right" />
        </div>
        <span className="tb-skill-satellite tb-skill-code"><Code2 /></span>
        <span className="tb-skill-satellite tb-skill-language"><Languages /></span>
        <span className="tb-skill-satellite tb-skill-spark"><Sparkles /></span>
      </div>
    </div>
  );
}

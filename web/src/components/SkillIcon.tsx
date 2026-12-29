import { useState } from 'react';
import { useI18n } from '../i18n';
import { SKILLS, skillDesc, skillInfo, skillName, visibleSkillIds, type SkillCategory } from '../domain/skills';
import { Sheet } from './ui';

/* Own SVG badges. The outer SHAPE tells the category (so colour is never the only cue), the glyph the skill. */
const SHAPES: Record<'circle' | 'square' | 'diamond' | 'hexagon' | 'shield' | 'star', string> = {
  circle: 'M12 1a11 11 0 1 0 0 22 11 11 0 0 0 0-22z',
  square: 'M7.5 1.5h9a6 6 0 0 1 6 6v9a6 6 0 0 1-6 6h-9a6 6 0 0 1-6-6v-9a6 6 0 0 1 6-6z',
  diamond: 'M12 .8l11.2 11.2L12 23.2.8 12z',
  hexagon: 'M12 1l9.5 5.5v11L12 23l-9.5-5.5v-11z',
  shield: 'M12 1l9.5 3v8c0 5-4 8.5-9.5 11C6.5 20.5 2.5 17 2.5 12V4z',
  star: 'M12 1l3.1 6.6 7.2.9-5.3 4.9 1.4 7.1L12 17l-6.4 3.5 1.4-7.1L1.7 8.5l7.2-.9z',
};
const CATEGORY_SHAPE: Record<SkillCategory, keyof typeof SHAPES> = { loyalty: 'circle', role: 'circle', behaviour: 'diamond', tactic: 'square', physical: 'hexagon', keeper: 'shield' };
const CATEGORY_FILL: Record<SkillCategory, string> = { loyalty: '#f5b942', role: '#7cc0ff', behaviour: '#ff9a8a', tactic: '#b9a4ff', physical: '#35d07f', keeper: '#5fe0e0' };
const INK = '#0b1410';

/** Glyphs on a 24x24 grid, stroke only. */
const GLYPHS: Record<number, string> = {
  1: 'M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.6-7 10-7 10z',
  24: 'M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.6-7 10-7 10zM12 9.5v4M10 11.5h4',
  2: 'M12 4v16M4 12h16M12 4l-2 2M12 4l2 2M12 20l-2-2M12 20l2-2M4 12l2-2M4 12l2 2M20 12l-2-2M20 12l-2 2',
  3: 'M5 19v-7M9 19v-7M13 19v-7M4 8c5-5 11-5 16 0M17 4l3 4-4 1',
  4: 'M12 3v18M4.2 7.5l15.6 9M4.2 16.5l15.6-9M9.5 4.5L12 7l2.5-2.5M9.5 19.5L12 17l2.5 2.5',
  5: 'M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z',
  6: 'M4 8h13v8H4zM17 10.5h3v3h-3M7 10.5v3M10 10.5v3',
  7: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 3l-2 6 4 3-3 4 1 5',
  8: 'M3 10v4M6 8v8M18 8v8M21 10v4M6 12h12',
  9: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM14.5 9.5c-.5-1-1.5-1.5-2.5-1.5-1.5 0-2.5.8-2.5 2s1 1.7 2.5 2 2.5.8 2.5 2-1 2-2.5 2c-1 0-2-.5-2.5-1.5M12 6.5V8M12 16v1.5',
  10: 'M4 17l-1-9 5 4 4-7 4 7 5-4-1 9zM5 20h14',
  11: 'M3 9c3-2 6-2 9 0 3-2 6-2 9 0-.5 5-3 8-9 8s-8.5-3-9-8zM7 11.5h2M15 11.5h2',
  12: 'M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6zM12 8v5M12 15.5v.5',
  13: 'M4 5h16v11H11l-4 4v-4H4zM8 9h8M8 12h5',
  14: 'M3 12c2-6 4-6 6 0s4 6 6 0 4-6 6 0',
  15: 'M3 10h18M5 10v3a3 3 0 0 0 6 0v-3M13 10v3a3 3 0 0 0 6 0v-3',
  16: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 1v3M12 20v3M1 12h3M20 12h3',
  17: 'M12 21V9M7 13l5-5 5 5M7 4h10',
  18: 'M13 3L6 14h5l-1 7 8-11h-5z',
  19: 'M3 19V7h18v12M3 11h18M3 15h18M9 7v12M15 7v12',
  20: 'M12 21s-6-6.2-6-11a6 6 0 0 1 12 0c0 4.8-6 11-6 11zM12 7.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z',
  21: 'M7 11l5-5 5 5M7 18l5-5 5 5',
  22: 'M3 12h7M7 9l3 3-3 3M21 12h-7M17 9l-3 3 3 3',
  23: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
};
const UNKNOWN_GLYPH = 'M9 9a3 3 0 1 1 4.5 2.6c-1 .6-1.5 1.2-1.5 2.4M12 17v.5';

/** One special-skill icon. Decorative by default (the text label always sits next to it or in an aria-label). */
export function SkillIcon({ id, size = 18, labelled = false }: { id: number; size?: number; labelled?: boolean }) {
  const { lang } = useI18n();
  const info = skillInfo(id);
  const shape = info ? (info.star ? 'star' : CATEGORY_SHAPE[info.category]) : 'circle';
  const fill = info ? (info.star ? '#ffd84d' : CATEGORY_FILL[info.category]) : '#c9d4cd';
  const glyph = info ? (GLYPHS[id] ?? UNKNOWN_GLYPH) : UNKNOWN_GLYPH;
  const name = skillName(id, lang);
  return (
    <svg
      className="skillicon"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      data-skill={id}
      data-known={info ? 'true' : 'false'}
      role={labelled ? 'img' : undefined}
      aria-label={labelled ? name : undefined}
      aria-hidden={labelled ? undefined : true}
      focusable="false"
    >
      <path d={SHAPES[shape]} fill={fill} stroke={INK} strokeWidth="1.2" strokeLinejoin="round" />
      <g transform="translate(5 5) scale(0.58)" fill="none" stroke={INK} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
        <path d={glyph} />
      </g>
    </svg>
  );
}

/**
 * Row of skill icons (at most `max`, then "+n"). One role="img" wrapper carries the names for screen readers,
 * so the row is announced as "Specialties: Heart, Gold heart ...".
 */
export function SkillBadges({ ids, max, size = 16 }: { ids: readonly number[] | undefined; max?: number; size?: number }) {
  const { t, lang } = useI18n();
  const all = visibleSkillIds(ids);
  if (all.length === 0) return null;
  const shown = max !== undefined ? all.slice(0, max) : all;
  const extra = all.length - shown.length;
  const list = all.map((id) => skillName(id, lang)).join(', ');
  return (
    <span className="skillbadges" role="img" aria-label={t('skillsOf', { list })}>
      {shown.map((id) => (
        <SkillIcon key={id} id={id} size={size} />
      ))}
      {extra > 0 && (
        <span className="skillmore" aria-hidden="true">
          +{extra}
        </span>
      )}
    </span>
  );
}

/** Icon + name + (optionally) the game's description, for sheets. */
export function SkillList({ ids, withDesc = true }: { ids: readonly number[] | undefined; withDesc?: boolean }) {
  const { t, lang } = useI18n();
  const all = visibleSkillIds(ids);
  if (all.length === 0) return <p className="muted">{t('skillNone')}</p>;
  return (
    <ul className="skilllist">
      {all.map((id) => {
        const info = skillInfo(id);
        const desc = skillDesc(id, lang);
        return (
          <li key={id}>
            <SkillIcon id={id} size={28} />
            <span className="stack">
              <b>{skillName(id, lang)}</b>
              {withDesc && (
                <span className="muted" style={{ fontSize: 'var(--fs-sm)' }}>
                  {info ? (desc ? `${t('skillGameSays')}: ${desc}` : t('skillNoDesc')) : t('skillUnknownDesc')}
                  {info?.approx && ` (${t('skillApprox')})`}
                </span>
              )}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/** Button + sheet with every icon, its label and the game's description. */
export function SkillLegend() {
  const { t, lang } = useI18n();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="btn ghost" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <SkillIcon id={24} size={20} /> {t('skillsLegendTitle')}
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title={t('skillsLegendTitle')}>
        <p className="muted">{t('skillsLegendIntro')}</p>
        <ul className="skilllist legend-list">
          {SKILLS.map((s) => (
            <li key={s.id}>
              <SkillIcon id={s.id} size={30} />
              <span className="stack">
                <span>
                  <b>{s[lang].name}</b> <span className="chip">{s.short}</span>
                </span>
                <span className="muted" style={{ fontSize: 'var(--fs-sm)' }}>
                  {s[lang].desc ? `${t('skillGameSays')}: ${s[lang].desc}` : t('skillNoDesc')}
                  {s.approx && ` (${t('skillApprox')})`}
                </span>
              </span>
            </li>
          ))}
          <li>
            <SkillIcon id={999} size={30} />
            <span className="stack">
              <b>{t('skillUnknown', { n: 'n' })}</b>
              <span className="muted" style={{ fontSize: 'var(--fs-sm)' }}>
                {t('skillUnknownDesc')}
              </span>
            </span>
          </li>
        </ul>
      </Sheet>
    </>
  );
}

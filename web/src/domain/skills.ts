// Special skills (specialSkills[] ids). Source of the texts: the game's own descriptions (see docs/ux/SKILLS.md),
// re-written in our words. The app never invents numbers and never claims a tactic "will win".
// Icons are our own SVG (see components/SkillIcon.tsx): the outer SHAPE encodes the category, the glyph the skill,
// the short code is printed in the legend, so colour is never the only cue.

export type SkillCategory = 'loyalty' | 'role' | 'behaviour' | 'tactic' | 'physical' | 'keeper';
export type SkillRelates = 'cheat' | 'aggression' | 'pressure' | 'winMoney' | 'longball' | 'captain' | 'freeKicker' | 'penaltyTaker' | 'playMaker' | 'shirt' | 'lineup' | 'injurySubs' | 'goalkeeper';

export interface SkillDef {
  id: number;
  category: SkillCategory;
  short: string; // legend code (not translated: a mnemonic)
  relates: SkillRelates[];
  approx?: boolean; // description matched by name/semantics, not found verbatim (confidence M)
  noDesc?: boolean; // the game has no text for it
  star?: boolean; // gold star badge instead of the category shape
  pt: { name: string; desc: string };
  en: { name: string; desc: string };
}

/** Legend order: loyalty, roles, behaviour, tactic related, physical, goalkeepers. */
export const SKILLS: SkillDef[] = [
  {
    id: 1,
    category: 'loyalty',
    short: 'COR',
    relates: [],
    pt: { name: 'Coração', desc: 'Sente o clube (precisa de 14 jogos oficiais ou 3 meses no clube). Rende cerca de 5% melhor; quando a equipa sofre, mais 3% (8% no total).' },
    en: { name: 'Heart', desc: 'Deep feelings for the club (needs 14 competitive games or 3 months at the club). Performs about 5% better; when the team struggles, 3% more (8% in total).' },
  },
  {
    id: 24,
    category: 'loyalty',
    star: true,
    short: 'OURO',
    relates: [],
    pt: { name: 'Coração de ouro', desc: 'Lenda do clube (100 jogos oficiais). Rende cerca de 5% melhor; quando a equipa sofre, mais 6% (11% no total).' },
    en: { name: 'Gold heart', desc: 'Club legend (100 competitive matches). Performs about 5% better; when the team struggles, 6% more (11% in total).' },
  },
  {
    id: 3,
    category: 'role',
    short: 'LIV',
    relates: ['freeKicker'],
    pt: { name: 'Especialista em livres', desc: 'Duas vezes melhor em livres do que um jogador de igual nível.' },
    en: { name: 'Free-kick specialist', desc: 'Twice as good on free kicks as a player of equal skill.' },
  },
  {
    id: 4,
    category: 'role',
    short: 'SAN',
    relates: ['penaltyTaker'],
    pt: { name: 'Sangue-frio', desc: 'Aguenta a pressão; melhor em penáltis (os guarda-redes defendem-nos melhor) e um pouco melhor no fim dos jogos e no prolongamento.' },
    en: { name: 'Cool', desc: 'Handles pressure; better at penalties (goalkeepers save them better) and somewhat better late in matches and in extra time.' },
  },
  {
    id: 5,
    category: 'role',
    short: 'INT',
    relates: ['playMaker'],
    pt: { name: 'Inteligente', desc: 'Lê o jogo; útil na defesa e no ataque; defesas e guarda-redes afastam o perigo ao ler os adversários; melhor como organizador (playmaker).' },
    en: { name: 'Intelligent', desc: 'Reads the game; useful in defence and attack; defenders and goalkeepers ward off chances by reading opponents; better as playmaker.' },
  },
  {
    id: 10,
    category: 'role',
    short: 'LID',
    relates: ['captain'],
    pt: { name: 'Líder', desc: 'Perfeito para capitão; se for dos melhores, inspira a equipa (sobretudo quando sofre); não gosta de líderes concorrentes.' },
    en: { name: 'Leader', desc: 'Perfect as captain; if one of the better players, inspires the team (especially when struggling); dislikes competing leaders.' },
  },
  {
    id: 16,
    category: 'role',
    short: 'REM',
    relates: ['freeKicker'],
    pt: { name: 'Remate de longe', desc: 'Excelente de fora da área; rende melhor a rematar de longe; bastante bom em livres.' },
    en: { name: 'Long shooter', desc: 'Excellent from outside the box; performs best shooting from distance; fairly good on free kicks.' },
  },
  {
    id: 11,
    category: 'behaviour',
    short: 'BAT',
    relates: ['cheat'],
    pt: { name: 'Batoteiro', desc: 'Ator que ganha vantagens com frequência; mais amarelos e vermelhos (sobretudo com árbitro competente); rende melhor com táticas de jogo sujo.' },
    en: { name: 'Cheater', desc: 'An actor who often gains advantages; more yellow/red cards (especially against a skilled referee); performs better with cheating tactics.' },
  },
  {
    id: 12,
    category: 'behaviour',
    short: 'DUR',
    relates: ['aggression'],
    pt: { name: 'Duro', desc: 'Entra duro nas divididas; mais amarelos e vermelhos; rende pior quando a equipa joga com cuidado e melhor quando joga duro.' },
    en: { name: 'Tough', desc: 'Tackles hard; more yellow/red cards; performs worse when the team plays careful, better when it plays hard.' },
  },
  {
    id: 13,
    category: 'behaviour',
    short: 'REF',
    relates: [],
    pt: { name: 'Refilão', desc: 'Queixa-se muito ao árbitro; mais amarelos e vermelhos.' },
    en: { name: 'Talker', desc: 'Complains a lot to the referee; more yellow/red cards.' },
  },
  {
    id: 14,
    category: 'behaviour',
    short: 'TEM',
    relates: [],
    pt: { name: 'Temperamental', desc: 'O rendimento varia com a disposição, de 30% abaixo a 30% acima do normal.' },
    en: { name: 'Moody', desc: 'Performance varies with mood, from 30% below to 30% above normal.' },
  },
  {
    id: 15,
    category: 'behaviour',
    short: 'DIV',
    relates: ['shirt'],
    pt: { name: 'Diva', desc: 'Acha que é melhor, integra-se pior e adapta-se mais devagar; quer o número de camisola favorito e joga um pouco pior sem ele.' },
    en: { name: 'Diva', desc: 'Thinks he is better, fits in worse with others, adapts slower; wants his favourite shirt number and plays a bit worse without it.' },
  },
  {
    id: 6,
    category: 'tactic',
    short: 'RES',
    relates: ['pressure', 'aggression'],
    pt: { name: 'Resistência', desc: 'Cansa-se menos; a vantagem depende da forma como a equipa joga: pressão e agressividade cansam mais os jogadores.' },
    en: { name: 'Stamina', desc: 'Gets tired less; the advantage depends on how the team plays: pressure and aggression tire players more.' },
  },
  {
    id: 9,
    category: 'tactic',
    short: 'MER',
    relates: ['winMoney'],
    pt: { name: 'Mercenário', desc: 'Rende bastante melhor COM prémio de vitória e abaixo da capacidade sem ele.' },
    en: { name: 'Mercenary', desc: 'Performs considerably better WITH a win bonus, below capacity without one.' },
  },
  {
    id: 17,
    category: 'tactic',
    short: 'CAB',
    relates: ['longball'],
    approx: true,
    pt: { name: 'Cabeceador', desc: 'Dominante no jogo aéreo; mais eficaz nos cabeceamentos.' },
    en: { name: 'Header', desc: 'Dominant in the air; more efficient on headers.' },
  },
  {
    id: 8,
    category: 'tactic',
    short: 'TRE',
    relates: [],
    approx: true,
    pt: { name: 'Gosta de treinar', desc: 'Gosta de treinar: a forma sobe 25% mais e desce 25% menos.' },
    en: { name: 'Likes training', desc: 'Enjoys training: form increases 25% more and drops 25% less.' },
  },
  {
    id: 2,
    category: 'physical',
    short: 'POL',
    relates: ['lineup'],
    pt: { name: 'Polivalente', desc: 'Joga em qualquer posição com pouca perda: jogadores de campo a 85% (em vez de 60%) fora da sua posição; guarda-redes a 60% no campo.' },
    en: { name: 'All-rounder', desc: 'Can play any position with a small loss: outfield players at 85% (instead of 60%) elsewhere; goalkeepers at 60% outfield.' },
  },
  {
    id: 7,
    category: 'physical',
    short: 'FRA',
    relates: ['injurySubs'],
    noDesc: true,
    pt: { name: 'Frágil', desc: '' },
    en: { name: 'Fragile', desc: '' },
  },
  {
    id: 18,
    category: 'physical',
    short: 'RAP',
    relates: [],
    pt: { name: 'Rápido', desc: 'Muito veloz; mais eficaz a solo contra o guarda-redes; os defesas conseguem apanhar atacantes em contra-ataque.' },
    en: { name: 'Quick', desc: 'Very fast; more efficient one-on-one against the goalkeeper; defenders can catch attackers on the break.' },
  },
  {
    id: 19,
    category: 'physical',
    short: 'FAR',
    relates: [],
    pt: { name: 'Faro de golo', desc: 'Bom sentido de onde está a baliza; rende melhor na área.' },
    en: { name: 'Goal instinct', desc: 'Good sense of where the goal is; performs best in the penalty area.' },
  },
  {
    id: 20,
    category: 'keeper',
    short: 'POS',
    relates: ['goalkeeper'],
    pt: { name: 'Bom posicionamento (GR)', desc: 'Posiciona-se bem; melhor a defender remates de longe.' },
    en: { name: 'Good positioning (GK)', desc: 'Positions himself well; better at saving long shots.' },
  },
  {
    id: 21,
    category: 'keeper',
    short: 'REI',
    relates: ['goalkeeper'],
    approx: true,
    pt: { name: 'Rei dos ares (GR)', desc: 'Bom a defender cruzamentos.' },
    en: { name: 'Air king (GK)', desc: 'Good at defending against crosses.' },
  },
  {
    id: 22,
    category: 'keeper',
    short: '1x1',
    relates: ['goalkeeper'],
    pt: { name: 'Um-contra-um (GR)', desc: 'Melhor do que os outros guarda-redes a parar situações de um-contra-um.' },
    en: { name: 'One-on-one (GK)', desc: 'Better than other goalkeepers at stopping breakaways.' },
  },
  {
    id: 23,
    category: 'keeper',
    short: 'RFL',
    relates: ['goalkeeper'],
    pt: { name: 'Reflexos (GR)', desc: 'Reações rápidas; bom a defender remates dentro da área.' },
    en: { name: 'Reflexes (GK)', desc: 'Quick reactions; good at saving shots inside the penalty area.' },
  },
];

const BY_ID = new Map(SKILLS.map((s) => [s.id, s]));

export const skillInfo = (id: number): SkillDef | null => BY_ID.get(id) ?? null;

export type SkillLang = 'pt' | 'en';

/** Name of a skill; unknown ids give "Especialidade #n" (pt) / "Specialty #n" (en). */
export function skillName(id: number, lang: SkillLang): string {
  const s = BY_ID.get(id);
  if (s) return s[lang].name;
  return lang === 'en' ? `Specialty #${id}` : `Especialidade #${id}`;
}

/** The game's own description ('' when the game has none or the id is unknown). */
export function skillDesc(id: number, lang: SkillLang): string {
  return BY_ID.get(id)?.[lang].desc ?? '';
}

/** Ids to display: drops 0, negatives and non-integers, removes duplicates, keeps the game's order. */
export function visibleSkillIds(ids: readonly number[] | undefined | null): number[] {
  const out: number[] = [];
  for (const id of ids ?? []) if (Number.isInteger(id) && id > 0 && !out.includes(id)) out.push(id);
  return out;
}

export const hasSkill = (ids: readonly number[] | undefined | null, id: number): boolean => (ids ?? []).includes(id);

// Skill ids used by the tactic helper and the role suggestions.
export const SKILL = {
  Heart: 1,
  Allround: 2,
  Freekick: 3,
  Cool: 4,
  Intelligent: 5,
  Stamina: 6,
  Fragile: 7,
  Trainer: 8,
  MoneyMan: 9,
  Leader: 10,
  Cheater: 11,
  Tough: 12,
  Talker: 13,
  Moody: 14,
  Diva: 15,
  Shooter: 16,
  Header: 17,
  Quick: 18,
  GoalInstinct: 19,
  GoldHeart: 24,
} as const;

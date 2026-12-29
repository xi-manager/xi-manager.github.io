// Plain arithmetic behind the squad charts (no judgement): average skill per preferred position and age distribution.
interface P {
  age: number;
  skill?: number;
  prefPlayPosition: { id: number };
}

export const POSITION_IDS = [1, 2, 3, 4] as const;

const round1 = (n: number): number => Math.round(n * 10) / 10;

/** Average skill of the players of each position (1 GK, 2 D, 3 MF, 4 F); null when the position has nobody with a visible skill. */
export function skillByPosition(players: P[]): { pos: number; avg: number | null; count: number }[] {
  return POSITION_IDS.map((pos) => {
    const skills = players.filter((p) => p.prefPlayPosition.id === pos && typeof p.skill === 'number').map((p) => p.skill as number);
    return { pos, avg: skills.length ? round1(skills.reduce((a, b) => a + b, 0) / skills.length) : null, count: skills.length };
  });
}

/** Age buckets: 18-, 19-21, 22-24, 25-27, 28-30, 31-33, 34+ (counts). */
export const AGE_BUCKETS: { label: string; min: number; max: number }[] = [
  { label: '≤18', min: 0, max: 18 },
  { label: '19-21', min: 19, max: 21 },
  { label: '22-24', min: 22, max: 24 },
  { label: '25-27', min: 25, max: 27 },
  { label: '28-30', min: 28, max: 30 },
  { label: '31-33', min: 31, max: 33 },
  { label: '34+', min: 34, max: 200 },
];

export function ageDistribution(players: P[]): { label: string; count: number }[] {
  return AGE_BUCKETS.map((b) => ({ label: b.label, count: players.filter((p) => p.age >= b.min && p.age <= b.max).length }));
}

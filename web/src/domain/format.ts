export function localeOf(lang: string): string {
  return lang === 'en' ? 'en-GB' : 'pt-PT';
}

export const fmtNumber = (n: number, lang: string): string => new Intl.NumberFormat(localeOf(lang)).format(n);

export function fmtDateTime(iso: string, lang: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat(localeOf(lang), { weekday: 'short', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(d);
}

/** Clock time (HH:MM) in the DEVICE's time zone. API timestamps carry +01:00; the Date parser converts them to the instant. */
export function fmtTime(iso: string, lang: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat(localeOf(lang), { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(d);
}

/** Short name of the device's time zone at that instant (e.g. GMT, CET, WET), '' when unavailable. */
export function localZoneName(at: string | Date, lang: string): string {
  const d = typeof at === 'string' ? new Date(at) : at;
  if (Number.isNaN(d.getTime())) return '';
  try {
    return new Intl.DateTimeFormat(localeOf(lang), { timeZoneName: 'short' }).formatToParts(d).find((p) => p.type === 'timeZoneName')?.value ?? '';
  } catch {
    return '';
  }
}

export function fmtDate(iso: string, lang: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat(localeOf(lang), { day: '2-digit', month: 'short' }).format(d);
}

export interface Countdown {
  done: boolean;
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
}

export function countdown(targetIso: string, now: number): Countdown {
  const diff = new Date(targetIso).getTime() - now;
  if (!Number.isFinite(diff) || diff <= 0) return { done: true, days: 0, hours: 0, minutes: 0, seconds: 0 };
  const s = Math.floor(diff / 1000);
  return { done: false, days: Math.floor(s / 86400), hours: Math.floor((s % 86400) / 3600), minutes: Math.floor((s % 3600) / 60), seconds: s % 60 };
}

export type Outcome = 'W' | 'D' | 'L';
/** Result for `teamId` from a played game's full-time scores (derived, not trusting `result`). */
export function outcomeFor(teamId: number, g: { homeTeam: { id: number }; homeTeamScore?: { FulltimeScore: number }; awayTeamScore?: { FulltimeScore: number } }): Outcome | null {
  if (!g.homeTeamScore || !g.awayTeamScore) return null;
  const h = g.homeTeamScore.FulltimeScore;
  const a = g.awayTeamScore.FulltimeScore;
  const mine = g.homeTeam.id === teamId ? h : a;
  const theirs = g.homeTeam.id === teamId ? a : h;
  return mine > theirs ? 'W' : mine < theirs ? 'L' : 'D';
}

/** Stable hue 0-359 from an id, used for generated crests. */
export const hueOf = (id: number): number => ((id * 2654435761) >>> 0) % 360;

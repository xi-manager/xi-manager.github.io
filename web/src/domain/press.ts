// Press (GET pressList): {press:[{newsId, newsDate, team{...manager{...}}, title, content, numberOfComments, comments[], kudosCount, kudosAvailable, official}], bonusStatus}
// Writing articles, commenting and kudos are PUBLIC to the other players of the league. Verified on the real game 2026-12-29
// (docs/API_NOTES.md 2k); every send goes through a confirmation sheet and the BFF caps them at 1 article, 10 comments and 20 kudos a day.
// `content` is user-written text with `<br />` line breaks: it is split into paragraphs and shown as TEXT (never as HTML).

export const PRESS_WRITE_VERIFIED = true;
export const PRESS_COMMENT_VERIFIED = true;
export const KUDOS_VERIFIED = true;
export const TITLE_MAX = 120;
export const CONTENT_MAX = 4000;
export const COMMENT_MAX = 500;
/** daily limits of the BFF (public writes) */
export const DAILY_LIMITS = { articles: 1, comments: 10, kudos: 20 } as const;
/** Minimum length of an article for the game's bonus (game text: 250+ characters = 250 000 econ the next Tuesday). */
export const PRESS_BONUS_CHARS = 250;

export interface PressComment {
  author: string;
  text: string;
  date: string;
}
export interface PressItem {
  id: number;
  date: string;
  teamId: number;
  teamName: string;
  manager: string;
  title: string;
  content: string;
  numberOfComments: number;
  comments: PressComment[];
  kudosCount: number;
  kudosAvailable: boolean;
  official: boolean;
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

function comment(v: unknown): PressComment | null {
  if (!isObj(v)) return null;
  const mgr = isObj(v.manager) ? v.manager : isObj(v.user) ? v.user : null;
  const mname = mgr && isObj(mgr.name) ? str(mgr.name.fullName) : mgr ? str(mgr.userId) : '';
  const team = isObj(v.team) ? str(v.team.name) : '';
  const text = str(v.content) || str(v.text) || str(v.comment) || str(v.message);
  if (!text) return null;
  return { author: str(v.userName) || str(v.author) || mname || team, text, date: str(v.date) || str(v.commentDate) || str(v.newsDate) };
}

export function parsePress(raw: unknown): PressItem[] | null {
  if (!isObj(raw) || !Array.isArray(raw.press)) return null;
  const out: PressItem[] = [];
  for (const p of raw.press) {
    if (!isObj(p)) continue;
    const id = num(p.newsId);
    if (!id) continue;
    const team = isObj(p.team) ? p.team : {};
    const mgr = isObj(team.manager) ? team.manager : {};
    const mname = isObj(mgr.name) ? str(mgr.name.fullName) : str(mgr.userId);
    const comments = (Array.isArray(p.comments) ? p.comments : []).map(comment).filter((c): c is PressComment => c !== null);
    out.push({
      id,
      date: str(p.newsDate),
      teamId: num(team.id),
      teamName: str(team.name),
      manager: mname,
      title: str(p.title),
      content: str(p.content),
      numberOfComments: Math.max(num(p.numberOfComments), comments.length),
      comments,
      kudosCount: num(p.kudosCount),
      kudosAvailable: p.kudosAvailable === true,
      official: p.official === true,
    });
  }
  return out.sort((a, b) => b.date.localeCompare(a.date));
}

/** `<br>` becomes a line break, every other tag is removed, entities stay as typed. The result is rendered as text only. */
export function paragraphs(content: string): string[] {
  return content
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .split(/\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

/** Body of POST press. Text is sent as typed (trimmed); null when the title or the text is empty or too long. */
export function pressBody(title: string, content: string): { title: string; content: string } | null {
  const t = title.trim();
  const c = content.trim();
  if (t.length === 0 || t.length > TITLE_MAX || c.length === 0 || c.length > CONTENT_MAX) return null;
  return { title: t, content: c };
}

/** Body of POST pressComment. */
export function commentBody(pressId: number, text: string): { pressId: number; text: string } | null {
  const c = text.trim();
  if (!Number.isInteger(pressId) || pressId <= 0 || c.length === 0 || c.length > COMMENT_MAX) return null;
  return { pressId, text: c };
}

export interface BonusProgress {
  chars: number;
  needed: number;
  /** the article is long enough for the game's bonus */
  enough: boolean;
}
/** "N/250 caracteres para o bónus": counts the trimmed text, the same text that is sent. */
export function bonusProgress(content: string): BonusProgress {
  const chars = content.trim().length;
  return { chars, needed: PRESS_BONUS_CHARS, enough: chars >= PRESS_BONUS_CHARS };
}

/** `pressList.bonusStatus.resultObjects.DATE`: when the next bonus is possible (ISO string), or null. */
export function nextBonusDate(raw: unknown): string | null {
  if (!isObj(raw) || !isObj(raw.bonusStatus)) return null;
  const ro = raw.bonusStatus.resultObjects;
  if (!isObj(ro)) return null;
  const d = str(ro.DATE) || str(ro.date);
  return d && !Number.isNaN(new Date(d).getTime()) ? d : null;
}

/** `resultObjects.econ` of the answer to POST press: the bonus credited at once (e.g. 200 000). A numeric string is accepted. */
export function creditedAmount(res: { resultObjects?: unknown } | null | undefined): number | null {
  const ro = res?.resultObjects;
  if (!isObj(ro)) return null;
  const v = ro.econ;
  const n = typeof v === 'number' ? v : typeof v === 'string' && /^\d+$/.test(v.trim()) ? Number(v.trim()) : NaN;
  return Number.isFinite(n) ? n : null;
}

/** First `max` characters of the plain text, cut at a word when possible. */
export function excerpt(content: string, max = 140): string {
  const text = paragraphs(content).join(' ');
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const sp = cut.lastIndexOf(' ');
  return `${(sp > max * 0.6 ? cut.slice(0, sp) : cut).trimEnd()}…`;
}

/** Real answer has many "bonus" posts made of one repeated character: collapse long runs so the list stays readable. */
export function collapseRuns(text: string, run = 12): string {
  return text.replace(new RegExp(`(.)\\1{${run},}`, 'gu'), (m, c: string) => `${c.repeat(3)}… (×${m.length})`);
}

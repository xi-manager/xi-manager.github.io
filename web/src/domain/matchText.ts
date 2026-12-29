import type { MatchEvent } from '../api/types';
import { translateTemplate } from '../i18n/commentary.pt';

/** Event types seen in real reports: 5 card prelude, 10 card, 15 injury prelude, 20 injury,
 *  40 set-piece prelude, 50 chance, 60 goal, 70 chance result (resultType 1 saved, 2 off target). */
export type EventKind = 'goal' | 'chance' | 'save' | 'miss' | 'yellow' | 'red' | 'injury' | 'setpiece' | 'other';

export function eventPlayer(ev: MatchEvent): string {
  return ev.playerName ?? ev.scorerName ?? ev.offenderName ?? ev.injuredName ?? '';
}

/** Fills [PLAYER], [SCORER], [PLAYEROUT], [PLAYERIN], [TEAM] and [ASSIST]. A missing assist removes "([ASSIST])" / "[ASSIST]" cleanly. */
export function fillPlaceholders(text: string, ev: Pick<MatchEvent, 'playerName' | 'scorerName' | 'offenderName' | 'injuredName' | 'teamName' | 'assistName'> & Partial<Pick<MatchEvent, 'playerOutName' | 'playerInName'>>): string {
  const player = ev.playerName ?? ev.scorerName ?? ev.offenderName ?? ev.injuredName ?? '';
  const team = ev.teamName ?? '';
  const assist = ev.assistName ?? '';
  let out = text;
  if (!assist) out = out.replace(/\s*\(\[ASSIST\]\)/g, '').replace(/\[ASSIST\]/g, '');
  return out
    .replace(/\[PLAYER\]/g, player)
    .replace(/\[PLAYEROUT\]/g, ev.playerOutName ?? '')
    .replace(/\[PLAYERIN\]/g, ev.playerInName ?? '')
    .replace(/\[SCORER\]/g, ev.scorerName ?? player)
    .replace(/\[TEAM\]/g, team)
    .replace(/\[ASSIST\]/g, assist)
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/** The raw (unfilled) text of an event, or '' when it carries none (e.g. injury prelude). */
export function rawText(ev: MatchEvent): string {
  return ev.goalText || ev.chanceResultText || ev.chanceText || ev.cardText || ev.injuredText || ev.subText || ev.noGoalText || '';
}

export function eventText(ev: MatchEvent): string {
  const raw = rawText(ev);
  return raw ? fillPlaceholders(translateTemplate(raw), ev) : '';
}

export function eventKind(ev: MatchEvent): EventKind {
  switch (ev.type) {
    case 60:
      return 'goal';
    case 50:
      return 'chance';
    case 40:
      return 'setpiece';
    case 70:
      return ev.resultType === 1 ? 'save' : 'miss';
    case 10:
      return ev.red ? 'red' : 'yellow';
    case 20:
      return 'injury';
    default:
      return 'other';
  }
}

/** Preludes carry no information of their own and are hidden from the timeline. */
export function isVisibleEvent(ev: MatchEvent): boolean {
  if (ev.type === 5 || ev.type === 15) return false;
  return eventText(ev) !== '';
}

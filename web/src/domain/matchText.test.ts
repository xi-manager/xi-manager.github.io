import { describe, expect, it } from 'vitest';
import reportFx from '../../fixtures/gameFull.json';
import type { GameFull, MatchEvent } from '../api/types';
import { eventKind, eventText, fillPlaceholders, isVisibleEvent } from './matchText';

const report = reportFx as unknown as GameFull;
const events = report.minutes.flatMap((m) => m.events);

describe('fillPlaceholders', () => {
  it('fills [PLAYER], [ASSIST] and [TEAM] from the event', () => {
    const text = fillPlaceholders('Goal: Header after a corner by [PLAYER]([ASSIST]), [TEAM]', { scorerName: 'Gunther Öttinger', assistName: 'Fion Macintosh', teamName: 'Harbor Town' });
    expect(text).toBe('Goal: Header after a corner by Gunther Öttinger(Fion Macintosh), Harbor Town');
  });

  it('removes a missing assist cleanly', () => {
    expect(fillPlaceholders('Goal by [PLAYER]([ASSIST]), [TEAM]', { playerName: 'A B', teamName: 'T' })).toBe('Goal by A B, T');
    expect(fillPlaceholders('Goal by [PLAYER] [ASSIST]', { playerName: 'A B' })).toBe('Goal by A B');
  });

  it('uses the offender / injured name for cards and injuries', () => {
    expect(fillPlaceholders('[PLAYER], yellow card for stamping, [TEAM]', { offenderName: 'Gunther Öttinger', teamName: 'Harbor Town' })).toBe('Gunther Öttinger, yellow card for stamping, Harbor Town');
    expect(fillPlaceholders('[PLAYER] slightly injured, [TEAM]', { injuredName: 'Senpai Inoue', teamName: 'Harbor Town' })).toBe('Senpai Inoue slightly injured, Harbor Town');
  });

  it('replaces every occurrence', () => {
    expect(fillPlaceholders('[PLAYER] passes to [PLAYER]', { playerName: 'X' })).toBe('X passes to X');
  });
});

describe('events of the real report', () => {
  it('never leaves a placeholder in the visible text', () => {
    const visible = events.filter(isVisibleEvent);
    expect(visible.length).toBeGreaterThan(10);
    for (const ev of visible) expect(eventText(ev)).not.toMatch(/\[(PLAYER|TEAM|ASSIST)\]/);
  });

  it('hides card/injury preludes and keeps real content', () => {
    const prelude = events.find((e) => e.type === 5) as MatchEvent;
    const injuryPrelude = events.find((e) => e.type === 15) as MatchEvent;
    expect(isVisibleEvent(prelude)).toBe(false);
    expect(isVisibleEvent(injuryPrelude)).toBe(false);
    expect(isVisibleEvent(events.find((e) => e.type === 60) as MatchEvent)).toBe(true);
  });

  it('classifies kinds', () => {
    expect(eventKind(events.find((e) => e.type === 60) as MatchEvent)).toBe('goal');
    expect(eventKind(events.find((e) => e.type === 70 && e.resultType === 1) as MatchEvent)).toBe('save');
    expect(eventKind(events.find((e) => e.type === 70 && e.resultType === 2) as MatchEvent)).toBe('miss');
    expect(eventKind(events.find((e) => e.type === 10) as MatchEvent)).toBe('yellow');
    expect(eventKind(events.find((e) => e.type === 20) as MatchEvent)).toBe('injury');
  });
});

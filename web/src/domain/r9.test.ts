// Round 6d domain logic: training camp and team editor (bodies exactly as the real game wants them).
import { beforeEach, describe, expect, it } from 'vitest';
import { TRAIN_MAX, activeOrder, boostDateOf, maxAffordable, saveOrder, selectBlock, totalCost, trainBody } from './training';
import { answerBody, anyChange, changesOf, formOf, parseApplications, parseTeamInfo, readUpdate, teamIssues, updateBody } from './teamEditor';

describe('training camp', () => {
  it('how many players the funds allow: never more than 18, unknown when the cost or the funds are unknown', () => {
    expect(maxAffordable(1_000_000, 25_000)).toBe(18);
    expect(maxAffordable(60_000, 25_000)).toBe(2);
    expect(maxAffordable(24_999, 25_000)).toBe(0);
    expect(maxAffordable(null, 25_000)).toBeNull();
    expect(maxAffordable(100, 0)).toBeNull();
    expect(totalCost(3, 25_000)).toBe(75_000);
    expect(TRAIN_MAX).toBe(18);
  });

  it('why one more player cannot be selected', () => {
    expect(selectBlock(0, 25_000, 100_000)).toBeNull();
    expect(selectBlock(3, 25_000, 100_000)).toBeNull(); // 4 x 25 000 = 100 000: exactly the funds
    expect(selectBlock(4, 25_000, 100_000)).toBe('funds');
    expect(selectBlock(18, 25_000, 99_000_000)).toBe('max');
    expect(selectBlock(0, null, 100_000)).toBe('noCost');
    expect(selectBlock(0, 25_000, null)).toBeNull(); // funds unknown: the game decides
  });

  it('the body is a plain JSON ARRAY of integers; own players only, 1 to 18, no duplicates', () => {
    const own = [16762508, 16762509, 16762510];
    expect(trainBody([16762508], own)).toEqual([16762508]);
    expect(JSON.stringify(trainBody([16762508], own))).toBe('[16762508]');
    expect(JSON.stringify(trainBody([16762510, 16762508], own))).toBe('[16762510,16762508]');
    expect(() => trainBody([], own)).toThrow();
    expect(() => trainBody([1], own)).toThrow('not in your squad'); // another team's player
    expect(() => trainBody([16762508, 16762508], own)).toThrow('twice');
    expect(() => trainBody([1.5], [1.5])).toThrow();
    const many = Array.from({ length: 19 }, (_, i) => i + 1);
    expect(() => trainBody(many, many)).toThrow();
    expect(trainBody(many.slice(0, 18), many)).toHaveLength(18);
  });

  it('the boost date is read from resultObjects.boostDate', () => {
    expect(boostDateOf({ success: true, resultObjects: { boostDate: '2026-12-30T11:00:00+01:00' } })).toBe('2026-12-30T11:00:00+01:00');
    expect(boostDateOf({ success: true, resultObjects: {} })).toBeNull();
    expect(boostDateOf({ success: true })).toBeNull();
    expect(boostDateOf({ success: true, resultObjects: { boostDate: 'nope' } })).toBeNull();
  });

  describe('the "Treino encomendado" chip', () => {
    beforeEach(() => localStorage.clear());

    it('lasts until the boost date, per team, and then disappears', () => {
      const now = new Date('2026-12-29T12:00:00+01:00').getTime();
      saveOrder(7, { until: '2026-12-30T11:00:00+01:00', players: 2 });
      expect(activeOrder(7, now)).toEqual({ until: '2026-12-30T11:00:00+01:00', players: 2 });
      expect(activeOrder(8, now)).toBeNull();
      expect(activeOrder(7, new Date('2026-12-30T11:00:01+01:00').getTime())).toBeNull();
      expect(localStorage.getItem('xi-manager.training.7')).toBeNull(); // dropped once it is over
    });

    it('unreadable data gives no chip', () => {
      localStorage.setItem('xi-manager.training.7', '{oops');
      expect(activeOrder(7)).toBeNull();
    });
  });
});

describe('team editor', () => {
  const info = parseTeamInfo({ id: 1, name: 'Rovers United', arena: 'Arena', fanclub: 'Fans', nameChangeAllowed: true, nameChangeReason: '' }) as NonNullable<ReturnType<typeof parseTeamInfo>>;

  it('parses GET editTeam; a missing arena / fan club is empty text; no name = unknown', () => {
    expect(info).toEqual({ name: 'Rovers United', arena: 'Arena', fanclub: 'Fans', nameChangeAllowed: true, nameChangeReason: '' });
    expect(parseTeamInfo({ name: 'X' })).toEqual({ name: 'X', arena: '', fanclub: '', nameChangeAllowed: false, nameChangeReason: '' });
    expect(parseTeamInfo({})).toBeNull();
    expect(parseTeamInfo(null)).toBeNull();
  });

  it('the POST body has ALL THREE fields, trimmed, even when only one changed', () => {
    const form = { ...formOf(info), arena: '  New Arena ' };
    expect(updateBody(form)).toEqual({ name: 'Rovers United', arena: 'New Arena', fanclub: 'Fans' });
    expect(Object.keys(updateBody(form)).sort()).toEqual(['arena', 'fanclub', 'name']);
  });

  it('detects what changed and refuses empty fields and a locked name', () => {
    const same = formOf(info);
    expect(anyChange(changesOf(info, same))).toBe(false);
    expect(changesOf(info, { ...same, name: 'Other' })).toEqual({ name: true, arena: false, fanclub: false });
    expect(changesOf(info, { ...same, arena: 'A2' })).toEqual({ name: false, arena: true, fanclub: false });
    expect(teamIssues(info, same)).toEqual([]);
    expect(teamIssues(info, { ...same, arena: ' ' })).toEqual(['arena']);
    expect(teamIssues(info, { name: '', arena: '', fanclub: '' })).toEqual(['name', 'arena', 'fanclub']);
    const locked = { ...info, nameChangeAllowed: false, nameChangeReason: 'waiting' };
    expect(teamIssues(locked, { ...same, name: 'Other' })).toEqual(['nameLocked']);
    expect(teamIssues(locked, { ...same, arena: 'A2' })).toEqual([]); // arena and fan club stay free
  });

  it('reads the answer: saved, "request sent to the league admin", or the game text verbatim', () => {
    expect(readUpdate({ success: true }, false)).toEqual({ kind: 'ok' });
    expect(readUpdate({ success: true, infoMessage: 'The request is now sent to the league admin for approval.' }, true)).toEqual({ kind: 'requested', message: 'The request is now sent to the league admin for approval.' });
    // the game may put the sentence in a failure answer: it is still "sent", not an error
    expect(readUpdate({ success: false, errorMessage: 'The request is now sent to the league admin for approval.' }, true)).toEqual({ kind: 'requested', message: 'The request is now sent to the league admin for approval.' });
    expect(readUpdate({ success: false, errorMessage: 'Name taken.' }, true)).toEqual({ kind: 'error', message: 'Name taken.' });
    expect(readUpdate({ success: false }, false)).toEqual({ kind: 'error', message: '' });
  });

  it('admin inbox: only an answer with teamNameApplications counts; each application keeps the object as received', () => {
    expect(parseApplications({ isAdmin: false })).toBeNull();
    expect(parseApplications(null)).toBeNull();
    expect(parseApplications({ teamNameApplications: [] })).toEqual([]);
    const a = { id: 5, newTeamName: 'Harbor Rovers', accepted: false, oldTeamName: 'Rovers FC', teamName: 'Rovers FC', other: { deep: [1, 2] } };
    const apps = parseApplications({ teamNameApplications: [a, { nope: 1 }] }) as NonNullable<ReturnType<typeof parseApplications>>;
    expect(apps).toHaveLength(1); // an item without a new name is skipped
    expect(apps[0]).toMatchObject({ id: 5, newName: 'Harbor Rovers', currentName: 'Rovers FC', team: 'Rovers FC', accepted: false });
    expect(apps[0].raw).toEqual(a);
    expect(apps[0].raw).not.toBe(a); // a copy
  });

  it('the answer body is the application EXACTLY as received with only `accepted` set', () => {
    const a = { id: 5, newTeamName: 'Harbor Rovers', accepted: false, extra: { deep: [1] } };
    const [app] = parseApplications({ teamNameApplications: [a] }) as NonNullable<ReturnType<typeof parseApplications>>;
    expect(answerBody(app, true)).toEqual({ ...a, accepted: true });
    expect(answerBody(app, false)).toEqual({ ...a, accepted: false });
    expect(a.accepted).toBe(false); // the input is not mutated
  });
});

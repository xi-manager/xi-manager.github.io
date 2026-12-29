// Round 7c: pure helpers of the "get a team" flow (names, league filtering, search box, request bodies, answers, team-less screens).
import { describe, expect, it } from 'vitest';
import type { LeagueInfo, LeaguesModel } from '../api/types';
import {
  FRIENDS,
  INTERNATIONAL,
  MAX_TEAMS,
  NAME_MAX,
  TEAMLESS_PATHS,
  applyBody,
  canAddTeam,
  canChoose,
  checkName,
  checkPassword,
  createBody,
  friendLeagues,
  needsTeam,
  playLeagues,
  readCreated,
  readId,
  readNameCheck,
  searchQuery,
  shareText,
  teamsLeft,
} from './start';

const lg = (over: Partial<LeagueInfo> & { leagueId: number; name: string }): LeagueInfo => ({ totalNumberOfTeams: 10, numberOfActiveTeams: 10, aiTeams: 6, isPasswordProtected: false, xcoins: 0, ...over });
const model = (leagues: LeagueInfo[]): LeaguesModel => ({
  leagueGroups: [
    { description: { type: 2, available: true }, leagues },
    { description: { type: 0, available: false }, statusCode: 2 },
    { description: { type: 1, available: true }, leagues: [lg({ leagueId: 999, name: 'Official one' })] },
  ],
  defaultLeagueType: 0,
});

describe('checkName', () => {
  it('accepts 3 to 40 characters and sends the trimmed text', () => {
    expect(checkName('  Rovers FC  ')).toEqual({ value: 'Rovers FC', ok: true, issue: null });
    expect(checkName('abc').ok).toBe(true);
    expect(checkName('x'.repeat(NAME_MAX)).ok).toBe(true);
  });
  it('collapses runs of spaces', () => {
    expect(checkName('Rovers    United').value).toBe('Rovers United');
  });
  it('says what is wrong: empty, short, long, characters', () => {
    expect(checkName('').issue).toBe('empty');
    expect(checkName('    ').issue).toBe('empty');
    expect(checkName('ab').issue).toBe('short');
    expect(checkName(' a ').issue).toBe('short');
    expect(checkName('x'.repeat(NAME_MAX + 1)).issue).toBe('long');
    expect(checkName('bad\u0007name').issue).toBe('chars');
  });
  it('trailing spaces do not count against the 40 limit', () => {
    expect(checkName(`${'x'.repeat(NAME_MAX)}   `).ok).toBe(true);
  });
});

describe('checkPassword', () => {
  it('empty means none; up to 40 characters', () => {
    expect(checkPassword('')).toEqual({ ok: true, value: undefined });
    expect(checkPassword('secret')).toEqual({ ok: true, value: 'secret' });
    expect(checkPassword('p'.repeat(40)).ok).toBe(true);
    expect(checkPassword('p'.repeat(41)).ok).toBe(false);
  });
});

describe('playLeagues', () => {
  it('lists only the international group (type 2); official and friends are ignored', () => {
    const out = playLeagues(model([lg({ leagueId: 1, name: 'A' })]));
    expect(out.map((l) => l.id)).toEqual([1]);
  });
  it('a league that costs X-Coins is blocked and never chosen', () => {
    const [paid] = playLeagues(model([lg({ leagueId: 5, name: 'Gold', xcoins: 20 })]));
    expect(paid.blocked).toBe('xcoins');
    expect(canChoose(paid)).toBe(false);
  });
  it('a league with no AI team is blocked as full; a missing aiTeams field is not', () => {
    const out = playLeagues(model([lg({ leagueId: 1, name: 'Full', aiTeams: 0 }), lg({ leagueId: 2, name: 'Unknown', aiTeams: undefined })]));
    expect(out.find((l) => l.id === 1)?.blocked).toBe('full');
    expect(out.find((l) => l.id === 2)?.blocked).toBeNull();
  });
  it('flags the password lock', () => {
    const out = playLeagues(model([lg({ leagueId: 1, name: 'Locked', isPasswordProtected: true }), lg({ leagueId: 2, name: 'Open' })]));
    expect(out.find((l) => l.id === 1)?.locked).toBe(true);
    expect(out.find((l) => l.id === 2)?.locked).toBe(false);
  });
  it('usable leagues come first (most AI teams first), blocked ones last', () => {
    const out = playLeagues(model([lg({ leagueId: 1, name: 'Paid', xcoins: 5, aiTeams: 9 }), lg({ leagueId: 2, name: 'Few', aiTeams: 1 }), lg({ leagueId: 3, name: 'Many', aiTeams: 8 })]));
    expect(out.map((l) => l.id)).toEqual([3, 2, 1]);
  });
  it('is tolerant: junk in, empty list out', () => {
    expect(playLeagues(null)).toEqual([]);
    expect(playLeagues({ leagueGroups: [] })).toEqual([]);
    expect(playLeagues({ leagueGroups: [{ description: { type: 2, available: false }, leagues: [lg({ leagueId: 1, name: 'A' })] }] })).toEqual([]);
    expect(playLeagues(model([lg({ leagueId: 0, name: 'No id' }), lg({ leagueId: 4, name: '  ' })]))).toEqual([]);
  });
});

describe('friendLeagues (searchLeague)', () => {
  it('keeps owner and lock; does not need AI teams; X-Coins leagues are blocked and listed last', () => {
    const out = friendLeagues({ leagues: [lg({ leagueId: 1, name: 'Vip', owner: 'vip', xcoins: 10, aiTeams: 0 }), lg({ leagueId: 2, name: 'Mine', owner: 'rovers', aiTeams: 0, isPasswordProtected: true })], count: 2 });
    expect(out.map((l) => l.id)).toEqual([2, 1]);
    expect(out[0]).toMatchObject({ owner: 'rovers', locked: true, blocked: null });
    expect(out[1].blocked).toBe('xcoins');
  });
  it('no result is an empty list', () => {
    expect(friendLeagues({ leagues: [], count: 0 })).toEqual([]);
    expect(friendLeagues(undefined)).toEqual([]);
  });
});

describe('searchQuery', () => {
  it('only digits = the id search', () => {
    expect(searchQuery('1000005')).toEqual({ ok: true, kind: 'id', body: { id: 1000005 } });
    expect(searchQuery('  1000005 ')).toEqual({ ok: true, kind: 'id', body: { id: 1000005 } });
  });
  it('anything else = a name search with exactly one key', () => {
    const q = searchQuery('  Amigos  do Rovers ');
    expect(q).toEqual({ ok: true, kind: 'name', body: { name: 'Amigos do Rovers' } });
    if (q.ok) expect(Object.keys(q.body)).toHaveLength(1);
    expect(searchQuery('46 3')).toMatchObject({ kind: 'name' });
  });
  it('refuses empty, 1 character, too long, zero id and control characters', () => {
    expect(searchQuery('')).toEqual({ ok: false, issue: 'short' });
    expect(searchQuery('a')).toEqual({ ok: false, issue: 'short' });
    expect(searchQuery('x'.repeat(41))).toEqual({ ok: false, issue: 'long' });
    expect(searchQuery('0')).toEqual({ ok: false, issue: 'chars' });
    expect(searchQuery('12345678901234')).toEqual({ ok: false, issue: 'chars' });
    expect(searchQuery('bad\u0007')).toEqual({ ok: false, issue: 'chars' });
  });
});

describe('request bodies', () => {
  it('applyBody carries exactly name, leagueId and leagueType (+ password only when given)', () => {
    expect(applyBody('Rovers FC', 300001)).toEqual({ name: 'Rovers FC', leagueId: 300001, leagueType: INTERNATIONAL });
    expect(applyBody('Rovers FC', 7, 'pw', FRIENDS)).toEqual({ name: 'Rovers FC', leagueId: 7, leagueType: 0, password: 'pw' });
    expect(Object.keys(applyBody('Rovers FC', 7, '')).sort()).toEqual(['leagueId', 'leagueType', 'name']);
    expect('teamId' in applyBody('x1y', 1)).toBe(false);
  });
  it('createBody carries leagueName, name and an optional password', () => {
    expect(createBody('My league', 'My team')).toEqual({ leagueName: 'My league', name: 'My team' });
    expect(createBody('My league', 'My team', 'pw')).toEqual({ leagueName: 'My league', name: 'My team', password: 'pw' });
  });
});

describe('answers of the game', () => {
  it('readId reads the id as a string or a number', () => {
    expect(readId('1000001')).toBe(1000001);
    expect(readId(1000005)).toBe(1000005);
    expect(readId('abc')).toBeNull();
    expect(readId(0)).toBeNull();
    expect(readId(undefined)).toBeNull();
  });
  it('readCreated: success with a team id (string like the real game)', () => {
    expect(readCreated({ success: true, resultObjects: { teamId: '1000001' } })).toEqual({ kind: 'ok', created: { teamId: 1000001, leagueId: null } });
    expect(readCreated({ success: true, resultObjects: { teamId: '1000002', leagueId: 1000005 } })).toEqual({ kind: 'ok', created: { teamId: 1000002, leagueId: 1000005 } });
  });
  it('readCreated: the game text on failure; success without a team id is a failure too', () => {
    expect(readCreated({ success: false, errorMessage: 'Wrong password' })).toEqual({ kind: 'fail', message: 'Wrong password' });
    expect(readCreated({ success: true })).toMatchObject({ kind: 'fail' });
    expect(readCreated(null)).toMatchObject({ kind: 'fail' });
  });
  it('readNameCheck', () => {
    expect(readNameCheck({ success: true })).toEqual({ ok: true, message: '' });
    expect(readNameCheck({ success: false, errorMessage: 'Taken' })).toEqual({ ok: false, message: 'Taken' });
  });
  it('shareText holds the name and the id', () => {
    expect(shareText('My league', 1000005)).toBe('My league (ID 1000005)');
    expect(shareText('My league', null)).toBe('My league');
  });
});

describe('team limit and team-less screens', () => {
  it('3 teams at most', () => {
    expect(MAX_TEAMS).toBe(3);
    expect([0, 1, 2].every(canAddTeam)).toBe(true);
    expect(canAddTeam(3)).toBe(false);
    expect(teamsLeft(1)).toBe(2);
    expect(teamsLeft(5)).toBe(0);
  });
  it('needsTeam: only the team-less screens work without a team', () => {
    for (const p of TEAMLESS_PATHS) expect(needsTeam(p, 0)).toBe(false);
    expect(needsTeam('/squad', 0)).toBe(true);
    expect(needsTeam('/market/watchlist', 0)).toBe(true);
    expect(needsTeam('/start/', 0)).toBe(false);
    expect(needsTeam('/squad', 1)).toBe(false);
    expect(needsTeam('/squad', 0, 'the game did not answer')).toBe(false); // a game error is not "no team"
  });
});

// Round 7c: the in-memory mock of the "get a team" calls (listLeagues, checkLeagueName, applyTeam, createLeague, searchLeague).
// They must behave like the verified real ones, so the whole flow also works with VITE_MOCK=1.
import { describe, expect, it } from 'vitest';
import { ApiError } from './http';
import { MOCK_LEAGUE_PASSWORD, createMockApi } from './mock';

const fresh = (noTeams = true) => createMockApi({ latency: 0, authenticated: true, noTeams });

describe('mock: account without a team', () => {
  it('the session is authenticated with an empty team list and no active team', async () => {
    const s = await fresh().session();
    expect(s.authenticated).toBe(true);
    expect(s.teams).toEqual([]);
    expect(s.activeTeamId).toBeUndefined();
  });
  it('an account that has teams is unchanged', async () => {
    const s = await fresh(false).session();
    expect(s.teams).toHaveLength(2);
    expect(s.activeTeamId).toBe(s.teams[0].id);
  });
});

describe('mock: leagues', () => {
  it('lists the international group with a protected league and a paid one, like the real shape', async () => {
    const m = await fresh().leagues();
    const group = m.leagueGroups.find((g) => g.description.type === 2);
    expect(group?.description.available).toBe(true);
    expect(group?.leagues?.some((l) => l.isPasswordProtected)).toBe(true);
    expect(group?.leagues?.some((l) => (l.xcoins ?? 0) > 0)).toBe(true);
    expect(m.leagueGroups.find((g) => g.description.type === 0)?.description.available).toBe(false);
  });
  it('needs a login, not a team', async () => {
    await expect(createMockApi({ latency: 0, authenticated: false }).leagues()).rejects.toBeInstanceOf(ApiError);
  });
});

describe('mock: checkLeagueName', () => {
  it('is validation only: accepts a free name, answers the game text for a taken one', async () => {
    const api = fresh();
    expect(await api.checkLeagueName('Brand new league')).toEqual({ success: true });
    const taken = await api.checkLeagueName('Zupra League 71');
    expect(taken.success).toBe(false);
    expect(taken.errorMessage).toBeTruthy();
    expect((await api.session()).teams).toHaveLength(0); // nothing was created
  });
  it('refuses a body the BFF would refuse (400)', async () => {
    await expect(fresh().checkLeagueName('ab')).rejects.toMatchObject({ status: 400 });
  });
  it('is capped at 30 per day (429)', async () => {
    const api = fresh();
    for (let i = 0; i < 30; i++) await api.checkLeagueName(`League number ${i}`);
    await expect(api.checkLeagueName('One too many')).rejects.toMatchObject({ status: 429 });
  });
});

describe('mock: applyTeam (play now, leagueType 2)', () => {
  it('creates a team in the session, answers the id as a string, and setTeam makes it active', async () => {
    const api = fresh();
    const res = await api.applyTeam({ name: 'Harbor Rovers', leagueId: 300001, leagueType: 2 });
    expect(res.success).toBe(true);
    const id = (res.resultObjects as { teamId: string }).teamId;
    expect(typeof id).toBe('string');
    const s = await api.session();
    expect(s.teams).toHaveLength(1);
    expect(s.teams[0]).toMatchObject({ id: Number(id), name: 'Harbor Rovers', leagueId: 300001, leagueName: 'Zupra League 71' });
    expect((await api.setTeam(Number(id))).activeTeamId).toBe(Number(id));
    expect((await api.squad()).team.name).toBe('Harbor Rovers'); // the whole app works on the new team
  });
  it('a protected league needs its password', async () => {
    const api = fresh();
    const bad = await api.applyTeam({ name: 'Locked FC', leagueId: 366542, leagueType: 2 });
    expect(bad.success).toBe(false);
    expect((await api.session()).teams).toHaveLength(0);
    const ok = await api.applyTeam({ name: 'Locked FC', leagueId: 366542, leagueType: 2, password: MOCK_LEAGUE_PASSWORD });
    expect(ok.success).toBe(true);
  });
  it('a league that costs X-Coins is refused', async () => {
    const res = await fresh().applyTeam({ name: 'Gold FC', leagueId: 366543, leagueType: 2 });
    expect(res.success).toBe(false);
  });
  it('an unknown league is refused with the game text', async () => {
    const res = await fresh().applyTeam({ name: 'Nowhere FC', leagueId: 1, leagueType: 2 });
    expect(res.success).toBe(false);
    expect(res.errorMessage).toBeTruthy();
  });
  it('refuses bodies the BFF would refuse: short name, extra field, wrong type (400)', async () => {
    const api = fresh();
    await expect(api.applyTeam({ name: 'ab', leagueId: 300001, leagueType: 2 })).rejects.toMatchObject({ status: 400 });
    await expect(api.applyTeam({ name: 'Fine name', leagueId: 300001, leagueType: 2, teamId: 5 } as never)).rejects.toMatchObject({ status: 400 });
    await expect(api.applyTeam({ name: 'Fine name', leagueId: 300001, leagueType: 1 } as never)).rejects.toMatchObject({ status: 400 });
  });
  it('an account holds 3 teams at most', async () => {
    const api = createMockApi({ latency: 0, authenticated: true }); // starts with 2
    expect((await api.applyTeam({ name: 'Third team', leagueId: 300001, leagueType: 2 })).success).toBe(true);
    const fourth = await api.applyTeam({ name: 'Fourth team', leagueId: 300001, leagueType: 2 });
    expect(fourth.success).toBe(false);
    expect((await api.session()).teams).toHaveLength(3);
  });
  it('the module-level demo teams are not touched (a new mock starts clean)', async () => {
    await fresh().applyTeam({ name: 'Leak check', leagueId: 300001, leagueType: 2 });
    expect((await createMockApi({ latency: 0, authenticated: true }).session()).teams).toHaveLength(2);
  });
});

describe('mock: createLeague', () => {
  it('creates a private league and the team; answers teamId (string) and leagueId', async () => {
    const api = fresh();
    const res = await api.createLeague({ leagueName: 'Friends league', name: 'Owner FC' });
    expect(res.success).toBe(true);
    const ro = res.resultObjects as { teamId: string; leagueId: number };
    expect(typeof ro.teamId).toBe('string');
    expect(Number.isInteger(ro.leagueId)).toBe(true);
    const s = await api.session();
    expect(s.teams[0]).toMatchObject({ name: 'Owner FC', leagueName: 'Friends league', leagueId: ro.leagueId });
    expect((await api.checkLeagueName('Friends league')).success).toBe(false); // the name is taken now
  });
  it('refuses a taken league name with the game text, creates nothing', async () => {
    const res = await fresh().createLeague({ leagueName: 'Zupra League 71', name: 'Owner FC' });
    expect(res.success).toBe(false);
    expect(res.errorMessage).toBeTruthy();
  });
  it('is capped at 2 per day (429) and by the 3-team limit', async () => {
    const api = fresh();
    await api.createLeague({ leagueName: 'League one', name: 'Team one' });
    await api.createLeague({ leagueName: 'League two', name: 'Team two' });
    await expect(api.createLeague({ leagueName: 'League three', name: 'Team three' })).rejects.toMatchObject({ status: 429 });
  });
  it('refuses a malformed body (400)', async () => {
    await expect(fresh().createLeague({ leagueName: 'x', name: 'Fine name' })).rejects.toMatchObject({ status: 400 });
  });
});

describe('mock: applyTeam of an official league (leagueType 1, no leagueId)', () => {
  it('hands over a team at once; a leagueId or password with type 1 is a 400', async () => {
    const api = fresh();
    const res = await api.applyTeam({ name: 'Official FC', leagueType: 1 });
    expect(res.success).toBe(true);
    await expect(api.applyTeam({ name: 'Official FC', leagueType: 1, leagueId: 5 } as never)).rejects.toMatchObject({ status: 400 });
    await expect(api.applyTeam({ name: 'Official FC', leagueType: 1, password: 'x' } as never)).rejects.toMatchObject({ status: 400 });
  });
});

describe('mock: searchLeague and applyTeam of a friend (leagueType 0)', () => {
  it('finds a league by id or by (part of) the name; exactly one key is required', async () => {
    const api = fresh();
    expect((await api.searchLeague({ id: 463501 })).leagues.map((l) => l.name)).toEqual(['Amigos do Rovers']);
    expect((await api.searchLeague({ name: 'amigos' })).leagues.length).toBeGreaterThanOrEqual(2);
    expect((await api.searchLeague({ name: 'does not exist' })).leagues).toEqual([]);
    await expect(api.searchLeague({ id: 1, name: 'both' } as never)).rejects.toMatchObject({ status: 400 });
    await expect(api.searchLeague({} as never)).rejects.toMatchObject({ status: 400 });
    await expect(api.searchLeague({ name: 'x' })).rejects.toMatchObject({ status: 400 });
  });
  it('has one open league, one with a password and one that costs X-Coins', async () => {
    const found = (await fresh().searchLeague({ name: 'amigos' })).leagues;
    expect(found.some((l) => !l.isPasswordProtected && (l.xcoins ?? 0) === 0)).toBe(true);
    expect((await fresh().searchLeague({ id: 463502 })).leagues[0].isPasswordProtected).toBe(true);
    expect((await fresh().searchLeague({ id: 463503 })).leagues[0].xcoins).toBeGreaterThan(0);
  });
  it('joins the open league with type 0, the protected one only with its password, never the paid one', async () => {
    const api = fresh();
    expect((await api.applyTeam({ name: 'Guest FC', leagueId: 463501, leagueType: 0 })).success).toBe(true);
    expect((await api.applyTeam({ name: 'Guest B', leagueId: 463502, leagueType: 0 })).success).toBe(false);
    expect((await api.applyTeam({ name: 'Guest B', leagueId: 463502, leagueType: 0, password: MOCK_LEAGUE_PASSWORD })).success).toBe(true);
    expect((await api.applyTeam({ name: 'Guest C', leagueId: 463503, leagueType: 0 })).success).toBe(false);
    expect((await api.session()).teams.map((t) => t.name)).toEqual(['Guest FC', 'Guest B']);
  });
  it('a friend league id is not a public league: type 2 does not find it', async () => {
    expect((await fresh().applyTeam({ name: 'Wrong kind', leagueId: 463501, leagueType: 2 })).success).toBe(false);
  });
});

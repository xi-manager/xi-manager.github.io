import { describe, expect, it } from 'vitest';
import { DEFAULT_FILTER } from '../screens/Market';
import { createMockApi, nextKickoff, buildFixture } from './mock';
import { ApiError } from './http';
import type { PlayerProfile } from './types';

const mk = () => createMockApi({ latency: 0, authenticated: true });

describe('mock client', () => {
  it('requires login for data calls and exposes the teams after login', async () => {
    const api = createMockApi({ latency: 0, authenticated: false });
    expect((await api.session()).authenticated).toBe(false);
    await expect(api.squad()).rejects.toBeInstanceOf(ApiError);
    await expect(api.login('', '')).rejects.toBeInstanceOf(ApiError);
    const s = await api.login('someone', 'secret');
    expect(s.authenticated).toBe(true);
    expect(s.teams.length).toBeGreaterThanOrEqual(2);
    expect((await api.logout()).authenticated).toBe(false);
  });

  it('switches the active team (empty league on the second team)', async () => {
    const api = mk();
    const s = await api.session();
    const other = s.teams.find((t) => t.id !== s.activeTeamId)?.id as number;
    await api.setTeam(other);
    expect((await api.session()).activeTeamId).toBe(other);
    expect((await api.fixture()).rounds).toEqual([]);
    expect((await api.myLastGames()).games).toEqual([]);
    await expect(api.setTeam(1)).rejects.toBeInstanceOf(ApiError);
  });

  it('squad round trip persists the edited model', async () => {
    const api = mk();
    const squad = await api.squad();
    expect(squad.playerList).toHaveLength(13);
    squad.playerList[1].lineupPosition = { id: 5, fullName: 'Reserve', shortName: 'R' };
    expect((await api.updateSquad(squad)).success).toBe(true);
    expect((await api.squad()).playerList[1].lineupPosition.id).toBe(5);
  });

  it('refuses to sell below 13 players with the real upstream message, and reserves bids from the balance', async () => {
    const api = mk();
    const squad = await api.squad();
    const sell = await api.sellPlayer(squad.playerList[0].playerId, 1000);
    expect(sell).toEqual({ success: false, errorMessage: 'You are not allowed to have less than 13 players in your squad!' });

    const before = await api.economy();
    const market = await api.transferList({ ...DEFAULT_FILTER });
    const item = market.playerList[0];
    expect((await api.placeBid(item.transferId, item.price)).success).toBe(true);
    const after = await api.economy();
    expect(after.balance).toBe(before.balance - item.price);
    expect(after.bids).toBe(before.bids + item.price);
    // GET bids has the real shape (confirmed): bidsList + playersForSaleList
    const bids = (await api.bids()) as { bidsList: { transferId: number; price: number }[]; playersForSaleList: unknown[] };
    expect(bids.bidsList.map((b) => b.transferId)).toContain(item.transferId);
    expect(bids.bidsList.find((b) => b.transferId === item.transferId)?.price).toBe(item.price);
    expect(bids.playersForSaleList).toEqual([]);
  });

  it('filters and orders the market like the upstream filter body', async () => {
    const api = mk();
    const gks = await api.transferList({ ...DEFAULT_FILTER, position: { id: 1 } });
    expect(gks.playerList.length).toBeGreaterThan(0);
    expect(gks.playerList.every((p) => p.prefPlayPosition.id === 1)).toBe(true);
    const bySkill = await api.transferList({ ...DEFAULT_FILTER, orderBy: 2, orderByDescending: true });
    const skills = bySkill.playerList.map((p) => p.skill);
    expect(skills).toEqual([...skills].sort((a, b) => b - a));
    const cheap = await api.transferList({ ...DEFAULT_FILTER, maxPrice: 100000 });
    expect(cheap.playerList.every((p) => p.price <= 100000)).toBe(true);
  });

  it('serves the real report for game 20000001 and 404 for others', async () => {
    const api = mk();
    const r = await api.gameFull(20000001);
    expect(r.game.awayTeamScore.FulltimeScore).toBe(2);
    const l = await api.gameLineups(20000001);
    expect(l.homeLineup.players.length).toBeGreaterThan(11);
    await expect(api.gameFull(1)).rejects.toMatchObject({ status: 404 });
  });

  it('player profile: the squad player overlaid on the profile template; sellable unless already listed', async () => {
    const api = mk();
    const squad = await api.squad();
    const meydan = squad.playerList.find((p) => p.playerId === 16960749);
    const prof = (await api.playerProfile(16960749)) as PlayerProfile;
    expect(prof.name.fullName).toBe(meydan?.name.fullName);
    expect(prof.specialSkills).toEqual(meydan?.specialSkills);
    expect(prof.transferStatus?.success).toBe(true);
    expect(prof.minSellPrice).toBe(40000);
    await expect(api.playerProfile(1)).rejects.toMatchObject({ status: 404 });
    const stats = (await api.playerLeagueStats(16960749)) as { seasons: unknown[] };
    expect(stats.seasons).toHaveLength(6);
  });

  it('shirt numbers: the free list never contains a number in use; changeShirtNumber takes the whole profile', async () => {
    const api = mk();
    const free = await api.shirtNumbers();
    expect(free[0]).toBe(3);
    expect(free.at(-1)).toBe(99);
    const prof = (await api.playerProfile(16960749)) as PlayerProfile;
    expect((await api.changeShirtNumber({ ...prof, shirtNumber: 9 })).success).toBe(true);
    expect((await api.squad()).playerList.find((p) => p.playerId === 16960749)?.shirtNumber).toBe(9);
    expect(await api.shirtNumbers()).not.toContain(9);
    const other = (await api.playerProfile(16762511)) as PlayerProfile;
    expect(await api.changeShirtNumber({ ...other, shirtNumber: 9 })).toEqual({ success: false, errorMessage: 'Mock: that shirt number is taken' });
  });

  it('opponent data: teamSquad, compareTeams (my team = team1); staff-gated endpoints serve real shapes while the trials are hired', async () => {
    const api = mk();
    expect((await api.teamSquad(1000006)).playerList).toHaveLength(13);
    const c = await api.compareTeams(1000001, 1000006);
    expect(c.team1.id).toBe(1000001);
    expect(c.pastMeetings).toHaveLength(12);
    const other = await api.compareTeams(1000001, 1325001);
    expect(other.team2.id).toBe(1325001);
    expect(other.pastMeetings).toEqual([]);
    expect(await api.lastFive(1000006)).toMatchObject({ team: { id: 1000006 } });
    expect(await api.teamStats(1000001)).toMatchObject({ winProcent: 38 });
    expect(await api.playerForm(16960749)).toMatchObject({ formList: [18, 18, 18, 16, 14, 15] });
    expect(await api.leaguePlayerStats(1)).toEqual({ entries: [], winAmount: 0 });
    await expect(api.leagueStats(9)).rejects.toMatchObject({ status: 404 });
  });

  it('staff: only the cost-0 period can be hired (anything else is refused like the BFF does)', async () => {
    const api = mk();
    const list = (await api.staffList()) as { staff: { id: number; hired: boolean }[] };
    expect(list.staff.map((s) => s.hired)).toEqual([true, true, true]);
    await expect(api.hireStaff({ id: 2, name: 'Mock Staff', period: 30 })).rejects.toMatchObject({ status: 403 });
    expect((await api.hireStaff({ id: 2, name: 'Mock Staff', period: 12 })).success).toBe(true);
  });

  it('builds a double round robin starting at the next 20:00', () => {
    const now = new Date('2026-12-29T22:00:00');
    const k = nextKickoff(now);
    expect(k.getHours()).toBe(20);
    expect(k.getTime()).toBeGreaterThan(now.getTime());
    const fx = buildFixture(now);
    expect(fx.rounds).toHaveLength(18);
    expect(fx.rounds.every((r) => r.games.length === 5)).toBe(true);
    // every team plays exactly once per round
    for (const r of fx.rounds) {
      const ids = r.games.flatMap((g) => [g.homeTeam.id, g.awayTeam.id]);
      expect(new Set(ids).size).toBe(10);
    }
  });
});

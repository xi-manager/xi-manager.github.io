// Round 6d calls of the mock: sponsor collect, training, team editor, admin inbox. Behaviour copied from the verified real answers.
import { describe, expect, it } from 'vitest';
import { createMockApi } from './mock';
import { parseSponsor } from '../domain/sponsor';
import { answerBody, parseApplications, parseTeamInfo, updateBody } from '../domain/teamEditor';

const mk = () => createMockApi({ latency: 0, authenticated: true });

describe('mock round 6d', () => {
  it('sponsor: the first collection moves the pot to the funds, the second is refused with the next date', async () => {
    const api = mk();
    const before = (await api.economy()).balance;
    const s = parseSponsor(await api.checkSponsorActivity());
    expect(s?.econ).toBeGreaterThan(0);
    const raw = await api.checkSponsorActivity();
    expect(await api.sponsorActivity(raw as Record<string, unknown>)).toEqual({ success: true });
    expect((await api.economy()).balance).toBe(before + (s?.econ ?? 0));
    expect(parseSponsor(await api.checkSponsorActivity())?.econ).toBe(0);
    const again = await api.sponsorActivity({});
    expect(again.success).toBe(false);
    expect(again.infoMessage).toBe('Next activity [DATE]');
    expect(typeof (again.resultObjects as { DATE: string }).DATE).toBe('string');
  });

  it('training: a JSON array of own players costs 25 000 each and answers with the boost date', async () => {
    const api = mk();
    const squad = await api.squad();
    expect(squad.trainingCost).toBe(25000);
    expect(squad.trainingDuration).toBe(20);
    const before = (await api.economy()).balance;
    const res = await api.trainPlayer([16762508]);
    expect(res.success).toBe(true);
    expect(new Date((res.resultObjects as { boostDate: string }).boostDate).getTime()).toBeGreaterThan(Date.now());
    expect((await api.economy()).balance).toBe(before - 25000);
    expect((await api.trainPlayer([1])).success).toBe(false); // not in my squad
    expect((await api.trainPlayer([])).success).toBe(false);
  });

  it('team editor: arena and fan club apply at once; a new name becomes a request until the admin answers', async () => {
    const api = mk();
    const info = parseTeamInfo(await api.editTeam());
    expect(info?.nameChangeAllowed).toBe(true);
    expect((await api.updateTeam({ name: info?.name ?? '', arena: 'Fresh Arena', fanclub: 'Fresh Fans' })).success).toBe(true);
    expect(parseTeamInfo(await api.editTeam())).toMatchObject({ name: info?.name, arena: 'Fresh Arena', fanclub: 'Fresh Fans', nameChangeAllowed: true });
    const req = await api.updateTeam(updateBody({ name: 'Brand New FC', arena: 'Fresh Arena', fanclub: 'Fresh Fans' }));
    expect(req).toEqual({ success: true, infoMessage: 'The request is now sent to the league admin for approval.' });
    const after = parseTeamInfo(await api.editTeam());
    expect(after?.name).toBe(info?.name); // not renamed
    expect(after?.nameChangeAllowed).toBe(false);
    expect((await api.updateTeam({ name: 'Another', arena: 'Fresh Arena', fanclub: 'Fresh Fans' })).success).toBe(false);
  });

  it('admin inbox: only in the league the owner administers; approving applies the name', async () => {
    const api = mk();
    expect(parseApplications(await api.leagueAdmin(0))).toBeNull(); // public league: not the admin
    const session = await api.session();
    const mine = session.teams.find((t) => t.leagueName === 'Rovers Test League')?.id as number;
    await api.setTeam(mine);
    expect(parseApplications(await api.leagueAdmin(0))).toEqual([]);
    const info = parseTeamInfo(await api.editTeam());
    await api.updateTeam({ name: 'Harbor Rovers', arena: info?.arena ?? 'A', fanclub: info?.fanclub ?? 'F' });
    const apps = parseApplications(await api.leagueAdmin(0)) ?? [];
    expect(apps).toHaveLength(1);
    expect(apps[0].newName).toBe('Harbor Rovers');
    expect((await api.answerTeamNameChange(answerBody(apps[0], true))).success).toBe(true);
    expect(parseApplications(await api.leagueAdmin(0))).toEqual([]);
    expect(parseTeamInfo(await api.editTeam())).toMatchObject({ name: 'Harbor Rovers', nameChangeAllowed: true });
  });
});

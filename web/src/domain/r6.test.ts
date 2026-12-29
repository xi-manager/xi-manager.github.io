// Round 6 domain logic with the real-shape fixtures: substitutions, finances, sponsor, feeds, cup, history, youth, press, match panels, positions.
import { describe, expect, it } from 'vitest';
import substitutionsFx from '../../fixtures/substitutions.json';
import economyFx from '../../fixtures/economy.json';
import sponsorFx from '../../fixtures/sponsor.json';
import leagueLogFx from '../../fixtures/leagueLog.json';
import teamLogFx from '../../fixtures/teamLog.json';
import teamMenuFx from '../../fixtures/teamMenuItems.json';
import cupFx from '../../fixtures/cup.json';
import historyFx from '../../fixtures/transferHistory.json';
import youthFx from '../../fixtures/youth.json';
import pressFx from '../../fixtures/pressList.json';
import gameFullFx from '../../fixtures/gameFull.json';
import type { GameFull, Round } from '../api/types';
import { dailyBalance, dayKey, filterByType, groupByDay, netChange, normaliseEvents, reconstructBalance, totalsByType } from './finance';
import { fillPlaceholders, groupFeed, leagueKind, parseLog, parseNotificationCounts, piecesText, priceOf, readNotificationsBody, totalNotifications, READ_NOTIFICATIONS_VERIFIED } from './feed';
import { parseCup } from './cup';
import { byMonth, pageSlice, parseDirect, parseHistory, summarise, type HistoryData } from './history';
import { PROMOTE_COST, parseYouth, promoteBlock, promoteBody, saveYouthBody } from './youth';
import { KUDOS_VERIFIED, PRESS_COMMENT_VERIFIED, PRESS_WRITE_VERIFIED, collapseRuns, excerpt, paragraphs, parsePress } from './press';
import { SPONSOR_WRITE_VERIFIED, canCollect, collectState, parseSponsor, readCollect, sponsorBody } from './sponsor';
import { COND_VERIFIED, COND_TYPES, SUB_MINUTES, editOf, parseSubs, sameEdit, sortSubs, subsBody, validateAll, validateSub, benchPlayers, xiPlayers, type PlannedSub } from './subs';
import { formationFromLineup, goalKind, goalKinds, manOfTheMatch, possessionSeries, refereeOf, shotCounts, tacticsOf, teamLineup } from './matchPanels';
import { positionsByRound } from './positions';
import { TODO, todoByGroup } from './todo';
import { ALL_ITEMS, HUB, PLACEHOLDERS, UNAVAILABLE } from './nav';

const clone = <T,>(x: T): T => structuredClone(x);

describe('substitutions', () => {
  const model = () => parseSubs(clone(substitutionsFx)) as NonNullable<ReturnType<typeof parseSubs>>;

  it('parses the real shape: the XI, the bench and no placeholder players', () => {
    const m = model();
    expect(m.gameId).toBe(24348500);
    expect(m.subs).toEqual([]);
    expect(m.automaticSubs).toBe(false);
    expect(m.subSlighltyInjured).toBe(false); // upstream spelling kept
    expect(xiPlayers(m)).toHaveLength(11);
    expect(benchPlayers(m).map((p) => p.playerId)).toEqual([9012, 9013, 9014, 9015]);
    expect(parseSubs({ gameId: 1 })).toBeNull();
    expect(parseSubs(null)).toBeNull();
  });

  it('validation: out must be in the XI, in must be on the bench, no player twice', () => {
    const m = model();
    const ok: PlannedSub = { minute: 60, playerOutId: 9010, playerInId: 9015, type: 0 };
    expect(validateSub(ok, [], m)).toEqual([]);
    expect(validateSub({ ...ok, playerOutId: 9012 }, [], m)).toContain('outNotInXI'); // bench player going out
    expect(validateSub({ ...ok, playerInId: 9001 }, [], m)).toContain('inNotOnBench'); // XI player coming in
    expect(validateSub({ ...ok, playerInId: 9016 }, [], m)).toContain('inNotOnBench'); // not in the squad list (out of lineup)
    expect(validateSub({ ...ok, playerOutId: 9015 }, [], m)).toContain('samePlayer');
    expect(validateSub({ ...ok, minute: 62 }, [], m)).toContain('minute');
    expect(validateSub({ ...ok, type: 9 }, [], m)).toContain('condition');
    expect(validateSub({ ...ok, playerOutId: 0 }, [], m)).toEqual(['missing']);
    // used twice: the same player out again, or an incoming player used again
    const other: PlannedSub = { minute: 75, playerOutId: 9011, playerInId: 9014, type: 0 };
    expect(validateSub(ok, [other], m)).toEqual([]);
    expect(validateSub({ ...ok, playerOutId: 9011 }, [other], m)).toContain('usedTwice');
    expect(validateSub({ ...ok, playerInId: 9014 }, [other], m)).toContain('usedTwice');
    expect(validateAll([ok, other], m)).toEqual([[], []]);
    expect(validateAll([ok, { ...other, playerInId: 9015 }], m)[1]).toContain('usedTwice');
  });

  it('the eight original conditions are offered (index = type) and the minutes are 45..90 step 5', () => {
    expect([...COND_TYPES]).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(COND_VERIFIED).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(SUB_MINUTES).toEqual([45, 50, 55, 60, 65, 70, 75, 80, 85, 90]);
  });

  it('the POST body is the WHOLE model with only subs and the two flags changed, sorted by minute', () => {
    const m = model();
    const edit = editOf(m);
    edit.subs = [
      { minute: 75, playerOutId: 9011, playerInId: 9014, type: 0 },
      { minute: 60, playerOutId: 9010, playerInId: 9015, type: 0 },
    ];
    edit.automaticSubs = true;
    const body = subsBody(m, edit);
    expect(body.subs).toEqual([
      { minute: 60, playerInId: 9015, playerOutId: 9010, type: 0 },
      { minute: 75, playerInId: 9014, playerOutId: 9011, type: 0 },
    ]);
    expect(Object.keys(body.subs[0]).sort()).toEqual(['minute', 'playerInId', 'playerOutId', 'type']);
    expect(body.automaticSubs).toBe(true);
    expect(body.subSlighltyInjured).toBe(false);
    expect(body.gameId).toBe(m.gameId);
    expect(body.squad).toEqual(m.squad); // untouched
    expect(m.subs).toEqual([]); // the loaded model is not mutated
  });

  it('dirty detection ignores the order', () => {
    const m = model();
    const a = editOf(m);
    const b = editOf(m);
    expect(sameEdit(a, b)).toBe(true);
    a.subs = [
      { minute: 60, playerOutId: 9010, playerInId: 9015, type: 0 },
      { minute: 75, playerOutId: 9011, playerInId: 9014, type: 0 },
    ];
    b.subs = [...a.subs].reverse();
    expect(sameEdit(a, b)).toBe(true);
    b.subSlighltyInjured = true;
    expect(sameEdit(a, b)).toBe(false);
    expect(sortSubs(b.subs)[0].minute).toBe(60);
  });
});

describe('finances', () => {
  const events = normaliseEvents(economyFx.events);

  it('events are normalised newest first', () => {
    expect(events).toHaveLength(7);
    expect(events[0].transDate.startsWith('2026-12-27')).toBe(true);
    expect(events[events.length - 1].transTypeId).toBe(4);
    expect(normaliseEvents('nope')).toEqual([]);
  });

  it('reconstructs the balance backwards from the current balance', () => {
    const net = netChange(events);
    expect(net).toBe(2_025_000);
    const r = reconstructBalance(economyFx.balance, events);
    expect(r.opening).toBe(economyFx.balance - net);
    expect(r.points).toHaveLength(7);
    expect(r.points[r.points.length - 1].balance).toBe(economyFx.balance); // newest = current balance
    expect(r.points[0].balance).toBe(r.opening + r.points[0].delta); // oldest = opening + its own delta
    expect(r.points[0].delta).toBe(1_500_000);
    // every step differs from the previous one by the delta of the later event
    for (let i = 1; i < r.points.length; i++) expect(r.points[i].balance - r.points[i - 1].balance).toBe(r.points[i].delta);
    expect(reconstructBalance(100, []).points).toEqual([]);
    expect(reconstructBalance(100, []).opening).toBe(100);
  });

  it('daily balance: one value per day, the last one is the current balance', () => {
    const d = dailyBalance(economyFx.balance, events);
    expect(d).toHaveLength(4);
    expect(d[d.length - 1].balance).toBe(economyFx.balance);
    expect(d[0].day < d[1].day).toBe(true);
  });

  it('groups by day and by type, and filters', () => {
    const days = groupByDay(events);
    expect(days).toHaveLength(4);
    expect(days[0].events).toHaveLength(2);
    expect(days[0].income).toBe(300_000);
    expect(days[0].outcome).toBe(50_000);
    const totals = totalsByType(events);
    expect(totals.map((x) => x.typeId)).toEqual([4, 3, 6]); // biggest turnover first
    expect(totals.find((x) => x.typeId === 3)).toMatchObject({ count: 3, income: 900_000, outcome: 0 });
    expect(totals.find((x) => x.typeId === 6)).toMatchObject({ count: 3, income: 0, outcome: 375_000 });
    expect(filterByType(events, 6)).toHaveLength(3);
    expect(filterByType(events, null)).toHaveLength(7);
    expect(dayKey('not a date')).toBe('');
  });
});

describe('sponsor', () => {
  it('parses the real answer; the write is verified on the real game (round 6d)', () => {
    const s = parseSponsor(clone(sponsorFx)) as NonNullable<ReturnType<typeof parseSponsor>>;
    expect(s).toMatchObject({ econ: 450000, maxEcon: 450000, type: 2, gotStaff: false, success: true });
    expect(SPONSOR_WRITE_VERIFIED).toBe(true);
    expect(parseSponsor({ nope: 1 })).toBeNull();
  });

  it('waiting until nextDate, ready after; the button needs a pot or a passed date, and the game has the last word', () => {
    const s = parseSponsor(clone(sponsorFx)) as NonNullable<ReturnType<typeof parseSponsor>>;
    const before = new Date('2026-12-29T12:00:00+01:00').getTime();
    const after = new Date('2026-12-30T08:00:01+01:00').getTime();
    expect(collectState(s, before)).toBe('waiting');
    expect(collectState(s, after)).toBe('ready');
    expect(canCollect(s, before, true)).toBe(true); // before the date but the pot is not empty: try, the game answers with the next date
    expect(canCollect({ ...s, econ: 0 }, before, true)).toBe(false); // nothing in the pot and too early
    expect(canCollect({ ...s, econ: 0 }, after, true)).toBe(true); // the date has passed
    expect(canCollect(s, after, false)).toBe(false); // the flag can switch it off again
    expect(canCollect(s, after)).toBe(true); // default = SPONSOR_WRITE_VERIFIED = true
    expect(canCollect({ ...s, success: false }, after, true)).toBe(false);
  });

  it('reads the answer of the write: ok, "too early" with the next date (resultObjects.DATE), or the game text verbatim', () => {
    expect(readCollect({ success: true })).toEqual({ kind: 'ok' });
    expect(readCollect({ success: false, infoMessage: 'Next activity [DATE]', resultObjects: { DATE: '2026-12-30T08:00:00+01:00' } })).toEqual({ kind: 'early', date: '2026-12-30T08:00:00+01:00' });
    expect(readCollect({ success: false, errorMessage: 'Something else', resultObjects: {} })).toEqual({ kind: 'error', message: 'Something else' });
    expect(readCollect({ success: false, infoMessage: 'Next activity [DATE]', resultObjects: { DATE: 'not a date' } })).toEqual({ kind: 'error', message: 'Next activity [DATE]' });
  });

  it('the year-1 placeholder date is "unknown"; the body is the received model', () => {
    const s = parseSponsor({ ...clone(sponsorFx), nextDate: '0001-01-01T00:00:00+01:00' }) as NonNullable<ReturnType<typeof parseSponsor>>;
    expect(s.nextDate).toBe('');
    expect(collectState(s, Date.now())).toBe('unknown');
    expect(sponsorBody(sponsorFx)).toEqual(sponsorFx);
    expect(sponsorBody('x')).toBeNull();
  });
});

describe('league log and notifications', () => {
  it('parses the entries newest first and fills the placeholders', () => {
    const entries = parseLog(clone(leagueLogFx)) as NonNullable<ReturnType<typeof parseLog>>;
    expect(entries).toHaveLength(5);
    expect(entries[0].type).toBe(6);
    expect(leagueKind(entries[0].type)).toBe('manager');
    expect(piecesText(fillPlaceholders(entries[0].body, entries[0].refs))).toBe('Rovers United got a new manager in You');
    expect(leagueKind(7)).toBe('signing');
    expect(leagueKind(8)).toBe('departure');
    expect(leagueKind(99)).toBe('other');
    const refs = fillPlaceholders(entries[1].body, entries[1].refs).filter((p) => 'ref' in p);
    expect(refs).toHaveLength(1);
    expect(entries[1].player?.name.fullName).toBe('Jimi Lani');
    expect(parseLog({ nope: 1 })).toBeNull();
  });

  it('PRICE is a number or the game own word', () => {
    const entries = parseLog(clone(leagueLogFx)) as NonNullable<ReturnType<typeof parseLog>>;
    expect(priceOf(entries[1])).toEqual({ amount: 478000, word: null });
    expect(priceOf(entries[2])).toEqual({ amount: null, word: 'From youth academy' });
    expect(priceOf(entries[3])).toEqual({ amount: null, word: 'Sacked' });
    expect(priceOf(entries[0])).toEqual({ amount: null, word: null });
  });

  it('unknown placeholders stay as text; grouping keeps every entry', () => {
    expect(piecesText(fillPlaceholders('A [TEAM] and [OTHER]', { '[TEAM]': { key: '[TEAM]', kind: 'team', id: 1, value: 'X' } }))).toBe('A X and [OTHER]');
    const entries = parseLog(clone(leagueLogFx)) as NonNullable<ReturnType<typeof parseLog>>;
    expect(groupFeed(entries).flatMap((d) => d.entries)).toHaveLength(5);
  });

  it('team log of the market group keeps its text and [PLAYER1] reference', () => {
    const e = (parseLog(clone(teamLogFx['310'])) as NonNullable<ReturnType<typeof parseLog>>)[0];
    expect(e.read).toBe(false);
    expect(piecesText(fillPlaceholders(e.body, e.refs))).toContain('the player is Justino Norte.');
    expect(parseLog(clone(teamLogFx['500']))).toEqual([]);
  });

  it('counts come from teamMenuItems.notifications.entries; -1 and 0 are not groups; mark-as-read is on and its body is the bare integer', () => {
    const c = parseNotificationCounts(clone(teamMenuFx));
    expect(c).toEqual({ 200: 1, 310: 1 });
    expect(totalNotifications(c)).toBe(2);
    expect(parseNotificationCounts(null)).toEqual({});
    expect(READ_NOTIFICATIONS_VERIFIED).toBe(true);
    expect(readNotificationsBody(310)).toBe(310);
    expect(JSON.stringify(readNotificationsBody(500))).toBe('500');
    expect(() => readNotificationsBody(0)).toThrow();
    expect(() => readNotificationsBody(1.5)).toThrow();
  });
});

describe('cup', () => {
  it('the real empty model is "no cup"', () => {
    const c = parseCup(clone(cupFx)) as NonNullable<ReturnType<typeof parseCup>>;
    expect(c.empty).toBe(true);
    expect(c.startDate).toBe('');
    expect(parseCup(5)).toBeNull();
  });

  it('a cup with a round is not empty', () => {
    const game = { gameId: 5, date: '2027-01-02T20:00:00+01:00', played: false, homeTeam: { id: 1, name: 'A' }, awayTeam: { id: 2, name: 'B' } };
    const c = parseCup({ ...clone(cupFx), season: 3, noRounds: 4, noTeams: 16, startDate: '2027-01-01T00:00:00+01:00', round: { games: [game], type: 1, played: false, order: 1 }, twoLegs: true }) as NonNullable<ReturnType<typeof parseCup>>;
    expect(c.empty).toBe(false);
    expect(c.round.games).toHaveLength(1);
    expect(c.startDate).not.toBe('');
    expect(c.twoLegs).toBe(true);
  });
});

describe('transfer history', () => {
  it('parses the real shape: 6 gone, 4 bought, newest first', () => {
    const h = parseHistory(clone(historyFx)) as HistoryData;
    expect(h.gone).toHaveLength(6);
    expect(h.bought).toHaveLength(4);
    expect(h.gone[0].name.fullName).toBe('Müjdat Arican');
    expect(h.gone[0].skill).toBeUndefined(); // the game hides it for some players
    expect(h.bought[0].direction).toBe('in');
    expect(parseHistory({})).toBeNull();
  });

  it('free moves: totals are 0 and there is no best deal', () => {
    const s = summarise(parseHistory(clone(historyFx)) as HistoryData);
    expect(s).toMatchObject({ spent: 0, earned: 0, paidIn: 0, paidOut: 0, freeIn: 4, freeOut: 6, bestSale: null, bestBuy: null });
  });

  it('aggregates paid deals: totals, best sale, best buy (highest skill, cheaper on a tie) and the monthly buckets', () => {
    const base = (over: Record<string, unknown>) => ({ playerId: 1, transferId: 0, price: 0, specialSkills: [], transferType: 1, age: 20, prefPlayPosition: { id: 3, shortName: 'MF' }, name: { fullName: 'P' }, ...over });
    const h = parseHistory({
      boughtPlayerList: [
        base({ name: { fullName: 'Cheap' }, price: 100, skill: 5, deadline: '2026-10-15T12:00:00Z' }),
        base({ name: { fullName: 'Dear' }, price: 200, skill: 5, deadline: '2026-11-15T12:00:00Z' }),
        base({ name: { fullName: 'Free' }, price: 0, skill: 9, deadline: '2026-11-16T12:00:00Z' }),
      ],
      gonePlayerList: [
        base({ name: { fullName: 'Big' }, price: 500, deadline: '2026-11-17T12:00:00Z', transferType: 3 }),
        base({ name: { fullName: 'Small' }, price: 300, deadline: '2026-10-18T12:00:00Z', transferType: 3 }),
      ],
    }) as HistoryData;
    const s = summarise(h);
    expect(s.spent).toBe(300);
    expect(s.earned).toBe(800);
    expect(s.paidIn).toBe(2);
    expect(s.freeIn).toBe(1);
    expect(s.bestSale?.name.fullName).toBe('Big');
    expect(s.bestBuy?.name.fullName).toBe('Cheap');
    const m = byMonth(h);
    expect(m.map((x) => x.month)).toEqual(['2026-10', '2026-11']);
    expect(m[0]).toMatchObject({ inCount: 1, outCount: 1, spent: 100, earned: 300 });
    expect(m[1]).toMatchObject({ inCount: 2, outCount: 1, spent: 200, earned: 500 });
  });

  it('pages of 30 and the direct lists of GET bids', () => {
    const items = Array.from({ length: 167 }, (_, i) => i);
    expect(pageSlice(items, 1)).toHaveLength(30);
    expect(pageSlice(items, 6)).toHaveLength(167); // 6 pages of 30 hold all 167
    expect(pageSlice(items, 2)).toHaveLength(60); // cumulative: pages 1..2
    expect(pageSlice(items, 2)[59]).toBe(59);
    expect(parseDirect({ directBidsList: [], directOffersList: [] })).toEqual({ bids: [], offers: [] });
    const d = parseDirect({ directBidsList: [{ transferId: 3, name: { fullName: 'Z' }, price: 900, age: 22, skill: 6, prefPlayPosition: { shortName: 'F' } }], directOffersList: [] });
    expect(d.bids[0]).toMatchObject({ id: 3, name: 'Z', amount: 900, age: 22, skill: 6, position: 'F' });
    expect(parseDirect('x')).toEqual({ bids: [], offers: [] });
  });
});

describe('youth', () => {
  it('parses the real model', () => {
    const y = parseYouth(clone(youthFx)) as NonNullable<ReturnType<typeof parseYouth>>;
    expect(y.level).toBe(1);
    expect(y.investmentLevels).toHaveLength(7);
    expect(y.investmentLevels[2]).toEqual({ id: 2, amount: 100000, amountText: '100 000 econ' });
    expect(y.talentTypes.map((x) => x.shortName)).toEqual(['Any', 'GK', 'D', 'MF', 'F']);
    expect(y.youths).toHaveLength(1);
    expect(y.youths[0].player.playerId).toBe(61472184);
    expect(y.youths[0].deadline).toBe('2027-01-10T00:00:00+01:00');
    expect(y.latestTalentText).toContain('3 days ago');
    expect(parseYouth({})).toBeNull();
  });

  it('saveYouthAcademy body = the whole model with only investmentId and talentTypeId changed', () => {
    const body = saveYouthBody(youthFx, 3, 2) as Record<string, unknown>;
    expect(body.investmentId).toBe(3);
    expect(body.talentTypeId).toBe(2);
    expect({ ...body, investmentId: 0, talentTypeId: 0 }).toEqual(youthFx); // everything else is untouched
    expect(youthFx.investmentId).toBe(0); // the input is not mutated
    expect(saveYouthBody(null, 1, 1)).toBeNull();
  });

  it('promoteYouth body = the bare integer; promotion is refused for lack of funds or a known squad limit', () => {
    expect(promoteBody(61472184)).toBe(61472184);
    expect(JSON.stringify(promoteBody(61472184))).toBe('61472184');
    expect(PROMOTE_COST).toBe(30000);
    expect(promoteBlock(20, 1_000_000)).toBeNull();
    expect(promoteBlock(20, 29_999)).toBe('funds');
    expect(promoteBlock(20, 30_000)).toBeNull();
    expect(promoteBlock(null, null)).toBeNull();
    expect(promoteBlock(25, 1_000_000, 25)).toBe('limit'); // a limit that is known
    expect(promoteBlock(24, 1_000_000, 25)).toBeNull();
  });
});

describe('press', () => {
  it('parses the real shape, newest first; writes are verified', () => {
    const p = parsePress(clone(pressFx)) as NonNullable<ReturnType<typeof parsePress>>;
    expect(p).toHaveLength(3);
    expect(p[0].title).toBe('Vitória');
    expect(p[0]).toMatchObject({ kudosCount: 2, kudosAvailable: true, official: false, teamName: 'Hill Athletic', manager: 'Manager One' });
    expect(p[1].comments).toEqual([{ author: 'Manager Three', text: 'Good luck this season!', date: '2026-11-27T09:00:00+01:00' }]);
    expect(p[1].numberOfComments).toBe(1);
    expect([PRESS_WRITE_VERIFIED, PRESS_COMMENT_VERIFIED, KUDOS_VERIFIED]).toEqual([true, true, true]);
    expect(parsePress({})).toBeNull();
  });

  it('content is plain text: <br> becomes paragraphs, other tags are removed (no HTML is ever injected)', () => {
    expect(paragraphs('a<br />b<br><br />c <b>bold</b><script>x</script>')).toEqual(['a', 'b', 'c boldx']);
    expect(paragraphs('')).toEqual([]);
    const long = 'palavra '.repeat(40);
    const ex = excerpt(long, 50);
    expect(ex.length).toBeLessThanOrEqual(51);
    expect(ex.endsWith('…')).toBe(true);
    expect(excerpt('curto')).toBe('curto');
  });

  it('collapses the long runs of one character that players post to get the bonus', () => {
    expect(collapseRuns('€'.repeat(50))).toBe('€€€… (×50)');
    expect(collapseRuns('normal text')).toBe('normal text');
  });
});

describe('match panels (real events of report 20000001)', () => {
  const report = clone(gameFullFx) as unknown as GameFull;

  it('chances and how they ended agree with the game own totals (2 vs 7 chances)', () => {
    const s = shotCounts(report);
    expect(s.home).toMatchObject({ chances: 2, defended: 1, offTarget: 1, goals: 0, yellow: 1, red: 0 });
    expect(s.away).toMatchObject({ chances: 7, defended: 3, offTarget: 2, goals: 2, yellow: 3, red: 0 });
    expect(s.home.chances).toBe(report.game.homeTeamScore.FulltimeChance);
    expect(s.away.chances).toBe(report.game.awayTeamScore.FulltimeChance);
    expect(s.away.goals).toBe(report.game.awayTeamScore.FulltimeScore);
  });

  it('goal kinds from the goal texts', () => {
    expect(goalKind('Goal: Header after a corner by [PLAYER]([ASSIST]), [TEAM]')).toBe('Header after a corner');
    expect(goalKind(undefined)).toBe('');
    expect(goalKinds(report)).toEqual([
      { kind: 'Header after a corner', home: 0, away: 1 },
      { kind: 'Shot in the penalty area', home: 0, away: 1 },
    ]);
  });

  it('possession line: running share of the recorded minutes with the home team on the ball', () => {
    const p = possessionSeries(report);
    expect(p).toHaveLength(18);
    expect(p[0]).toEqual({ minute: 1, home: 0, away: 100 });
    expect(p[p.length - 1]).toEqual({ minute: 93, home: 39, away: 61 }); // 7 of 18 minutes; the game says 42% at full time
    expect(p.every((x) => x.home + x.away === 100)).toBe(true);
    expect(possessionSeries({ ...report, minutes: [] })).toEqual([]);
  });

  const players = (offset: number) => [
    { playerId: offset + 1, name: { fullName: 'GK' }, lineupPosition: { id: 1 }, performance: 6, shirtNumber: 1 },
    { playerId: offset + 2, name: { fullName: 'Def' }, lineupPosition: { id: 2 }, performance: 7, shirtNumber: 4, playerOutMinute: 60, yellowCardMinute: 30 },
    { playerId: offset + 3, name: { fullName: 'Fwd' }, lineupPosition: { id: 4 }, performance: 9, shirtNumber: 9, goalMinutes: [26, 91], assistMinutes: [12] },
    { playerId: offset + 4, name: { fullName: 'Sub' }, lineupPosition: { id: 5 }, performance: 5, shirtNumber: 14, playerInMinute: 60 },
    { playerId: offset + 5, name: { fullName: 'Unused' }, lineupPosition: { id: 5 }, performance: 0, shirtNumber: 15 },
  ];

  it('lineup rows: the XI in line order, substitutes that came on, unused bench apart; ratings and event minutes', () => {
    const tl = teamLineup(players(100) as never, 'home');
    expect(tl.used.map((r) => r.player.name.fullName)).toEqual(['GK', 'Def', 'Fwd', 'Sub']);
    expect(tl.unused.map((r) => r.player.name.fullName)).toEqual(['Unused']);
    const fwd = tl.used[2];
    expect(fwd).toMatchObject({ goals: [26, 91], assists: [12], rating: 9, started: true });
    const def = tl.used[1];
    expect(def).toMatchObject({ wentOff: 60, yellow: 30, red: null });
    expect(tl.used[3]).toMatchObject({ cameOn: 60, started: false });
    expect(formationFromLineup(tl)).toBeNull(); // 3 players in the XI: not a formation
    expect(tl.unused[0].rating).toBeNull(); // 0 = no rating
  });

  it('formation counted from an XI of eleven', () => {
    const xi = [1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4].map((pos, i) => ({ playerId: 200 + i, name: { fullName: `P${i}` }, lineupPosition: { id: pos } }));
    expect(formationFromLineup(teamLineup(xi as never, 'away'))).toBe('4-4-2');
  });

  it('man of the match: the game own when it sends one, otherwise the best rating, marked as derived', () => {
    const sides = { home: teamLineup(players(100) as never, 'home'), away: teamLineup(players(200) as never, 'away') };
    const derived = manOfTheMatch(report, sides);
    expect(derived).toMatchObject({ derived: true, rating: 9, side: 'home' });
    const own = clone(report) as unknown as { game: Record<string, unknown> };
    own.game.awayTeamRanks = { manOfTheMatch: { name: 'Fwd', playerId: 203, positionId: 4 } };
    const real = manOfTheMatch(own as unknown as GameFull, sides);
    expect(real).toMatchObject({ derived: false, playerId: 203, name: 'Fwd', side: 'away' });
    expect(manOfTheMatch(report, { home: teamLineup([], 'home'), away: teamLineup([], 'away') })).toBeNull();
  });

  it('referee and tactics (incl. the dirty tricks flag) are read when present and null otherwise', () => {
    expect(refereeOf(report)).toBeNull();
    expect(tacticsOf(report, 'home')).toBeNull();
    const withData = clone(report) as unknown as { game: Record<string, unknown>; homeTactics: Record<string, unknown>; awayTactics: Record<string, unknown> };
    withData.game.referee = { name: 'Ian Hartman', hardness: 4, skill: 3 };
    withData.homeTactics = { formation: 442, playStyle: 4, aggression: 1, offence: 2, defence: 1, cheat: true, pressure: false, longball: true, captain: { name: { fullName: 'Cap Tain' } } };
    withData.awayTactics = { formation: 343, cheat: false };
    expect(refereeOf(withData as unknown as GameFull)).toEqual({ name: 'Ian Hartman', skill: 3, hardness: 4 });
    expect(tacticsOf(withData as unknown as GameFull, 'home')).toMatchObject({ formation: '4-4-2', cheat: true, pressure: false, longball: true, captain: 'Cap Tain', offsideTrap: null });
    expect(tacticsOf(withData as unknown as GameFull, 'away')).toMatchObject({ formation: '3-4-3', cheat: false });
  });
});

describe('league position by round', () => {
  const T = (id: number, name: string) => ({ id, name });
  const g = (gameId: number, h: ReturnType<typeof T>, a: ReturnType<typeof T>, hs: number | null, as: number | null) => ({
    gameId,
    date: '2027-01-01T20:00:00+01:00',
    played: hs !== null,
    homeTeam: h,
    awayTeam: a,
    ...(hs !== null && as !== null ? { homeTeamScore: { FulltimeScore: hs }, awayTeamScore: { FulltimeScore: as } } : {}),
  });
  const [A, B, C, D] = [T(1, 'A'), T(2, 'B'), T(3, 'C'), T(4, 'D')];
  const rounds = [
    { name: '1', order: 1, games: [g(1, A, B, 2, 0), g(2, C, D, 1, 1)] },
    { name: '2', order: 2, games: [g(3, A, C, 0, 1), g(4, D, B, 2, 2)] },
    { name: '3', order: 3, games: [g(5, A, D, null, null), g(6, B, C, null, null)] },
  ] as unknown as Round[];

  it('recomputes the table after each played round (points, goal difference, goals scored, name)', () => {
    const a = positionsByRound(rounds, 1);
    expect(a.teams).toBe(4);
    expect(a.points).toEqual([
      { round: '1', position: 1, points: 3 },
      { round: '2', position: 2, points: 3 },
    ]);
    expect(positionsByRound(rounds, 4).points.map((p) => p.position)).toEqual([3, 3]); // D: level with C after round 1 (name breaks the tie), then third
  });

  it('nothing played = nothing to draw', () => {
    expect(positionsByRound([{ name: '1', games: [g(9, A, B, null, null)] }] as unknown as Round[], 1).points).toEqual([]);
  });
});

describe('hub and "what is missing"', () => {
  it('no placeholder is left in the hub; what will not be built is listed without a route', () => {
    expect(PLACEHOLDERS).toEqual([]);
    expect(ALL_ITEMS.every((i) => i.status === 'live')).toBe(true);
    expect(UNAVAILABLE.map((i) => i.id)).toEqual(['chat', 'shop']);
    expect(UNAVAILABLE.every((i) => i.path === '')).toBe(true);
    expect(HUB.map((g) => g.id)).toContain('todo');
  });

  it('the honest list has the three groups and every item has a reason in both languages', () => {
    for (const g of ['next', 'gated', 'never'] as const) expect(todoByGroup(g).length).toBeGreaterThan(0);
    for (const it of TODO) {
      expect(it.pt.title.length).toBeGreaterThan(3);
      expect(it.pt.why.length).toBeGreaterThan(10);
      expect(it.en.why.length).toBeGreaterThan(10);
    }
    expect(new Set(TODO.map((x) => x.id)).size).toBe(TODO.length);
  });
});

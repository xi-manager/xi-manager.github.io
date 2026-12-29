// Round 6e domain logic: paid-spend arithmetic, press writing helpers, tactics reports, evaluation and the shield / kit selection.
import { describe, expect, it } from 'vitest';
import { ApiError, type CanvasOptions, type WalletInfo } from '../api';
import { cleanName, priceFrom428, renamePrice, spendHeader, spendPlan, validName } from './paid';
import { COMMENT_MAX, CONTENT_MAX, TITLE_MAX, bonusProgress, commentBody, creditedAmount, nextBonusDate, pressBody } from './press';
import { TACTICS_REPORT_PRICE, canBuyReport, parseGameReports, parseReport, reportFormation, reportLines, summarizeReports } from './tacticsReport';
import { parseLastFive } from './insights';
import { canOfferEvaluate, gaugeAngle, parseEvaluation, parseTransfer, priceCompare } from './evaluate';
import { buildSaveBody, changesOf, initialSel, optionKind, paidCount, partColors, partsOf, priceOf, saveBlock } from './canvas';
import lastFiveFx from '../../fixtures/lastFive.json';

const wallet = (over: Partial<WalletInfo> = {}): WalletInfo => ({ xcoins: 300, econ: 1_000_000, paidActions: true, paidDailyCap: 20, spentToday: 0, ...over });

describe('paid spend arithmetic', () => {
  it('shows balance before -> after and what is left of the daily cap', () => {
    expect(spendPlan(wallet(), 5)).toEqual({ price: 5, before: 300, after: 295, capLeft: 20, block: null });
    expect(spendPlan(wallet({ spentToday: 18 }), 5)).toMatchObject({ capLeft: 2, block: 'cap' });
    expect(spendPlan(wallet({ spentToday: 15 }), 5)).toMatchObject({ capLeft: 5, block: null }); // exactly the cap is fine
  });

  it('never allows a spend when paid actions are off, the balance is unknown or too small', () => {
    expect(spendPlan(wallet({ paidActions: false }), 5).block).toBe('off');
    expect(spendPlan(null, 5).block).toBe('off');
    expect(spendPlan(wallet({ xcoins: null }), 5).block).toBe('unknownBalance');
    expect(spendPlan(wallet({ xcoins: 4 }), 5)).toMatchObject({ after: -1, block: 'noFunds' });
  });

  it('the header carries the exact price as digits', () => {
    expect(spendHeader(8)).toEqual({ 'X-Confirm-Spend': '8' });
  });

  it('a 428 carries the real price; anything else does not', () => {
    expect(priceFrom428(new ApiError(428, 'confirmation required', { error: 'confirmation required', price: 8, xcoins: 300 }))).toBe(8);
    expect(priceFrom428(new ApiError(428, 'x'))).toBeNull();
    expect(priceFrom428(new ApiError(429, 'cap', { price: 8 }))).toBeNull();
    expect(priceFrom428(new Error('x'))).toBeNull();
    expect(priceFrom428(new ApiError(428, 'x', { price: 0 }))).toBeNull();
  });

  it('player names: 2-40 letters, trimmed and with single spaces; the rename price comes from the profile', () => {
    expect(cleanName('  Rui   Costa ')).toBe('Rui Costa');
    expect(validName('Rui Costa')).toBe(true);
    expect(validName("D'Artagnan-Silva Jr.")).toBe(true);
    expect(validName('Zé')).toBe(true);
    expect(validName('A')).toBe(false);
    expect(validName('')).toBe(false);
    expect(validName('Rui 7')).toBe(false);
    expect(validName('1Rui')).toBe(false);
    expect(validName('A'.repeat(41))).toBe(false);
    expect(validName('A'.repeat(40))).toBe(true);
    expect(renamePrice({ nameChange: true, nameChangeCost: 5 })).toBe(5);
    expect(renamePrice({ nameChange: false, nameChangeCost: 5 })).toBeNull();
    expect(renamePrice({ nameChange: true })).toBeNull();
    expect(renamePrice({ nameChange: true, nameChangeCost: 500 })).toBeNull(); // not a price we ever trust
    expect(renamePrice(null)).toBeNull();
  });
});

describe('press writing helpers', () => {
  it('bodies are exactly {title, content} and {pressId, text}, trimmed, within the limits', () => {
    expect(pressBody('  Hello  ', ' text ')).toEqual({ title: 'Hello', content: 'text' });
    expect(pressBody('', 'x')).toBeNull();
    expect(pressBody('x', '   ')).toBeNull();
    expect(pressBody('x'.repeat(TITLE_MAX + 1), 'x')).toBeNull();
    expect(pressBody('x'.repeat(TITLE_MAX), 'y'.repeat(CONTENT_MAX))).not.toBeNull();
    expect(pressBody('x', 'y'.repeat(CONTENT_MAX + 1))).toBeNull();
    expect(commentBody(7, ' nice ')).toEqual({ pressId: 7, text: 'nice' });
    expect(commentBody(0, 'x')).toBeNull();
    expect(commentBody(7, 'x'.repeat(COMMENT_MAX + 1))).toBeNull();
  });

  it('the bonus counter counts the trimmed text against 250', () => {
    expect(bonusProgress('a'.repeat(249))).toEqual({ chars: 249, needed: 250, enough: false });
    expect(bonusProgress('a'.repeat(250)).enough).toBe(true);
    expect(bonusProgress(`  ${'a'.repeat(249)}  `).enough).toBe(false);
  });

  it('the next bonus date and the credited amount come from the game answers', () => {
    expect(nextBonusDate({ bonusStatus: { resultObjects: { DATE: '2027-01-04T08:00:00+01:00' } } })).toBe('2027-01-04T08:00:00+01:00');
    expect(nextBonusDate({ bonusStatus: {} })).toBeNull();
    expect(nextBonusDate({ bonusStatus: { resultObjects: { DATE: 'soon' } } })).toBeNull();
    expect(creditedAmount({ resultObjects: { econ: 200000 } })).toBe(200000);
    expect(creditedAmount({ resultObjects: { econ: '200000' } })).toBe(200000);
    expect(creditedAmount({ resultObjects: {} })).toBeNull();
    expect(creditedAmount(null)).toBeNull();
  });
});

describe('tactics reports', () => {
  const side = (over: Record<string, unknown> = {}) => ({ formation: 442, playStyle: 4, aggression: 1, offence: 1, defence: 1, pressure: false, longball: false, offsideTrap: false, cheat: false, ...over });

  it('formation numbers and texts', () => {
    expect(reportFormation(343)).toBe('3-4-3');
    expect(reportFormation('442')).toBe('4-4-2');
    expect(reportFormation('4-2-3-1')).toBe('4-2-3-1');
    expect(reportFormation({ name: '3-5-2' })).toBe('3-5-2');
    expect(reportFormation(0)).toBeNull();
    expect(reportFormation('x')).toBeNull();
  });

  it('parses the purchase answer, gameFull and a bare report', () => {
    const answer = { homeTacticsReport: side({ formation: 343, pressure: true }), awayTacticsReport: side() };
    expect(parseGameReports(answer)?.home).toMatchObject({ formation: '3-4-3', pressure: true, cheat: false });
    expect(parseGameReports({ homeTactics: side(), awayTactics: side({ cheat: true }) })?.away?.cheat).toBe(true);
    expect(parseGameReports(side(), false)).toEqual({ home: null, away: expect.objectContaining({ formation: '4-4-2' }) });
    expect(parseGameReports(null)).toBeNull();
    expect(parseGameReports({ success: true })).toBeNull();
    expect(parseReport({ pressure: 1, longBall: 0 })).toMatchObject({ pressure: true, longball: false });
  });

  it('plain-language lines: formation, levels and switches, with "no data" for what the game did not say', () => {
    const lines = reportLines(parseReport(side({ cheat: true })));
    expect(lines.map((l) => l.key)).toEqual(['formation', 'playStyle', 'aggression', 'offence', 'defence', 'pressure', 'longball', 'offsideTrap', 'cheat']);
    expect(lines.find((l) => l.key === 'formation')?.text).toBe('4-4-2');
    expect(lines.find((l) => l.key === 'cheat')?.on).toBe(true);
    expect(reportLines(null).every((l) => l.text === null && l.on === null)).toBe(true);
  });

  it('summary over the bought games, from the point of view of the listed team (pressure in 3 of 5)', () => {
    const games = [
      { atHome: true, reports: parseGameReports({ homeTacticsReport: side({ formation: 343, pressure: true }), awayTacticsReport: side({ pressure: true }) }) },
      { atHome: false, reports: parseGameReports({ homeTacticsReport: side({ pressure: true }), awayTacticsReport: side({ formation: 343, pressure: false }) }) },
      { atHome: true, reports: parseGameReports({ homeTacticsReport: side({ formation: 343, pressure: true, cheat: true }), awayTacticsReport: side() }) },
      { atHome: false, reports: null },
      { atHome: true, reports: parseGameReports({ homeTacticsReport: side({ formation: 442, pressure: true }), awayTacticsReport: side() }) },
    ];
    const s = summarizeReports(games);
    expect(s.bought).toBe(4);
    expect(s.total).toBe(5);
    expect(s.formation).toEqual({ value: '3-4-3', count: 3 });
    expect(s.pressure).toBe(3); // only the listed team's own side counts, never the other team of the game
    expect(s.cheat).toBe(1);
    expect(s.known.pressure).toBe(4);
    expect(summarizeReports([]).formation).toBeNull();
  });

  it('lastFive games carry their bought report; the others stay null', () => {
    const raw = structuredClone(lastFiveFx) as unknown as { games: Record<string, unknown>[] };
    raw.games[1].tacticsReport = { homeTacticsReport: side({ formation: 343 }), awayTacticsReport: side() };
    const d = parseLastFive(raw);
    expect(d?.games.map((g) => g.reports !== null)).toEqual([false, true, false, false, false]);
    expect(d?.games[1].reports?.home?.formation).toBe('3-4-3');
    expect(parseLastFive(lastFiveFx)?.games.every((g) => g.reports === null)).toBe(true);
  });

  it('the report costs 35 000 and needs that much in funds', () => {
    expect(TACTICS_REPORT_PRICE).toBe(35000);
    expect(canBuyReport(35000)).toBe(true);
    expect(canBuyReport(34999)).toBe(false);
    expect(canBuyReport(null)).toBe(false);
  });
});

describe('evaluate a market player', () => {
  const evaluated = { evaluatedPlayer: { confirmedSkill: 9, avgPrice: 1_100_000, maxBidPrice: 1_500_000, compatText: 'Works best with a playmaker', compatAngle: 120, specialSkills: [2, { id: 18 }, 2, 0] } };

  it('parses the revealed data; confirmed special skills are unique ids', () => {
    expect(parseEvaluation(evaluated)).toEqual({ confirmedSkill: 9, avgPrice: 1_100_000, maxBidPrice: 1_500_000, compatText: 'Works best with a playmaker', compatAngle: 120, specialSkills: [2, 18] });
    expect(parseEvaluation({ success: true })).toBeNull();
    expect(parseEvaluation(null)).toBeNull();
  });

  it('the button needs evaluatableStatus.success, not evaluated and a known cost', () => {
    const base = { transferId: 1, evaluatableStatus: { success: true }, evaluated: false, evaluationCost: 19250 };
    expect(canOfferEvaluate(parseTransfer(base))).toBe(true);
    expect(canOfferEvaluate(parseTransfer({ ...base, evaluated: true }))).toBe(false);
    expect(canOfferEvaluate(parseTransfer({ ...base, evaluatableStatus: { success: false, errorMessage: 'Too late' } }))).toBe(false);
    expect(parseTransfer({ ...base, evaluatableStatus: { success: false, errorMessage: 'Too late' } })?.reason).toBe('Too late');
    expect(canOfferEvaluate(parseTransfer({ ...base, evaluationCost: undefined }))).toBe(false);
    expect(parseTransfer({ unrelated: 1 })).toBeNull();
    expect(parseTransfer({ ...base, evaluated: true, ...evaluated })?.result?.confirmedSkill).toBe(9);
  });

  it('gauge angle and asking price against the average price are plain arithmetic', () => {
    expect(gaugeAngle(120)).toBe(120);
    expect(gaugeAngle(-30)).toBe(60);
    expect(gaugeAngle(400)).toBe(180);
    expect(gaugeAngle(null)).toBeNull();
    expect(priceCompare(1_000_000, 1_100_000)).toEqual({ pct: 9, dir: 'below' });
    expect(priceCompare(1_210_000, 1_100_000)).toEqual({ pct: 10, dir: 'above' });
    expect(priceCompare(1_100_000, 1_100_000)).toEqual({ pct: 0, dir: 'same' });
    expect(priceCompare(5, null)).toBeNull();
  });
});

describe('shield / kit selection', () => {
  const opts: CanvasOptions = {
    type: 1,
    items: [
      { type: 1, id: 10, colorId: 1, rgb: [255, 0, 0] },
      { type: 2, id: 20, colorId: 2, rgb: [0, 255, 0] },
    ],
    groups: [
      { type: 1, name: 'Base', colorIds: [1, 2, 3], items: [{ id: 10, cost: 0, unlocked: true }, { id: 11, cost: 8, unlocked: false }, { id: 12, cost: 8, unlocked: true }] },
      { type: 2, name: 'Pattern', colorIds: [2, 3], items: [{ id: 20, cost: 0, unlocked: true }, { id: 21, cost: 0, unlocked: true }] },
    ],
    colors: [
      { id: 1, r: 255, g: 0, b: 0 },
      { id: 2, r: 0, g: 255, b: 0 },
      { id: 3, r: 0, g: 0, b: 255 },
    ],
  };

  it('starts from what the team wears; nothing changed = nothing to save', () => {
    const sel = initialSel(opts);
    expect(sel).toEqual({ 1: { id: 10, colorId: 1 }, 2: { id: 20, colorId: 2 } });
    expect(changesOf(opts, sel)).toEqual([]);
    expect(saveBlock(opts, sel, true)).toBe('nothing');
  });

  it('free = cost 0 or unlocked; only a locked paid option adds to the total, and only once', () => {
    expect(optionKind(opts.groups[0], 10)).toBe('free');
    expect(optionKind(opts.groups[0], 11)).toBe('paid');
    expect(optionKind(opts.groups[0], 12)).toBe('owned');
    const sel = initialSel(opts);
    expect(priceOf(opts, { ...sel, 1: { id: 11, colorId: 1 } })).toBe(8);
    expect(paidCount(opts, { ...sel, 1: { id: 11, colorId: 1 } })).toBe(1);
    expect(priceOf(opts, { ...sel, 1: { id: 12, colorId: 1 } })).toBe(0); // unlocked before: free to use again
    expect(priceOf(opts, { ...sel, 1: { id: 10, colorId: 3 } })).toBe(0); // colour only
    expect(priceOf(opts, sel)).toBe(0);
  });

  it('paid options cannot be saved while paid actions are off; a colour outside group.colorIds is refused', () => {
    const sel = { ...initialSel(opts), 1: { id: 11, colorId: 1 } };
    expect(saveBlock(opts, sel, false)).toBe('paidOff');
    expect(saveBlock(opts, sel, true)).toBeNull();
    expect(saveBlock(opts, { ...initialSel(opts), 2: { id: 20, colorId: 1 } }, true)).toBe('colour'); // colour 1 is not allowed for group 2
    expect(() => buildSaveBody(1, opts, { ...initialSel(opts), 2: { id: 20, colorId: 1 } })).toThrow('not allowed');
  });

  it('the body has only the changed parts: {type, items:[{type,id,colorId}]}', () => {
    const sel = { ...initialSel(opts), 1: { id: 11, colorId: 2 }, 2: { id: 20, colorId: 3 } };
    expect(buildSaveBody(1, opts, sel)).toEqual({
      type: 1,
      items: [
        { type: 1, id: 11, colorId: 2 },
        { type: 2, id: 20, colorId: 3 },
      ],
    });
    expect(() => buildSaveBody(1, opts, initialSel(opts))).toThrow();
    expect(() => buildSaveBody(1, opts, { ...initialSel(opts), 1: { id: 99, colorId: 1 } })).toThrow('unknown option');
  });

  it('colours of a part are group.colorIds ONLY, in the order of the game', () => {
    expect(partColors(opts, opts.groups[1]).map((c) => c.id)).toEqual([2, 3]);
    expect(partColors(opts, opts.groups[0]).map((c) => c.id)).toEqual([1, 2, 3]);
  });

  it('groups become preview parts by name, then by order', () => {
    expect(partsOf(1, opts.groups).map((p) => p.role)).toEqual(['base', 'pattern']);
    const kit = [
      { type: 201, name: 'Shirt', colorIds: [], items: [] },
      { type: 202, name: 'Shirt pattern', colorIds: [], items: [] },
      { type: 203, name: 'Shorts', colorIds: [], items: [] },
      { type: 204, name: 'Shorts pattern', colorIds: [], items: [] },
    ];
    expect(partsOf(2, kit).map((p) => p.role)).toEqual(['shirt', 'shirtPattern', 'shorts', 'shortsPattern']);
    const unnamed = [1, 2, 3, 4, 5].map((n) => ({ type: n, name: `Group ${n}`, colorIds: [], items: [] }));
    expect(partsOf(1, unnamed).map((p) => p.role)).toEqual(['base', 'pattern', 'symbol', 'ribbon', 'extra']);
  });
});

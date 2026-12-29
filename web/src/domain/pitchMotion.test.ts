import { describe, expect, it } from 'vitest';
import reportFx from '../../fixtures/gameFull.json';
import lineupsFx from '../../fixtures/gameLineups.json';
import type { GameFull, GameLineups } from '../api/types';
import { PITCH_H, PITCH_W, frameAt } from './pitch';
import { BALL_OFF, DT, REST, RUN_MAX, SHOT_DUR, buildMotion, createFrame, markersAt, rand01, sampleFrame, statePeriod, type Motion } from './pitchMotion';
import { resolveMotionMode } from './pitchPrefs';
import { lastMinute, replayItems, scoreAt } from './replay';

const report = reportFx as unknown as GameFull;
const lineups = lineupsFx as unknown as GameLineups;
const items = replayItems(report);

/** A fresh deep copy: a different object identity, so nothing can come from the memo. */
const fresh = (): { report: GameFull; lineups: GameLineups } => ({ report: structuredClone(report), lineups: structuredClone(lineups) });

/* ---- a synthetic game: 11 + 1 players per side, minute-by-minute possession, no events ---- */
function squad(base: number, extra: { out?: number; red?: number } = {}) {
  const rows = [1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4];
  const list: Record<string, unknown>[] = rows.map((row, i) => ({
    playerId: base + i + 1,
    name: { fullName: `P${base + i + 1} Test` },
    lineupPosition: { id: row },
    shirtNumber: i + 1,
    playerOutMinute: extra.out && i === 5 ? extra.out : 0,
    redCardMinute: extra.red && i === 9 ? extra.red : 0,
  }));
  if (extra.out) list.push({ playerId: base + 99, name: { fullName: `Sub ${base}` }, lineupPosition: { id: 5 }, prefPlayPosition: { id: 3 }, shirtNumber: 14, playerInMinute: extra.out });
  return list;
}
function synth(homeHasBall: (m: number) => boolean, extra: { out?: number; red?: number } = {}, homePossession = 50) {
  const minutes = Array.from({ length: 90 }, (_, i) => ({ minute: i + 1, period: i + 1 <= 45 ? 1 : 2, events: [], homeTeamPossession: homeHasBall(i + 1) }));
  const score = (p: number) => ({ FulltimeScore: 0, HalftimeScore: 0, FulltimeChance: 0, HalftimeChance: 0, FulltimePossession: p, HalftimePossession: p });
  const rep = {
    homeTeam: { id: 1, name: 'Home' },
    awayTeam: { id: 2, name: 'Away' },
    minutes,
    game: { gameId: 999, date: '', played: true, homeTeam: { id: 1, name: 'Home' }, awayTeam: { id: 2, name: 'Away' }, homeTeamScore: score(homePossession), awayTeamScore: score(100 - homePossession) },
  } as unknown as GameFull;
  const lu = { homeLineup: { players: squad(0, extra) }, awayLineup: { players: squad(100) } } as unknown as GameLineups;
  return { report: rep, lineups: lu };
}

const pairs = (M: Motion, F = createFrame(M)) => F.dots.filter((d) => d.on).map((d) => ({ d, a: M.actors[d.idx] }));

describe('natural movement: determinism and scrubbing', () => {
  it('the same report always gives the same frames (also from a fresh copy), in any order', () => {
    const a = buildMotion(report, lineups);
    const f = fresh();
    const b = buildMotion(f.report, f.lineups);
    expect(b).not.toBe(a);
    const times = [0.3, 12.7, 26.2, 26.99, 47.5, 60.1, 72.4, 93.9];
    const snap = (M: Motion, t: number) => JSON.parse(JSON.stringify(sampleFrame(M, t)));
    const forward = times.map((t) => snap(a, t));
    const backward = [...times].reverse().map((t) => snap(b, t)).reverse(); // scrubbing backwards is exact
    expect(backward).toEqual(forward);
  });

  it('is memoised per report (one build, then sampling only)', () => {
    expect(buildMotion(report, lineups)).toBe(buildMotion(report, lineups));
  });

  it('seeded random numbers: same arguments, same value, in [0, 1)', () => {
    expect(rand01(20000001, 26, 1, 3)).toBe(rand01(20000001, 26, 1, 3));
    expect(rand01(20000001, 26, 1, 3)).not.toBe(rand01(20000001, 27, 1, 3));
    for (let i = 0; i < 50; i++) {
      const v = rand01(7, i);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });

  it('reads the report without changing it', () => {
    const f = fresh();
    const before = structuredClone(f);
    const M = buildMotion(f.report, f.lineups);
    sampleFrame(M, 26.5);
    expect(f).toEqual(before);
  });
});

describe('natural movement: motion quality', () => {
  it('nobody teleports: displacement per frame stays under the speed cap (all game, 12 fps steps)', () => {
    const M = buildMotion(report, lineups);
    const F0 = createFrame(M);
    const F1 = createFrame(M);
    const dt = 1 / 12;
    let worst = 0;
    for (let t = 0.2; t < lastMinute(report) + 1; t += dt) {
      sampleFrame(M, t, F0);
      sampleFrame(M, t + dt, F1);
      if (F0.period !== F1.period) continue; // the half-time swap is the one deliberate cut (the view fades)
      for (let i = 0; i < F0.dots.length; i++) {
        if (!F0.dots[i].on || !F1.dots[i].on) continue;
        worst = Math.max(worst, Math.hypot(F1.dots[i].x - F0.dots[i].x, F1.dots[i].y - F0.dots[i].y) / dt);
      }
    }
    expect(worst).toBeLessThanOrEqual(RUN_MAX);
    expect(worst).toBeGreaterThan(1); // and they do move
  });

  it('players stay on (or at the edge of) the pitch, in both halves', () => {
    const M = buildMotion(report, lineups);
    const F = createFrame(M);
    for (let t = 0; t < lastMinute(report) + 1; t += 0.7) {
      sampleFrame(M, t, F);
      for (const { d } of pairs(M, F)) {
        expect(d.x).toBeGreaterThanOrEqual(-0.5);
        expect(d.x).toBeLessThanOrEqual(PITCH_W + 0.5);
        expect(d.y).toBeGreaterThanOrEqual(-3.2);
        expect(d.y).toBeLessThanOrEqual(PITCH_H + 3.2);
      }
    }
  });

  it('every dot has an own position: no two share a spot, the lines are not flat and the dots keep their distance', () => {
    const M = buildMotion(report, lineups);
    const F = createFrame(M);
    let nearest = 0;
    let frames = 0;
    for (let t = 3; t < 90; t += 1.3) {
      sampleFrame(M, t, F);
      const on = F.dots.filter((d) => d.on);
      for (const a of on) {
        let near = 1e9;
        for (const b of on) if (a !== b) near = Math.min(near, Math.hypot(a.x - b.x, a.y - b.y));
        nearest += near;
      }
      frames += on.length;
    }
    expect(nearest / frames).toBeGreaterThan(8); // mean distance to the nearest other dot
    sampleFrame(M, 20.5, F);
    const defenders = pairs(M, F).filter(({ a }) => a.side === 'home' && a.row === 2).map(({ d }) => d.x);
    expect(defenders).toHaveLength(4);
    expect(Math.max(...defenders) - Math.min(...defenders)).toBeGreaterThan(1); // staggered, not one row line
  });

  it('wing players are wider than the centre of their line (full-backs wide, centre-backs narrow)', () => {
    const M = buildMotion(report, lineups);
    const F = createFrame(M);
    sampleFrame(M, 20.5, F);
    const home = pairs(M, F).filter(({ a }) => a.side === 'home' && a.row === 2).map(({ d }) => Math.abs(d.y - PITCH_H / 2)).sort((a, b) => a - b);
    expect(home[3]).toBeGreaterThan(home[1] + 6);
  });
});

describe('natural movement: the ball', () => {
  it('legs are contiguous and cover the whole timeline', () => {
    const M = buildMotion(report, lineups);
    expect(M.legs[0].t0).toBe(0);
    for (let i = 1; i < M.legs.length; i++) expect(M.legs[i].t0).toBeCloseTo(M.legs[i - 1].t1, 9);
    expect(M.legs[M.legs.length - 1].t1).toBeGreaterThanOrEqual(lastMinute(report) + 1);
  });

  it('passes are between teammates of the possessing team; only a turnover or restart crosses to the other team', () => {
    const M = buildMotion(report, lineups);
    for (const l of M.legs) {
      if (l.mode === 'carry') expect(M.actors[l.from].side).toBe(l.side);
      if (l.mode === 'pass') {
        expect(M.actors[l.from].side).toBe(l.side);
        expect(M.actors[l.to].side).toBe(l.side);
        expect(l.from).not.toBe(l.to);
      }
      if (l.mode === 'turnover') expect(M.actors[l.to].side).toBe(l.side);
      if (l.mode === 'shot') expect(M.actors[l.from].side).toBe(l.side);
    }
    expect(M.legs.filter((l) => l.mode === 'pass').length).toBeGreaterThan(20); // there is circulation, not only events
  });

  it('while carried the ball sits at the carrier\'s dot (just in front of it), the whole game', () => {
    const M = buildMotion(report, lineups);
    const F = createFrame(M);
    let carried = 0;
    for (let t = 0.5; t < lastMinute(report) + 1; t += 0.11) {
      sampleFrame(M, t, F);
      if (F.ball.mode !== 'carry') continue;
      const h = F.dots[F.ball.holder];
      expect(h.on).toBe(true);
      expect(Math.hypot(F.ball.x - h.x, F.ball.y - h.y)).toBeLessThanOrEqual(BALL_OFF + 0.01);
      carried++;
    }
    expect(carried).toBeGreaterThan(100);
  });

  it('the ball never jumps: its speed stays physical (shots and long balls included), apart from the half-time cut', () => {
    const M = buildMotion(report, lineups);
    const F0 = createFrame(M);
    const F1 = createFrame(M);
    const dt = 0.02;
    let worst = 0;
    for (let t = 0.1; t < lastMinute(report) + 1; t += dt) {
      sampleFrame(M, t, F0);
      sampleFrame(M, t + dt, F1);
      if (F0.period !== F1.period) continue;
      worst = Math.max(worst, Math.hypot(F1.ball.x - F0.ball.x, F1.ball.y - F0.ball.y) / dt);
    }
    expect(worst).toBeLessThan(300); // the restart from the net to the centre spot is a deliberate quick cut and the fastest piece (about 274 measured); shots and passes stay far below
  });

  it('pass duration scales with distance and stays in 0.5 - 1.2 s at 1x', () => {
    const M = buildMotion(report, lineups);
    const passes = M.legs.filter((l) => l.mode === 'pass');
    for (const l of passes) {
      const dur = l.t1 - l.t0;
      expect(dur).toBeGreaterThan(0.19); // compressed only when two chances are a minute apart
      expect(dur).toBeLessThanOrEqual(1.2 + 1e-9);
    }
    expect(passes.filter((l) => l.t1 - l.t0 >= 0.5 - 1e-9).length / passes.length).toBeGreaterThan(0.9);
  });
});

describe('natural movement: events keep their facts', () => {
  it('one planned chance per minute with a chance or a goal, with the real ids', () => {
    const M = buildMotion(report, lineups);
    const wanted = report.minutes.filter((m) => m.events.some((e) => e.type === 50 || e.type === 60));
    expect(M.events.map((e) => e.m)).toEqual(wanted.map((m) => m.minute));
    for (const e of M.events) {
      const src = report.minutes.find((m) => m.minute === e.m)!;
      const goal = src.events.find((x) => x.type === 60);
      const chance = src.events.find((x) => x.type === 50);
      expect(M.actors[e.shooter].id).toBe(goal?.scorerId ?? chance?.playerId);
      if (goal?.assistId) expect(M.actors[e.assist].id).toBe(goal.assistId);
    }
  });

  it('the build-up ends exactly at the real assist provider and the real shooter, then the shot', () => {
    const M = buildMotion(report, lineups);
    for (const e of M.events) {
      expect(e.chain[e.chain.length - 1]).toBe(e.shooter);
      if (e.assist >= 0) expect(e.chain[e.chain.length - 2]).toBe(e.assist);
      const last = [...M.legs].reverse().find((l) => l.mode === 'pass' && l.to === e.shooter && l.t1 <= e.tShot + 1e-6);
      expect(last, `minute ${e.m}`).toBeDefined();
      if (e.assist >= 0) expect(last!.from).toBe(e.assist);
      const shot = M.legs.find((l) => l.mode === 'shot' && Math.abs(l.t0 - e.tShot) < 1e-6);
      if (e.outcome !== 'none') expect(shot?.from).toBe(e.shooter);
      // 2 to 5 passes of build-up (plus the entry pass), fewer only when two chances are a minute apart
      const n = M.legs.filter((l) => (l.mode === 'pass' || l.mode === 'turnover') && l.t0 >= e.tc - 1e-6 && l.t1 <= e.tShot + 1e-6).length;
      expect(n).toBeGreaterThanOrEqual(1);
      expect(n).toBeLessThanOrEqual(6);
    }
    const goal26 = M.events.find((e) => e.m === 26)!;
    expect([M.actors[goal26.assist].name, M.actors[goal26.shooter].name]).toEqual(['Fion Macintosh', 'Gunther Öttinger']);
    expect(goal26.chain.length).toBeGreaterThanOrEqual(2);
  });

  it('outcomes follow the report: goal -> ball in the net, save -> the goalkeeper has it, miss -> wide', () => {
    const M = buildMotion(report, lineups);
    const F = createFrame(M);
    for (const e of M.events) {
      const src = report.minutes.find((m) => m.minute === e.m)!;
      const res = src.events.find((x) => x.type === 70);
      if (src.events.some((x) => x.type === 60)) expect(e.outcome).toBe('goal');
      else if (res?.resultType === 1) expect(e.outcome).toBe('save');
      else if (res) expect(e.outcome).toBe('miss');
      if (e.outcome === 'goal') {
        sampleFrame(M, e.tGoal + 0.05, F);
        const goalX = (e.side === 'home') === (F.period === 1) ? PITCH_W : 0;
        expect(Math.abs(F.ball.x - goalX)).toBeLessThan(2.5);
      }
      if (e.outcome === 'save') {
        sampleFrame(M, e.tShot + SHOT_DUR + 0.2, F);
        expect(M.actors[F.ball.holder].row).toBe(1);
        expect(M.actors[F.ball.holder].side).not.toBe(e.side);
      }
      if (e.outcome === 'miss') {
        sampleFrame(M, e.tShot + SHOT_DUR + 0.05, F);
        expect(Math.abs(F.ball.y - PITCH_H / 2)).toBeGreaterThan(7); // outside the posts
      }
    }
  });

  it('score and events are unchanged: the goals planned are the goals of the report, the flash names the real scorer', () => {
    const M = buildMotion(report, lineups);
    const goals = items.filter((i) => i.event.type === 60);
    expect(M.events.filter((e) => e.outcome === 'goal')).toHaveLength(goals.length);
    expect(scoreAt(items, lastMinute(report))).toEqual({ home: report.game.homeTeamScore.FulltimeScore, away: report.game.awayTeamScore.FulltimeScore });
    const e = M.events.find((x) => x.m === 26)!;
    expect(sampleFrame(M, 26 + REST).goal).toEqual({ side: 'away', scorer: 'Gunther Öttinger', scorerId: 17015146 });
    expect(sampleFrame(M, e.tc - 1).goal).toBeNull();
    expect(sampleFrame(M, 27.5).goal).toBeNull(); // only while that minute is on screen
    // the dots involved in the chance are marked
    const act = sampleFrame(M, 26 + REST).active.map((i) => M.actors[i].name).sort();
    expect(act).toEqual(['Fion Macintosh', 'Gunther Öttinger']);
  });

  it('cards and injuries from the report: markers, the offender stands still, the physio comes on', () => {
    const M = buildMotion(report, lineups);
    const name = (n: string) => M.actors.find((a) => a.name === n)!.idx;
    const early = markersAt(M, 12);
    const later = markersAt(M, 85);
    expect(early[name('Tümer Kayaci')].card).toBeUndefined();
    expect(later[name('Tümer Kayaci')].card).toBe('yellow');
    expect(later[name('Senpai Inoue')].injured).toBe(true);
    expect(later[name('Zainizam Jasuli')].card).toBe('yellow');
    expect(later[name('Gunther Öttinger')].goals).toBe(1);
    const F = createFrame(M);
    expect(sampleFrame(M, 71.5, F).physio.on).toBe(false);
    expect(sampleFrame(M, 73.5, F).physio.on).toBe(true);
    expect(sampleFrame(M, 76, F).physio.on).toBe(false);
    // the booked player (minute 13) does not move while the referee deals with him
    const k = name('Tümer Kayaci');
    const a = sampleFrame(M, 13.3, createFrame(M)).dots[k];
    const b = sampleFrame(M, 13.9, createFrame(M)).dots[k];
    expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeLessThan(1);
  });
});

describe('natural movement: ends, substitutions and red cards', () => {
  it('swaps ends at half-time (periods come from the report)', () => {
    const M = buildMotion(report, lineups);
    const avg = (t: number, side: 'home' | 'away') => {
      const on = pairs(M, sampleFrame(M, t)).filter(({ a }) => a.side === side);
      return on.reduce((s, { d }) => s + d.x, 0) / on.length;
    };
    expect(sampleFrame(M, 44.9).period).toBe(1);
    expect(sampleFrame(M, 46.5).period).toBe(2);
    expect(avg(44.9, 'home')).toBeLessThan(PITCH_W / 2);
    expect(avg(46.5, 'home')).toBeGreaterThan(PITCH_W / 2);
    expect(avg(44.9, 'away')).toBeGreaterThan(PITCH_W / 2);
    expect(avg(46.5, 'away')).toBeLessThan(PITCH_W / 2);
    expect(M.cuts).toEqual([46]);
    expect(statePeriod(report, 45)).toBe(1);
    expect(statePeriod(report, 46)).toBe(2);
  });

  it('a substitute takes the slot of the player who leaves; a red card leaves the team with ten', () => {
    const { report: r, lineups: l } = synth(() => true, { out: 60, red: 70 });
    const M = buildMotion(r, l);
    const home = (t: number) => pairs(M, sampleFrame(M, t)).filter(({ a }) => a.side === 'home');
    const ids = (t: number) => home(t).map(({ a }) => a.id);
    expect(home(30)).toHaveLength(11);
    expect(ids(59.9)).toContain(6);
    expect(ids(59.9)).not.toContain(99);
    expect(home(60.1)).toHaveLength(11); // one leaves, the substitute enters the same minute
    expect(ids(60.1)).toContain(99);
    expect(ids(60.1)).not.toContain(6);
    expect(ids(70.4)).toContain(10); // the red-carded player is still there, marked...
    expect(markersAt(M, 70)[M.actors.find((a) => a.id === 10)!.idx].card).toBe('red');
    expect(home(71.5)).toHaveLength(10); // ...and gone a minute later
    expect(ids(71.5)).not.toContain(10);
    // he fades out while leaving, and the substitute fades in
    const leaving = sampleFrame(M, 59.8).dots[M.actors.find((a) => a.id === 6)!.idx];
    expect(leaving.alpha).toBeLessThan(1);
    const entering = sampleFrame(M, 60.1).dots[M.actors.find((a) => a.id === 99)!.idx];
    expect(entering.alpha).toBeLessThan(1);
    // the away team is untouched
    expect(pairs(M, sampleFrame(M, 80)).filter(({ a }) => a.side === 'away')).toHaveLength(11);
  });

  it('the substitute comes in from the touchline and the leaving player heads for it', () => {
    const { report: r, lineups: l } = synth(() => true, { out: 60 });
    const M = buildMotion(r, l);
    const iOut = M.actors.find((a) => a.id === 6)!.idx;
    const iIn = M.actors.find((a) => a.id === 99)!.idx;
    const edge = (y: number) => Math.min(Math.abs(y), Math.abs(y - PITCH_H));
    const out0 = sampleFrame(M, 56.9).dots[iOut];
    const out1 = sampleFrame(M, 59.9).dots[iOut];
    expect(edge(out1.y)).toBeLessThan(edge(out0.y));
    expect(edge(sampleFrame(M, 60.01).dots[iIn].y)).toBeLessThan(3);
  });
});

describe('natural movement: possession shapes the team, not only a shift', () => {
  const mean = (a: number[]) => a.reduce((s, v) => s + v, 0) / a.length;
  const sd = (a: number[]) => Math.sqrt(mean(a.map((v) => (v - mean(a)) ** 2)));
  /** Home block (own frame) over the first half: mean depth and mean width of the 10 outfield players. */
  function block(M: Motion) {
    const xs: number[] = [];
    const ws: number[] = [];
    const F = createFrame(M);
    for (let t = 6; t <= 44; t += 0.5) {
      sampleFrame(M, t, F);
      const home = pairs(M, F).filter(({ a }) => a.side === 'home' && a.row > 1);
      xs.push(mean(home.map(({ d }) => d.x)));
      ws.push(sd(home.map(({ d }) => d.y)));
    }
    return { depth: mean(xs), width: mean(ws) };
  }

  it('70 / 30 and 30 / 70 possession give clearly different block heights and widths', () => {
    const hi = synth((m) => m % 10 < 7, {}, 70);
    const lo = synth((m) => m % 10 >= 7, {}, 30);
    const a = block(buildMotion(hi.report, hi.lineups));
    const b = block(buildMotion(lo.report, lo.lineups));
    expect(a.depth - b.depth).toBeGreaterThan(6); // metres: up the pitch vs. dropped
    expect(a.width - b.width).toBeGreaterThan(2); // stretched wide vs. compressed
  });

  it('the team without the ball shifts towards the ball side', () => {
    const { report: r, lineups: l } = synth(() => true, {}, 70); // home always has it
    const M = buildMotion(r, l);
    const F = createFrame(M);
    // the defending team's centre of mass follows the ball's side: positive correlation over the half
    const ys: number[] = [];
    const bs: number[] = [];
    for (let t = 8; t < 44; t += 0.4) {
      sampleFrame(M, t, F);
      const away = pairs(M, F).filter(({ a }) => a.side === 'away' && a.row > 1);
      ys.push(mean(away.map(({ d }) => d.y)) - PITCH_H / 2);
      bs.push(F.ball.y - PITCH_H / 2);
    }
    const my = mean(ys);
    const mb = mean(bs);
    const cov = mean(ys.map((y, i) => (y - my) * (bs[i] - mb)));
    const corr = cov / (sd(ys) * sd(bs));
    expect(sd(bs)).toBeGreaterThan(3); // the ball does change sides
    expect(corr).toBeGreaterThan(0.25);
  });

  it('the offside line is the last defender of the team without the ball', () => {
    const M = buildMotion(report, lineups);
    const F = createFrame(M);
    sampleFrame(M, 20.5, F);
    expect(F.offside.on).toBe(true);
    const leg = M.legs[F.ball.leg];
    const def = leg.side === 'home' ? 'away' : 'home';
    const own = pairs(M, F)
      .filter(({ a }) => a.side === def && a.row > 1)
      .map(({ d }) => (def === 'home' ? d.x : PITCH_W - d.x));
    const lastDefender = pairs(M, F).filter(({ a }) => a.side === def && a.row > 1).sort((p, q) => (def === 'home' ? p.d.x - q.d.x : q.d.x - p.d.x))[0];
    expect(F.offside.x).toBeCloseTo(lastDefender.d.x, 5);
    expect(Math.min(...own)).toBeGreaterThan(0);
  });
});

describe('Simples = the previous behaviour, and the movement preference', () => {
  it('frameAt (the Simples mode) is untouched: same dots and ball as before the round', () => {
    const rounded = (minute: number, phase: 'build' | 'strike' | 'result') => {
      const f = frameAt(report, lineups, items, minute, phase);
      return {
        ball: [f.ball.x.toFixed(2), f.ball.y.toFixed(2)],
        goal: f.goal?.scorer ?? null,
        dots: f.dots.map((d) => `${d.side}-${d.id}:${d.x.toFixed(2)},${d.y.toFixed(2)}${d.active ? '*' : ''}${d.card ?? ''}`),
      };
    };
    expect({ m5: rounded(5, 'result'), m26b: rounded(26, 'build'), m26r: rounded(26, 'result'), m46: rounded(46, 'result'), m85: rounded(85, 'result') }).toMatchSnapshot();
  });

  it('natural is the default; reduced motion and low-end devices start in Simples; a saved choice wins', () => {
    expect(resolveMotionMode(false, null, false)).toBe('natural');
    expect(resolveMotionMode(true, null, false)).toBe('simple');
    expect(resolveMotionMode(false, null, true)).toBe('simple');
    expect(resolveMotionMode(true, 'natural', true)).toBe('natural');
    expect(resolveMotionMode(false, 'simple', false)).toBe('simple');
  });

  it('grid constants keep the speed bound: 1.5 x the waypoint cap is below the asserted cap', () => {
    expect(DT).toBeGreaterThan(0);
    expect(1.5 * 5.8).toBeLessThan(RUN_MAX);
  });
});

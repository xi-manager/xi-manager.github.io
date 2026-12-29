// "Apostas da ronda" (/league/bets): bet on the result of EVERY match of the league round with in-game money (round 7e, docs/ux/BRIEF13.md).
// Phone-first: header (deadline, pot, stake, max win) -> one card per match with three big targets 1 / X / 2 -> sticky progress bar with "Apostar"
// -> confirmation sheet (every pick, stake, balance before -> after, "cannot be changed") -> read-only view. Nothing is sent before the confirm button;
// a double tap sends once; every error stays inside the sheet; a 428 shows the real price and waits for a new tap (never re-sends by itself).
// The stake is fixed by the game (`maxBet`) and is NOT X-Coins.
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { ApiError, api, type BetChoice, type BetGame, type BetRoundModel } from '../api';
import { TeamChip } from '../components/TeamChip';
import { ErrorState, Icon, Notice, Sheet, Skeleton, errorMessage, useBarHeight, useToast } from '../components/ui';
import {
  AWAY,
  CHOICES,
  HOME,
  canBet,
  deadlineMs,
  deadlineState,
  hasBet,
  hitCount,
  isEmptyRound,
  myWinnings,
  normRound,
  percentages,
  pickOutcome,
  pickProgress,
  placeBody,
  resultOf,
  roundState,
  saveHint,
  scoreOf,
  stakePlan,
  timeLeft,
  winnerRows,
  type Picks,
  type Shares,
  type WinnerRow,
} from '../domain/bets';
import { fmtDateTime, fmtNumber, localZoneName } from '../domain/format';
import { priceFrom428 } from '../domain/paid';
import { useI18n } from '../i18n';
import { useAsync, useNow } from '../state/hooks';
import { useSession } from '../state/session';

const SYM: Record<BetChoice, string> = { 1: '1', 2: 'X', 3: '2' };

type T = ReturnType<typeof useI18n>['t'];

/** "Vitória de Rovers United" / "Empate": what a pick means, in words (the symbol alone is never the only label). */
function choiceWords(g: BetGame, c: BetChoice, t: T): string {
  return c === HOME ? t('bt_optWin', { name: g.homeTeam.name }) : c === AWAY ? t('bt_optWin', { name: g.awayTeam.name }) : t('bt_optDraw');
}
const sub = (c: BetChoice, t: T): string => (c === HOME ? t('bt_subHome') : c === AWAY ? t('bt_subAway') : t('bt_subDraw'));
const shareOf = (s: Shares | null, c: BetChoice): number | null => (s === null ? null : c === HOME ? s.home : c === AWAY ? s.away : s.draw);

/** Date and time in the owner's zone, with the zone name (like the other screens). */
function When({ iso }: { iso: string }) {
  const { t, lang } = useI18n();
  const zone = localZoneName(iso, lang);
  return (
    <>
      {fmtDateTime(iso, lang)}
      {zone && (
        <>
          {' '}
          <span className="chip">
            <span className="vh">{t('localTime')}: </span>
            {zone}
          </span>
        </>
      )}
    </>
  );
}

/** Three big targets 1 / X / 2: a radio group made of real buttons (>= 48 px). The selected one has a tick and a heavy border, not only a colour. */
function ThreeWay({ g, pick, onPick, shares }: { g: BetGame; pick: BetChoice | undefined; onPick: (c: BetChoice) => void; shares: Shares | null }) {
  const { t } = useI18n();
  const labelId = useId();
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const tab = pick ? CHOICES.indexOf(pick) : 0;

  function onKey(e: KeyboardEvent<HTMLButtonElement>, i: number) {
    let next = -1;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = (i + 1) % 3;
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = (i + 2) % 3;
    if (next < 0) return;
    e.preventDefault();
    onPick(CHOICES[next]);
    refs.current[next]?.focus();
  }

  return (
    <div role="radiogroup" aria-labelledby={labelId} className="bt-three">
      <span id={labelId} className="vh">
        {t('bt_pickLabel', { home: g.homeTeam.name, away: g.awayTeam.name })}
      </span>
      {CHOICES.map((c, i) => {
        const on = pick === c;
        const pct = shareOf(shares, c);
        const words = choiceWords(g, c, t);
        return (
          <button
            key={c}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={on}
            tabIndex={i === tab ? 0 : -1}
            className={`bt-opt${on ? ' on' : ''}`}
            aria-label={pct === null ? words : `${words}. ${t('bt_share', { n: pct })}`}
            onClick={() => onPick(c)}
            onKeyDown={(e) => onKey(e, i)}
          >
            <span className="bt-sym" aria-hidden="true">
              {SYM[c]}
            </span>
            <span className="bt-sub" aria-hidden="true">
              {sub(c, t)}
            </span>
            {pct !== null && (
              <span className="bt-pct" aria-hidden="true">
                {pct}%
              </span>
            )}
            {on && <Icon name="check" className="bt-tick" />}
          </button>
        );
      })}
    </div>
  );
}

/** Read-only pick: the three cells (mine ticked) for the eye, and the same information as words for everybody else. */
function ReadPick({ g, shares }: { g: BetGame; shares: Shares | null }) {
  const { t } = useI18n();
  const sc = scoreOf(g);
  const out = pickOutcome(g);
  const real = resultOf(g);
  const mine = g.yourBet === 1 || g.yourBet === 2 || g.yourBet === 3 ? (g.yourBet as BetChoice) : null;
  return (
    <div className="bt-read">
      <div className="bt-three ro" aria-hidden="true">
        {CHOICES.map((c) => {
          const pct = shareOf(shares, c);
          return (
            <span key={c} className={`bt-opt${mine === c ? ' on' : ''}${real === c ? ' real' : ''}`}>
              <span className="bt-sym">{SYM[c]}</span>
              {pct !== null && <span className="bt-pct">{pct}%</span>}
              {mine === c && <Icon name="check" className="bt-tick" />}
            </span>
          );
        })}
      </div>
      <p className="bt-yours">{mine ? t('bt_yourPick', { pick: `${SYM[mine]} · ${choiceWords(g, mine, t)}` }) : t('bt_noPick')}</p>
      {sc && (
        <p className="bt-res">
          {t('bt_result', { h: sc.home, a: sc.away })}{' '}
          {out === 'hit' && (
            <span className="chip ok">
              <Icon name="check" className="tab-icon" /> {t('bt_hit')}
            </span>
          )}
          {out === 'miss' && (
            <span className="chip bad">
              <span aria-hidden="true">× </span>
              {t('bt_miss')}
            </span>
          )}
        </p>
      )}
    </div>
  );
}

function GameCard({ g, pick, onPick, shares, myTeamId, flat }: { g: BetGame; pick?: BetChoice; onPick?: (c: BetChoice) => void; shares: Shares | null; myTeamId: number | null; flat?: boolean }) {
  const { t } = useI18n();
  const id = useId();
  const sc = scoreOf(g);
  return (
    <li className={`bt-game${flat ? ' flat' : ' card'}`} aria-labelledby={`${id}-n`} data-testid="bet-game">
      <div className="bt-teams" id={`${id}-n`}>
        <div className="bt-team-row">
          <TeamChip id={g.homeTeam.id} name={g.homeTeam.name} size={28} plain mine={g.homeTeam.id === myTeamId} />
          {sc && (
            <b className="bt-sc" aria-hidden="true">
              {sc.home}
            </b>
          )}
        </div>
        <div className="bt-team-row">
          <TeamChip id={g.awayTeam.id} name={g.awayTeam.name} size={28} plain mine={g.awayTeam.id === myTeamId} />
          {sc && (
            <b className="bt-sc" aria-hidden="true">
              {sc.away}
            </b>
          )}
        </div>
      </div>
      {!sc && (
        <p className="muted bt-when">
          {t('bt_kickoff', { when: '' })}
          <When iso={g.date} />
        </p>
      )}
      {onPick ? <ThreeWay g={g} pick={pick} onPick={onPick} shares={shares} /> : <ReadPick g={g} shares={shares} />}
    </li>
  );
}

function Winners({ rows }: { rows: WinnerRow[] }) {
  const { t, lang } = useI18n();
  if (rows.length === 0) return <p className="muted">{t('bt_winnersNone')}</p>;
  return (
    <table className="bt-winners" data-testid="bet-winners">
      <caption className="vh">{t('bt_winnersTitle')}</caption>
      <thead>
        <tr>
          <th scope="col">{t('bt_place')}</th>
          <th scope="col">{t('bt_team')}</th>
          <th scope="col" className="num">
            {t('bt_prize')}
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={`${r.place}-${i}`} className={r.mine ? 'mine' : undefined} aria-current={r.mine ? 'true' : undefined}>
            <td>{r.place}</td>
            <td>
              {r.name}
              {r.mine && <span className="chip ok">{t('bt_yourTeam')}</span>}
            </td>
            <td className="num">{fmtNumber(r.amount, lang)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** What came out of a played round: how many picks were right, the winners and what my team won. */
function ResultBlock({ r, myTeamId, myName }: { r: BetRoundModel; myTeamId: number | null; myName?: string }) {
  const { t, lang } = useI18n();
  const rows = winnerRows(r.winners, myTeamId, myName);
  const won = myWinnings(rows);
  const hc = hitCount(r.games);
  return (
    <div className="stack" data-testid="bet-results">
      {hc.known > 0 && (
        <p>
          <b data-testid="bet-hits">{t('bt_hitCount', { n: hc.hits, total: hc.known })}</b>
        </p>
      )}
      <h3>{t('bt_winnersTitle')}</h3>
      <Winners rows={rows} />
      {rows.length > 0 && (
        <p data-testid="bet-won" role="status">
          <b>{won > 0 ? t('bt_youWon', { n: fmtNumber(won, lang) }) : t('bt_youWonNone')}</b>
        </p>
      )}
    </div>
  );
}

/** Sticky bar above the tab bar: progress "3 of 5" and the "Apostar" button (off until every match has a pick). */
function BetBar({ chosen, total, ok, onBet }: { chosen: number; total: number; ok: boolean; onBet: () => void }) {
  const { t } = useI18n();
  const ref = useRef<HTMLDivElement>(null);
  const hintId = useId();
  useBarHeight(ref);
  const text = t('bt_progress', { n: chosen, total });
  return (
    <div ref={ref} className="savebar bt-bar" role="region" aria-label={t('bt_title')}>
      <div className="savebar-info">
        <div className="bt-prog" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={chosen} aria-label={text}>
          <i style={{ width: `${total === 0 ? 0 : (chosen / total) * 100}%` }} />
        </div>
        <span data-testid="bet-progress">{text}</span>
        {!ok && (
          <span id={hintId} className="muted">
            {t('bt_betBtnHint')}
          </span>
        )}
      </div>
      <div className="savebar-actions">
        <button type="button" className="btn primary" disabled={!ok} aria-describedby={ok ? undefined : hintId} onClick={onBet}>
          {t('bt_betBtn')}
        </button>
      </div>
    </div>
  );
}

type ErrKind = 'game' | 'price' | 'reload' | 'other';

export function Bets() {
  const { t, lang } = useI18n();
  const toast = useToast();
  const { session } = useSession();
  const teamId = session.activeTeamId ?? null;
  const myName = session.teams.find((x) => x.id === teamId)?.name;
  const now = useNow(1000);
  const round = useAsync(async () => normRound(await api.betRound()), [teamId]);
  const last = useAsync(async () => normRound(await api.lastBetRound()), [teamId]);
  const [fresh, setFresh] = useState<BetRoundModel | null>(null); // the round the game answered to my bet (no second GET needed)
  const [picks, setPicks] = useState<Picks>({});
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<{ text: string; kind: ErrKind } | null>(null);
  const [real, setReal] = useState<number | null>(null); // the price a 428 said is the real one
  const [balance, setBalance] = useState<number | null>(null);
  const inflight = useRef(false); // a ref, so two fast taps in the same frame still make ONE call

  useEffect(() => {
    setFresh(null);
    setPicks({});
    setConfirm(false);
  }, [teamId]);

  const cur = fresh ?? round.data ?? null;
  const st = cur ? roundState(cur, now) : 'none';

  // light hint for Home (no api call there): the deadline of the round and whether there is still something to do
  useEffect(() => {
    if (!cur || teamId === null || isEmptyRound(cur) || deadlineMs(cur.betStop) === null) return;
    saveHint({ teamId, roundId: cur.betRoundID, deadline: cur.betStop, bet: hasBet(cur.games) || !cur.betable || cur.roundPlayed });
  }, [cur, teamId]);

  function reloadRound() {
    setConfirm(false);
    setErr(null);
    setReal(null);
    setFresh(null);
    setPicks({});
    round.reload();
  }

  function pick(g: BetGame, c: BetChoice) {
    setPicks((p) => ({ ...p, [g.gameId]: c }));
  }

  function openConfirm() {
    if (!cur || !canBet(cur, picks, Date.now())) return;
    setErr(null);
    setReal(null);
    setConfirm(true);
    // the balance is read only now (the sheet shows "before -> after"); a failure only hides the numbers, the game checks the money anyway
    api
      .economy()
      .then((e) => setBalance(typeof e.balance === 'number' ? e.balance : null))
      .catch(() => setBalance(null));
  }

  async function submit() {
    if (inflight.current || !cur) return;
    const body = placeBody(cur, picks);
    const stake = real ?? cur.maxBet;
    if (!body || !(stake > 0) || !stakePlan(balance, stake).enough) return;
    inflight.current = true;
    setBusy(true);
    setErr(null);
    try {
      const res = await api.placeBet(body, stake); // ONE call: exact body + the stake in X-Confirm-Bet
      if (!res.success) {
        setErr({ text: t('bt_gameSaid', { text: res.errorMessage ?? t('errorGeneric') }), kind: 'game' });
        return;
      }
      const nr = res.resultObjects?.betRound ? normRound(res.resultObjects.betRound) : null;
      setConfirm(false);
      setPicks({});
      toast.show(t('bt_done'));
      if (nr) setFresh(nr);
      else {
        setFresh(null);
        round.reload();
      }
    } catch (e) {
      const p = priceFrom428(e);
      if (p !== null && p !== stake) {
        setReal(p); // the real price: show it and wait for the next tap
        setErr({ text: t('bt_priceChanged', { n: fmtNumber(p, lang) }), kind: 'price' });
      } else if (e instanceof ApiError && e.status === 409) {
        setErr({ text: errorMessage(e, t), kind: 'reload' });
      } else if (e instanceof ApiError && e.status >= 400 && e.status < 500) {
        setErr({ text: errorMessage(e, t), kind: 'other' });
      } else {
        setErr({ text: t('bt_failUnknown'), kind: 'reload' });
      }
    } finally {
      inflight.current = false;
      setBusy(false);
    }
  }

  if (round.loading && !cur) return <Skeleton rows={4} />;
  if (round.error && !cur) return <ErrorState error={round.error} onRetry={round.reload} />;
  if (!cur) return null;

  const fmt = (n: number) => fmtNumber(n, lang);
  const dl = deadlineState(cur.betStop, now);
  const left = (() => {
    const l = timeLeft(dl.ms);
    return l.d > 0 ? t('bt_leftD', { d: l.d, h: l.h, m: l.m }) : l.h > 0 ? t('bt_leftH', { h: l.h, m: l.m }) : t('bt_leftM', { m: l.m, s: l.s });
  })();
  const shares = (g: BetGame) => percentages(g.totalBets, cur.betCount);
  const progress = pickProgress(cur.games, picks);
  const stake = real ?? cur.maxBet;
  const plan = stakePlan(balance, stake);

  return (
    <>
      {st !== 'none' && (
        <section className="card bt-head" aria-labelledby="bt-h">
          <div className="row between">
            <h2 id="bt-h">{t('bt_title')}</h2>
            <span className="chip">{t('bt_round', { n: cur.round })}</span>
          </div>
          <dl className="facts bt-facts">
            <dt>{t('bt_deadline')}</dt>
            <dd data-testid="bet-deadline">
              {dl.state === 'unknown' ? (
                t('bt_deadlineNone')
              ) : (
                <>
                  {dl.state === 'closed' ? <b>{t('bt_deadlineClosed')}</b> : <b>{left}</b>} · <When iso={cur.betStop} />
                  {dl.state === 'soon' && <span className="chip warn">{t('bt_soon')}</span>}
                </>
              )}
            </dd>
            <dt>{t('bt_potLabel')}</dt>
            <dd data-testid="bet-pot">{fmt(cur.pot)}</dd>
            <dt>{t('bt_stakeLabel')}</dt>
            <dd data-testid="bet-stake">{fmt(cur.maxBet)}</dd>
            <dt>{t('bt_maxWinLabel')}</dt>
            <dd data-testid="bet-maxwin">{fmt(cur.maxWin)}</dd>
          </dl>
          <Notice>
            <span data-testid="bet-stakeline">{t('bt_stakeLine', { n: fmt(cur.maxBet) })}</span> <span className="muted">{t('bt_stakeFixed')}</span>
          </Notice>
          {st === 'open' && <p className="muted">{t('bt_allRule')}</p>}
          <p className="muted">{cur.betCount > 0 ? t('bt_betCount', { n: cur.betCount }) : t('bt_noBetsYet')}</p>
        </section>
      )}

      {st === 'none' && (
        <section className="card" aria-labelledby="bt-none-h">
          <h2 id="bt-none-h">{t('bt_stateNone')}</h2>
          <p className="muted">{t('bt_stateNoneHelp')}</p>
        </section>
      )}
      {st === 'bet' && <Notice tone="ok">{t('bt_stateBet')}</Notice>}
      {st === 'closed' && <Notice tone="warn">{t('bt_stateClosed')}</Notice>}
      {st === 'played' && <Notice>{t('bt_statePlayed')}</Notice>}

      {st !== 'none' && (
        <ul className="bt-games" aria-label={t('bt_title')}>
          {cur.games.map((g) => (
            <GameCard
              key={g.gameId}
              g={g}
              pick={picks[g.gameId]}
              onPick={st === 'open' ? (c) => pick(g, c) : undefined}
              shares={shares(g)}
              myTeamId={teamId}
            />
          ))}
        </ul>
      )}

      {st === 'played' && (
        <section className="card" aria-labelledby="bt-res-h">
          <h2 id="bt-res-h">{t('bt_resultsTitle')}</h2>
          <ResultBlock r={cur} myTeamId={teamId} myName={myName} />
        </section>
      )}

      <section className="card" aria-labelledby="bt-last-h" data-testid="bet-last">
        <h2 id="bt-last-h">{t('bt_lastTitle')}</h2>
        {last.loading && !last.data ? (
          <Skeleton rows={2} />
        ) : last.error ? (
          <ErrorState error={last.error} onRetry={last.reload} />
        ) : !last.data || isEmptyRound(last.data) ? (
          <p className="muted">{t('bt_lastNone')}</p>
        ) : (
          <>
            <p className="muted">
              {t('bt_round', { n: last.data.round })} · {t('bt_potLabel')}: {fmt(last.data.pot)}
            </p>
            <ul className="bt-games flat">
              {last.data.games.map((g) => (
                <GameCard key={g.gameId} g={g} shares={percentages(g.totalBets, last.data?.betCount ?? 0)} myTeamId={teamId} flat />
              ))}
            </ul>
            <ResultBlock r={last.data} myTeamId={teamId} myName={myName} />
          </>
        )}
      </section>

      {st === 'open' && <BetBar chosen={progress.chosen} total={progress.total} ok={canBet(cur, picks, now)} onBet={openConfirm} />}

      <Sheet
        open={confirm}
        onClose={() => !busy && setConfirm(false)}
        title={t('bt_sheetTitle')}
        footer={
          <>
            {err && (
              <Notice tone="bad">
                <span data-testid="bet-error">{err.text}</span>
              </Notice>
            )}
            {err && err.kind === 'reload' && (
              <button type="button" className="btn block" disabled={busy} onClick={reloadRound}>
                {t('bt_reloadRound')}
              </button>
            )}
            <button type="button" className="btn block" autoFocus disabled={busy} onClick={() => setConfirm(false)}>
              {t('cancel')}
            </button>
            <button type="button" className="btn primary block" disabled={busy || !plan.enough} onClick={() => void submit()}>
              {busy ? t('bt_busy') : t('bt_confirmGo', { n: fmt(stake) })}
            </button>
          </>
        }
      >
        <p>{t('bt_sheetIntro')}</p>
        <ol className="bt-picklist" data-testid="bet-picklist">
          {cur.games.map((g) => {
            const c = picks[g.gameId];
            return (
              <li key={g.gameId}>
                <span>
                  {g.homeTeam.name} – {g.awayTeam.name}
                </span>
                <b>{c ? `${SYM[c]} · ${choiceWords(g, c, t)}` : '?'}</b>
              </li>
            );
          })}
        </ol>
        <dl className="facts bt-facts">
          <dt>{t('bt_stakeLabel')}</dt>
          <dd data-testid="bet-sheet-stake">{fmt(stake)}</dd>
          <dt>{t('bt_balanceRow')}</dt>
          <dd data-testid="bet-sheet-balance">{plan.before === null || plan.after === null ? t('bt_balanceUnknown') : t('bt_balanceVal', { before: fmt(plan.before), after: fmt(plan.after) })}</dd>
        </dl>
        <p className="muted">{t('bt_stakeLine', { n: fmt(stake) })}</p>
        <Notice tone="warn">{t('bt_final')}</Notice>
        {!plan.enough && <Notice tone="bad">{t('bt_noFunds', { n: fmt(stake) })}</Notice>}
      </Sheet>
    </>
  );
}

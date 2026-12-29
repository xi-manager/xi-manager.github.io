import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, type Player } from '../api';
import { PlayerCard, usePosName } from '../components/PlayerCard';
import { EmptyState, ErrorState, Notice, Segmented, Sheet, Skeleton, errorMessage, useToast } from '../components/ui';
import { applyRoles, applySuggestion, diffLineup, rankFormations, suggestRoles, type Change, type Suggestion } from '../domain/bestXI';
import type { RoleKey } from '../domain/roles';
import { SLOT, validateLineup, withPlayers } from '../domain/lineup';
import { useI18n, type Key } from '../i18n';
import { useAsync } from '../state/hooks';
import { useSession } from '../state/session';

const ROLE_LABEL: Record<RoleKey, Key> = { captain: 'captain', freeKicker: 'roleFreeKicker', penaltyTaker: 'rolePenaltyTaker', playMaker: 'rolePlayMaker' };
const SLOT_KEY: Record<number, Key> = { 1: 'slotGK', 2: 'slotD', 3: 'slotMF', 4: 'slotF', 5: 'slotR', 10: 'slotO' };
const ROWS = [SLOT.GK, SLOT.D, SLOT.MF, SLOT.F];

function ChangeLine({ c }: { c: Change }) {
  const { t } = useI18n();
  return (
    <li>
      {t('y_bxChange', { name: c.player.name.fullName, from: t(SLOT_KEY[c.from] ?? 'slotO'), to: t(SLOT_KEY[c.to] ?? 'slotO') })}
    </li>
  );
}

/**
 * Best-XI suggestion: a proposal per formation (skill first, form as tie-break, preferred position respected), the difference against
 * the lineup you have, and an "Apply" button behind a confirmation. It is NEVER applied by itself and nothing is saved until you confirm.
 */
export function BestXI() {
  const { t } = useI18n();
  const toast = useToast();
  const { session } = useSession();
  const posName = usePosName();
  const q = useAsync(() => api.squad(), [session.activeTeamId]);
  const players: Player[] = useMemo(() => q.data?.playerList ?? [], [q.data]);
  const ranked = useMemo(() => rankFormations(players), [players]);
  const [pick, setPick] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [withRoles, setWithRoles] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const sug: Suggestion | undefined = ranked.find((s) => s.formation.id === pick) ?? ranked[0];
  const diff = useMemo(() => (sug ? diffLineup(players, sug) : null), [players, sug]);
  // roles are chosen among the PROPOSED eleven, so the lineup is applied in memory first
  const proposed = useMemo(() => (sug ? applySuggestion(players, q.data?.positions, sug) : players), [players, q.data, sug]);
  const roleProps = useMemo(() => (sug ? suggestRoles(proposed) : []), [proposed, sug]);
  const roleChanges = roleProps.filter((r) => r.changed);
  const nothing = !diff || (diff.same && (!withRoles || roleChanges.length === 0));

  if (q.loading && !q.data) return <Skeleton rows={4} />;
  if (q.error) return <ErrorState error={q.error} onRetry={q.reload} />;
  if (players.length === 0) return <EmptyState title={t('emptySquad')} />;
  if (!sug || !diff || !q.data) return <EmptyState title={t('y_bxImpossible')} help={t('y_bxImpossibleHelp')} action={<Link to="/squad" className="btn">{t('openSquad')}</Link>} />;
  const model = q.data;
  const byId = new Map(players.map((p) => [p.playerId, p]));
  const xiPlayers = (slot: number): Player[] =>
    [...sug.xi.entries()]
      .filter(([, s]) => s === slot)
      .map(([id]) => byId.get(id) as Player)
      .sort((a, b) => b.skill - a.skill || b.form - a.form || a.playerId - b.playerId);
  const moves = diff.changes.filter((c) => c.from >= 1 && c.from <= 4 && c.to >= 1 && c.to <= 4);

  async function apply() {
    if (!sug) return;
    const next = withRoles ? applyRoles(proposed, roleProps) : proposed;
    if (validateLineup(next).length > 0) {
      setErr(t('y_bxInvalid'));
      return;
    }
    setBusy(true);
    setErr(null);
    try {
      const res = await api.updateSquad(withPlayers(model, next)); // the verified save of the lineup (the whole model)
      if (res.success) {
        toast.show(t('squadSaved'));
        setConfirm(false);
        q.reload();
      } else setErr(res.errorMessage ?? t('errorGeneric')); // the game's own text
    } catch (e) {
      setErr(errorMessage(e, t));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <p className="muted">{t('y_bxIntro')}</p>
      <Segmented<string> legend={t('y_bxFormation')} value={sug.formation.id} onChange={setPick} options={ranked.map((s, i) => ({ value: s.formation.id, label: i === 0 ? `${s.formation.id} ★` : s.formation.id }))} />
      <p className="muted" style={{ fontSize: 'var(--fs-sm)' }}>
        {t('y_bxStarNote')}
      </p>

      <section className="card" aria-labelledby="bx-sum">
        <h2 id="bx-sum">{t('y_bxProposal', { f: sug.formation.id })}</h2>
        <dl className="facts">
          <dt>{t('y_bxSkillSum')}</dt>
          <dd data-testid="bx-skill">{diff.skillNow !== null ? `${diff.skillNow} → ${diff.skillNew}` : diff.skillNew}</dd>
          <dt>{t('y_bxFormAvg')}</dt>
          <dd data-testid="bx-form">{diff.formNow !== null ? `${diff.formNow} → ${diff.formNew}` : diff.formNew}</dd>
          <dt>{t('y_bxOop')}</dt>
          <dd>{sug.outOfPosition}</dd>
        </dl>
        {sug.skippedUnfit.length > 0 && <Notice>{t('y_bxSkipped', { names: sug.skippedUnfit.map((p) => p.name.fullName).join(', ') })}</Notice>}
        {sug.unfitUsed.length > 0 && <Notice tone="warn">{t('y_bxUnfitUsed', { names: sug.unfitUsed.map((p) => p.name.fullName).join(', ') })}</Notice>}
      </section>

      {ROWS.map((slot) => (
        <section key={slot} className="plist" aria-label={t(SLOT_KEY[slot])}>
          <h3>
            {t(SLOT_KEY[slot])} ({xiPlayers(slot).length})
          </h3>
          {xiPlayers(slot).map((p) => (
            <PlayerCard
              key={p.playerId}
              variant="row"
              player={p}
              compactStats
              posId={slot}
              badges={p.prefPlayPosition.id !== slot ? <span className="chip warn">{t('y_bxOutOfPos', { pos: posName(p.prefPlayPosition.id) })}</span> : undefined}
            />
          ))}
        </section>
      ))}

      <section className="card" aria-labelledby="bx-diff">
        <h2 id="bx-diff">{t('y_bxDiff')}</h2>
        {diff.same ? (
          <p>{t('y_bxSame')}</p>
        ) : (
          <div className="stack" data-testid="bx-diff">
            {diff.coming.length > 0 && (
              <>
                <h3>{t('y_bxComing')}</h3>
                <ul>
                  {diff.changes
                    .filter((c) => diff.coming.includes(c.player))
                    .map((c) => (
                      <ChangeLine key={c.player.playerId} c={c} />
                    ))}
                </ul>
              </>
            )}
            {diff.leaving.length > 0 && (
              <>
                <h3>{t('y_bxLeaving')}</h3>
                <ul>
                  {diff.changes
                    .filter((c) => diff.leaving.includes(c.player))
                    .map((c) => (
                      <ChangeLine key={c.player.playerId} c={c} />
                    ))}
                </ul>
              </>
            )}
            {moves.length > 0 && (
              <>
                <h3>{t('y_bxMoves')}</h3>
                <ul>
                  {moves.map((c) => (
                    <ChangeLine key={c.player.playerId} c={c} />
                  ))}
                </ul>
              </>
            )}
          </div>
        )}
        <label className="row" style={{ gap: 'var(--sp-2)', minHeight: 48, alignItems: 'center' }}>
          <input type="checkbox" checked={withRoles} onChange={(e) => setWithRoles(e.target.checked)} data-testid="bx-roles-toggle" />
          <span>{t('y_bxRoles')}</span>
        </label>
        <p className="muted" style={{ fontSize: 'var(--fs-sm)' }}>
          {t('y_bxRolesHelp')}
        </p>
        {withRoles && (
          <div data-testid="bx-roles">
            <h3>{t('y_bxRolesTitle')}</h3>
            <ul>
              {roleProps.map((r) => (
                <li key={r.role}>
                  {r.changed
                    ? t('y_bxRoleChange', { role: t(ROLE_LABEL[r.role]), from: r.current ? r.current.name.fullName : t('y_bxRoleNone'), to: r.player.name.fullName })
                    : t('y_bxRoleKeep', { role: t(ROLE_LABEL[r.role]), to: r.player.name.fullName })}
                </li>
              ))}
            </ul>
          </div>
        )}
        <button type="button" className="btn primary block" disabled={nothing} aria-haspopup="dialog" onClick={() => { setErr(null); setConfirm(true); }}>
          {t('y_bxApply')}
        </button>
        {nothing && <p className="muted">{t('y_bxApplyWhy')}</p>}
        <p className="muted" style={{ fontSize: 'var(--fs-sm)' }}>
          {t('y_bxNever')}
        </p>
      </section>

      <Sheet
        open={confirm}
        onClose={() => setConfirm(false)}
        title={t('y_bxConfirmTitle', { f: sug.formation.id })}
        footer={
          <>
            {err && <Notice tone="bad">{err}</Notice>}
            <button type="button" className="btn primary block" disabled={busy || nothing} onClick={() => void apply()}>
              {busy ? t('saving') : t('y_bxConfirmGo')}
            </button>
            <button type="button" className="btn block" onClick={() => setConfirm(false)}>
              {t('cancel')}
            </button>
          </>
        }
      >
        <p>{t('y_bxConfirmBody', { n: diff.changes.length })}</p>
        <ul data-testid="bx-confirm-list">
          {diff.changes.map((c) => (
            <ChangeLine key={c.player.playerId} c={c} />
          ))}
        </ul>
        {withRoles && roleChanges.length > 0 && (
          <ul data-testid="bx-confirm-roles">
            {roleChanges.map((r) => (
              <li key={r.role}>{t('y_bxRoleChange', { role: t(ROLE_LABEL[r.role]), from: r.current ? r.current.name.fullName : t('y_bxRoleNone'), to: r.player.name.fullName })}</li>
            ))}
          </ul>
        )}
        <p className="muted">{t('y_bxConfirmNote')}</p>
      </Sheet>
    </>
  );
}

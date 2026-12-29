import { useState, type ReactNode } from 'react';
import { api, type Player, type PlayerProfile } from '../api';
import type { Rgb } from '../domain/face';
import { fmtNumber } from '../domain/format';
import { parsePlayerForm } from '../domain/insights';
import { divaWants, isLocked, sellability, shirtChoices, shirtPayload, shirtText, trendArrow } from '../domain/profile';
import { ROLE_KEYS, ROLE_SKILLS, hasRole, roleHolder, suggestRole, type RoleKey } from '../domain/roles';
import { skillName } from '../domain/skills';
import { useI18n, type Key } from '../i18n';
import { useAsync } from '../state/hooks';
import { BarChart, LineChart } from './charts';
import { LockedCard } from './Locked';
import { FaceEditor } from './FaceEditor';
import { PlayerAvatar } from './PlayerAvatar';
import { PosChip } from './PlayerCard';
import { RenamePlayer } from './RenamePlayer';
import { SkillList } from './SkillIcon';
import { PlayerTrend } from './TrendBits';
import { ErrorState, Notice, Sheet, Skeleton, errorMessage } from './ui';

export const ROLE_LABEL: Record<RoleKey, Key> = { captain: 'captain', freeKicker: 'roleFreeKicker', penaltyTaker: 'rolePenaltyTaker', playMaker: 'rolePlayMaker' };

export interface PlayerSheetProps {
  player: Player | null;
  /** The whole (editable) squad: role holders and suggestions are computed from it. */
  players: Player[];
  open: boolean;
  onClose: () => void;
  /** Present = roles can be edited here (saved with the squad). Absent = read-only view. */
  onSetRole?: (role: RoleKey, playerId: number | null) => void;
  /** Present = the shirt number picker is offered; called after the server accepted the change. */
  onShirtSaved?: (playerId: number, shirtNumber: number) => void;
  /** e.g. the "Move to" buttons (before roles). */
  actions?: ReactNode;
  /** e.g. the "Swap with" list (after the profile). */
  children?: ReactNode;
  /** chip(s) next to the basic facts, e.g. the current slot */
  headline?: ReactNode;
  /**
   * Offer "Editar cara" (free options only). Only for players of the ACTIVE team: opponents and market items never get it.
   * Default: true when the sheet edits my own players (`onShirtSaved` present), false otherwise.
   */
  faceEditable?: boolean;
  /** Kit colour of the team (face preview). */
  teamColor?: Rgb;
  /** Present = the history sparklines (skill / form over time) of this MY player are shown; the id of the team that owns him. */
  trendTeamId?: number;
}

/** Bottom sheet with everything the game tells about one of MY players (profile loads lazily). */
export function PlayerSheet({ player, players, open, onClose, onSetRole, onShirtSaved, actions, children, headline, faceEditable, teamColor, trendTeamId }: PlayerSheetProps) {
  const { t } = useI18n();
  const [faceOpen, setFaceOpen] = useState(false);
  const [renamed, setRenamed] = useState<{ id: number; name: string } | null>(null); // a paid rename done in this sheet (the list shows it after a refresh)
  const canEditFace = faceEditable ?? onShirtSaved !== undefined;
  const shownName = player && renamed && renamed.id === player.playerId ? renamed.name : (player?.name.fullName ?? '');
  const close = () => {
    setFaceOpen(false);
    onClose();
  };
  return (
    <Sheet
      open={open && player !== null}
      onClose={close}
      title={shownName}
      pane
    >
      {player && (
        <>
          <Basics player={player} headline={headline} teamColor={teamColor} onEditFace={canEditFace ? () => setFaceOpen(true) : undefined} />
          {canEditFace && <FaceEditor key={player.playerId} open={faceOpen} onClose={() => setFaceOpen(false)} playerId={player.playerId} name={player.name.fullName} age={player.age} shirt={teamColor} />}
          <section className="stack" aria-labelledby="ps-skills">
            <h3 id="ps-skills">{t('skillsHeading')}</h3>
            <SkillList ids={player.specialSkills} />
          </section>
          {actions}
          <RolesBlock player={player} players={players} onSetRole={onSetRole} />
          <ProfileSection key={player.playerId} player={player} onShirtSaved={onShirtSaved} onRenamed={(name) => setRenamed({ id: player.playerId, name })} />
          {trendTeamId !== undefined && <PlayerTrend key={`trend-${player.playerId}`} teamId={trendTeamId} playerId={player.playerId} />}
          {children}
        </>
      )}
    </Sheet>
  );
}

function Basics({ player, headline, teamColor, onEditFace }: { player: Player; headline?: ReactNode; teamColor?: Rgb; onEditFace?: () => void }) {
  const { t } = useI18n();
  const trend = trendArrow(player.formTrend);
  const trendWord = trend ? (trend.kind === 'up' ? t('trendUp') : trend.kind === 'down' ? t('trendDown') : t('trendFlat')) : '';
  return (
    <>
      <div className="ps-hero">
        <PlayerAvatar playerId={player.playerId} name={player.name.fullName} size={96} shirt={teamColor} age={player.age} />
        <div className="stack">
          <span className="ps-big" aria-hidden="true">
            {player.skill}
          </span>
          <PosChip id={player.prefPlayPosition?.id} />
          {onEditFace && (
            <button type="button" className="btn" aria-haspopup="dialog" onClick={onEditFace}>
              {t('faceEdit')}
            </button>
          )}
        </div>
      </div>
      <BasicsStats player={player} headline={headline} trendWord={trendWord} trend={trend} />
    </>
  );
}

function BasicsStats({ player, headline, trendWord, trend }: { player: Player; headline?: ReactNode; trendWord: string; trend: ReturnType<typeof trendArrow> }) {
  const { t } = useI18n();
  return (
    <div className="stats">
      {headline}
      <span>
        {t('shirtNo')} <b>{shirtText(player.shirtNumber)}</b>
      </span>
      <span>
        {t('skill')} <b>{player.skill}</b>
      </span>
      <span>
        {t('form')}{' '}
        <b>
          {player.form}
          {trend && (
            <>
              {' '}
              <span aria-hidden="true">{trend.glyph}</span>
              <span className="vh"> {trendWord}</span>
            </>
          )}
        </b>
      </span>
      <span>{t('ageYears', { n: player.age })}</span>
      {player.status.type !== 10 && player.status.text && <span className="chip warn">{player.status.text}</span>}
    </div>
  );
}

/* ------------------------------ roles ------------------------------ */

function RolesBlock({ player, players, onSetRole }: { player: Player; players: Player[]; onSetRole?: PlayerSheetProps['onSetRole'] }) {
  const { t, lang } = useI18n();
  const [sugg, setSugg] = useState<RoleKey | null>(null);
  return (
    <section className="stack" aria-labelledby="ps-roles">
      <h3 id="ps-roles">{t('rolesTitle')}</h3>
      {ROLE_KEYS.map((role) => {
        const holder = roleHolder(players, role);
        const mine = hasRole(player, role);
        const label = t(ROLE_LABEL[role]);
        const s = sugg === role ? suggestRole(players, role) : null;
        return (
          <div key={role} className="rolerow">
            <div className="row">
              {onSetRole ? (
                <button type="button" className="btn grow" aria-pressed={mine} onClick={() => onSetRole(role, mine ? null : player.playerId)}>
                  {label}
                </button>
              ) : (
                <span className={`chip grow ${mine ? 'ok' : ''}`}>{label}</span>
              )}
              <button
                type="button"
                className="btn ghost"
                aria-expanded={sugg === role}
                aria-label={`${t('roleSuggest')}: ${label}`}
                onClick={() => setSugg(sugg === role ? null : role)}
              >
                {t('roleSuggest')}
              </button>
            </div>
            <span className="muted" style={{ fontSize: 'var(--fs-sm)' }}>
              {t('roleHolder', { name: holder ? holder.name.fullName : t('roleNobody') })}
            </span>
            {sugg === role && (
              <Notice>
                <span className="stack">
                  {s ? (
                    <>
                      <span>{t('roleSuggestion', { name: s.player.name.fullName, lvl: s.player.skill, skill: skillName(s.skillId, lang) })}</span>
                      {onSetRole && !hasRole(s.player, role) && (
                        <button type="button" className="btn" onClick={() => onSetRole(role, s.player.playerId)}>
                          {t('rolePick', { name: s.player.name.fullName })}
                        </button>
                      )}
                    </>
                  ) : (
                    <span>{t('roleSuggestNone', { skill: ROLE_SKILLS[role].map((id) => skillName(id, lang)).join(' / ') })}</span>
                  )}
                </span>
              </Notice>
            )}
          </div>
        );
      })}
      {onSetRole && <p className="muted" style={{ fontSize: 'var(--fs-sm)' }}>{t('roleSaveNote')}</p>}
    </section>
  );
}

/* ----------------------------- profile ----------------------------- */

function ProfileSection({ player, onShirtSaved, onRenamed }: { player: Player; onShirtSaved?: PlayerSheetProps['onShirtSaved']; onRenamed?: (name: string) => void }) {
  const { t, lang } = useI18n();
  const prof = useAsync(async () => api.playerProfile(player.playerId), [player.playerId]);
  const stats = useAsync(async () => api.playerLeagueStats(player.playerId), [player.playerId]);
  const form = useAsync(async () => api.playerForm(player.playerId), [player.playerId]);
  const [shirt, setShirt] = useState<number | null>(null); // number saved in this sheet

  let body: ReactNode;
  if (prof.loading && !prof.data) body = <Skeleton rows={2} />;
  else if (prof.error) body = <ErrorState error={prof.error} onRetry={prof.reload} />;
  else if (isLocked(prof.data)) body = <LockedCard what={t('profileTitle')} staff={prof.data.requiredStaff} />;
  else if (prof.data) {
    const p: PlayerProfile = shirt === null ? prof.data : { ...prof.data, shirtNumber: shirt };
    const wants = divaWants(p);
    const sale = sellability(p);
    const kick = p.kickableStatus;
    body = (
      <>
        {wants !== null && <Notice tone="warn">{t('divaWants', { n: wants })}</Notice>}
        <dl className="facts">
          {typeof p.avgForm === 'number' && (
            <>
              <dt>{t('avgForm')}</dt>
              <dd>{p.avgForm}</dd>
            </>
          )}
          {typeof p.value === 'number' && (
            <>
              <dt>{t('value')}</dt>
              <dd>{fmtNumber(p.value, lang)}</dd>
            </>
          )}
          {p.status?.text && (
            <>
              <dt>{t('statusLabel')}</dt>
              <dd>{p.status.text}</dd>
            </>
          )}
          {typeof p.favoriteNumber === 'number' && p.favoriteNumber > 0 && (
            <>
              <dt>{t('favNumber')}</dt>
              <dd>{p.favoriteNumber}</dd>
            </>
          )}
          {p.worksBestName && (
            <>
              <dt>{t('worksBest')}</dt>
              <dd>{p.worksBestName}</dd>
            </>
          )}
          {p.worksWorstName && (
            <>
              <dt>{t('worksWorst')}</dt>
              <dd>{p.worksWorstName}</dd>
            </>
          )}
          {p.compatText && (
            <>
              <dt>{t('compat')}</dt>
              <dd>{p.compatText}</dd>
            </>
          )}
          {typeof p.lastPerformance === 'number' && (
            <>
              <dt>{t('lastRating')}</dt>
              <dd>{p.lastPerformance}</dd>
            </>
          )}
          {typeof p.bestPerformance === 'number' && (
            <>
              <dt>{t('bestRating')}</dt>
              <dd>{p.bestPerformance}</dd>
            </>
          )}
          {typeof p.totalGamesPlayed === 'number' && (
            <>
              <dt>{t('gamesTotal')}</dt>
              <dd>{p.totalGamesPlayed}</dd>
            </>
          )}
        </dl>
        {sale.ok ? (
          <p className="muted">{t('transferOk')}</p>
        ) : (
          <Notice tone="warn">
            <span className="stack">
              <b>{t('transferBlocked')}</b>
              {sale.message && <span>{sale.message}</span>}
            </span>
          </Notice>
        )}
        {kick && <p className="muted">{kick.success ? t('kickableYes') : t('kickableInfo', { msg: kick.errorMessage ?? kick.infoMessage ?? '' })}</p>}
        {onShirtSaved && (
          <ShirtPicker
            profile={p}
            onSaved={(n) => {
              setShirt(n);
              onShirtSaved(player.playerId, n);
            }}
          />
        )}
        {onShirtSaved && <RenamePlayer profile={p} onRenamed={(name) => { onRenamed?.(name); prof.reload(); }} />}
      </>
    );
  }

  let statsBody: ReactNode = null;
  if (stats.loading && !stats.data) statsBody = <Skeleton rows={1} />;
  else if (stats.error) statsBody = <p className="muted">{t('statsUnavailable')}</p>;
  else if (isLocked(stats.data)) statsBody = <LockedCard what={t('seasonsStats')} staff={stats.data.requiredStaff} />;
  else if (stats.data && (stats.data.seasons ?? []).length > 0) {
    const seasons = [...(stats.data.seasons ?? [])].sort((a, b) => b.season - a.season);
    const sum = (f: (s: (typeof seasons)[number]) => number) => seasons.reduce((a, s) => a + f(s), 0);
    const chartSeasons = [...seasons].reverse(); // oldest first
    statsBody = (
      <>
      <div className="table-wrap">
        <table className="league" aria-label={t('seasonsStats')}>
          <thead>
            <tr>
              <th scope="col">{t('colSeason')}</th>
              <th scope="col">{t('colP')}</th>
              <th scope="col">{t('goalsShort')}</th>
              <th scope="col">{t('assistsShort')}</th>
              <th scope="col">{t('colYellowShort')}</th>
              <th scope="col">{t('colRedShort')}</th>
            </tr>
          </thead>
          <tbody>
            {seasons.map((s) => (
              <tr key={s.season}>
                <td>{s.season}</td>
                <td>{s.gamesPlayed}</td>
                <td>{s.goals}</td>
                <td>{s.assists}</td>
                <td>{s.yellows}</td>
                <td>{s.reds}</td>
              </tr>
            ))}
            <tr>
              <th scope="row">Σ</th>
              <td>{sum((s) => s.gamesPlayed)}</td>
              <td>{sum((s) => s.goals)}</td>
              <td>{sum((s) => s.assists)}</td>
              <td>{sum((s) => s.yellows)}</td>
              <td>{sum((s) => s.reds)}</td>
            </tr>
          </tbody>
        </table>
      </div>
      {chartSeasons.length >= 2 && (
        <BarChart
          title={t('goalsAssistsChart')}
          desc={t('goalsAssistsDesc', { n: chartSeasons.length })}
          orientation="vertical"
          series={[t('goalsShort'), t('assistsShort')]}
          items={chartSeasons.map((s) => ({ label: String(s.season), values: [s.goals, s.assists] }))}
        />
      )}
      </>
    );
  } else if (stats.data) statsBody = <p className="muted">{t('noLeagueStats')}</p>;

  let formBody: ReactNode = null;
  if (isLocked(form.data)) formBody = <LockedCard what={t('formChartTitle')} staff={form.data.requiredStaff} />;
  else if (form.data) {
    const pf = parsePlayerForm(form.data);
    if (pf && pf.values.length > 0) {
      const n = pf.values.length;
      formBody = (
        <LineChart
          title={t('formChartTitle')}
          desc={t('formChartDesc', { n, from: pf.values[0], to: pf.values[n - 1], avg: pf.averageForm ?? '?' })}
          labels={pf.values.map((_, i) => (i === n - 1 ? t('formNow') : `-${n - 1 - i}`))}
          series={[{ name: t('form'), values: pf.values }]}
          reference={pf.averageForm !== null ? { label: t('formAverage', { n: pf.averageForm }), value: pf.averageForm } : undefined}
        />
      );
    }
  }

  return (
    <>
      <section className="stack" aria-labelledby="ps-profile">
        <h3 id="ps-profile">{t('profileTitle')}</h3>
        {body}
      </section>
      {formBody && (
        <section className="stack" aria-labelledby="ps-form">
          <h3 id="ps-form">{t('formChartTitle')}</h3>
          {formBody}
        </section>
      )}
      <section className="stack" aria-labelledby="ps-stats">
        <h3 id="ps-stats">{t('seasonsStats')}</h3>
        {statsBody}
      </section>
    </>
  );
}

/* --------------------------- shirt number --------------------------- */

function ShirtPicker({ profile, onSaved }: { profile: PlayerProfile; onSaved: (n: number) => void }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const free = useAsync(async () => (open ? api.shirtNumbers() : []), [open]);
  const [pick, setPick] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [okN, setOkN] = useState<number | null>(null);
  const choices = shirtChoices(free.data ?? [], profile.shirtNumber);
  const value = pick ?? profile.shirtNumber;

  async function save() {
    setBusy(true);
    setErr(null);
    setOkN(null);
    try {
      // The original app POSTs the whole edited playerProfile; we do the same with only shirtNumber changed.
      const res = await api.changeShirtNumber(shirtPayload(profile, value));
      if (res.success) {
        setOkN(value);
        onSaved(value);
      } else setErr(res.errorMessage ?? t('errorGeneric')); // server text, verbatim
    } catch (e) {
      setErr(errorMessage(e, t));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="stack shirtpicker">
      <div className="row between">
        <span>
          {t('shirtCurrent')} <b>{shirtText(profile.shirtNumber)}</b>
        </span>
        {!open && (
          <button type="button" className="btn" onClick={() => setOpen(true)}>
            {t('shirtChange')}
          </button>
        )}
      </div>
      {open && (
        <>
          <div className="field">
            <label htmlFor="shirt-pick">{t('shirtPick')}</label>
            <select id="shirt-pick" className="input" value={value} disabled={free.loading && !free.data} onChange={(e) => setPick(Number(e.target.value))}>
              {profile.shirtNumber <= 0 && <option value={0}>-</option>}
              {choices.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
            {free.loading && !free.data && <span className="muted">{t('shirtLoading')}</span>}
            {free.error && <span className="chip bad">{errorMessage(free.error, t)}</span>}
          </div>
          <button type="button" className="btn primary" disabled={busy || value <= 0 || value === profile.shirtNumber} onClick={() => void save()}>
            {busy ? t('saving') : t('shirtSave')}
          </button>
          <p className="muted" style={{ fontSize: 'var(--fs-sm)' }}>
            {t('shirtImmediate')}
          </p>
          {err && <Notice tone="bad">{err}</Notice>}
          {okN !== null && <Notice tone="ok">{t('shirtSaved', { n: okN })}</Notice>}
        </>
      )}
    </div>
  );
}

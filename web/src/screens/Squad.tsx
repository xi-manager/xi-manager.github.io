import { useEffect, useMemo, useRef, useState } from 'react';
import { api, type Player } from '../api';
import { ALL_SLOTS, SLOT, formationLabel, groupOf, isInXI, sameLineup, setSlot, swapPlayers, validateLineup, withPlayers } from '../domain/lineup';
import { teamRgb } from '../domain/face';
import { shirtText } from '../domain/profile';
import { sameRoles, setRole, type RoleKey } from '../domain/roles';
import { useI18n, type Key } from '../i18n';
import { useAsync } from '../state/hooks';
import { useSession } from '../state/session';
import { EmptyState, ErrorState, Notice, SaveBar, Skeleton, errorMessage, useToast } from '../components/ui';
import { PitchBoard, PlayerToken } from '../components/PitchBoard';
import { PlayerSheet } from '../components/PlayerSheet';
import { PlayerCard } from '../components/PlayerCard';
import { BarChart } from '../components/charts';
import { SkillLegend } from '../components/SkillIcon';
import { ageDistribution, skillByPosition } from '../domain/squadCharts';

const SHORT: Record<number, Key> = { 1: 'shortGK', 2: 'shortD', 3: 'shortMF', 4: 'shortF', 5: 'shortR', 10: 'shortO' };
const LONG: Record<number, Key> = { 1: 'slotGK', 2: 'slotD', 3: 'slotMF', 4: 'slotF', 5: 'slotR', 10: 'slotO' };

export function Squad() {
  const { t } = useI18n();
  const toast = useToast();
  const { session } = useSession();
  const q = useAsync(() => api.squad(), [session.activeTeamId]);
  const shirt = useMemo(() => teamRgb(session.activeTeamId ?? 0), [session.activeTeamId]);
  const [players, setPlayers] = useState<Player[]>([]);
  const [picked, setPicked] = useState<number | null>(null); // player whose sheet is open
  const [saving, setSaving] = useState(false);
  // Shirt numbers are saved straight to the game (changeShirtNumber), not with the squad: remember them locally so the
  // unsaved lineup is not thrown away by a reload and "Discard" does not bring the old number back.
  const [shirtPatch, setShirtPatch] = useState<Record<number, number>>({});
  const keepSheet = useRef(false); // a shirt-number refresh must not close the sheet that just confirmed it

  // (Re)load the editable copy only when a NEW server model arrives (first load, team switch, after a save).
  useEffect(() => {
    if (q.data) setPlayers(structuredClone(q.data.playerList));
    setShirtPatch({});
    if (keepSheet.current) keepSheet.current = false;
    else setPicked(null);
  }, [q.data]);

  const original = useMemo(() => (q.data?.playerList ?? []).map((p) => (shirtPatch[p.playerId] !== undefined ? { ...p, shirtNumber: shirtPatch[p.playerId] } : p)), [q.data, shirtPatch]);
  const originalSlot = useMemo(() => new Map(original.map((p) => [p.playerId, p.lineupPosition.id])), [original]);
  const dirty = q.data ? !sameLineup(players, original) || !sameRoles(players, original) : false;
  const issues = useMemo(() => validateLineup(players), [players]);
  const formation = formationLabel(players);
  const xiCount = players.filter(isInXI).length;
  const pickedPlayer = players.find((p) => p.playerId === picked) ?? null;
  const changed = (p: Player) => dirty && originalSlot.get(p.playerId) !== p.lineupPosition.id;

  function moveTo(slotId: number) {
    if (!pickedPlayer) return;
    if (pickedPlayer.lineupPosition.id !== slotId) {
      setPlayers((ps) => setSlot(ps, q.data?.positions, pickedPlayer.playerId, slotId));
      toast.show(t('movedTo', { a: pickedPlayer.name.fullName, pos: t(LONG[slotId] ?? 'slotO') }));
    }
    setPicked(null);
  }

  function swapWith(other: Player) {
    if (!pickedPlayer) return;
    setPlayers((ps) => swapPlayers(ps, pickedPlayer.playerId, other.playerId));
    toast.show(t('swapped', { a: pickedPlayer.name.fullName, b: other.name.fullName }));
    setPicked(null);
  }

  /** Roles are part of the squad model: changed locally (one holder per role), saved with the Save button. */
  function applyRole(role: RoleKey, playerId: number | null) {
    setPlayers((ps) => setRole(ps, role, playerId));
  }

  function shirtSaved(playerId: number, n: number) {
    setPlayers((ps) => ps.map((p) => (p.playerId === playerId ? { ...p, shirtNumber: n } : p)));
    setShirtPatch((m) => ({ ...m, [playerId]: n }));
    if (!dirty) {
      keepSheet.current = true;
      q.reload(); // nothing unsaved: simply refresh from the server
    }
  }

  async function save() {
    if (!q.data || issues.length) return;
    setSaving(true);
    try {
      const res = await api.updateSquad(withPlayers(q.data, players));
      if (res.success) {
        toast.show(t('squadSaved'));
        q.reload();
      } else {
        toast.show(res.errorMessage ?? t('errorGeneric'), 'bad'); // server message, verbatim
      }
    } catch (e) {
      toast.show(errorMessage(e, t), 'bad');
    } finally {
      setSaving(false);
    }
  }

  if (q.loading && !q.data) return <Skeleton rows={4} />;
  if (q.error) return <ErrorState error={q.error} onRetry={q.reload} />;
  if (!q.data || players.length === 0) return <EmptyState title={t('emptySquad')} />;

  const rowsTopDown = [SLOT.F, SLOT.MF, SLOT.D, SLOT.GK];
  const sortByName = (a: Player, b: Player) => a.name.fullName.localeCompare(b.name.fullName);
  const groups: { key: 'xi' | 'reserve' | 'out'; label: Key }[] = [
    { key: 'xi', label: 'groupXI' },
    { key: 'reserve', label: 'groupReserve' },
    { key: 'out', label: 'groupOut' },
  ];
  // Swap candidates: everybody else, XI first (by slot), then reserves, then the rest.
  const candidates = pickedPlayer ? players.filter((p) => p.playerId !== pickedPlayer.playerId).sort((a, b) => a.lineupPosition.id - b.lineupPosition.id || sortByName(a, b)) : [];

  return (
    <>
      <Notice>{t('serverNoteSquad')}</Notice>
      <div className="row between">
        <p className="muted grow">{t('tapPlayerHelp')}</p>
        <SkillLegend />
      </div>

      <section className="card" aria-labelledby="val-h">
        <h2 id="val-h" className="vh">
          {t('squadTitle')}
        </h2>
        <div className="row">
          <span className={`chip ${xiCount === 11 ? 'ok' : 'bad'}`}>{t('xiCount', { n: xiCount })}</span>
          <span className={`chip ${issues.some((i) => i.code === 'no_gk') ? 'bad' : 'ok'}`}>{issues.some((i) => i.code === 'no_gk') ? t('needGk') : t('gkOk')}</span>
          {formation && <span className="chip">{t('formation', { f: formation })}</span>}
          {dirty && <span className="chip warn">{t('unsaved')}</span>}
        </div>
        {issues.map((i) => (
          <p key={i.code} className="notice bad" role="status">
            {i.code === 'xi_count' ? t('needEleven', { n: i.count }) : t('needGk')}
          </p>
        ))}
      </section>

      <div className="two">
        <section aria-label={t('pitchLabel')}>
          <PitchBoard
            ariaLabel={t('pitchLabel')}
            topLabel={t('goalOpp')}
            bottomLabel={t('goalOwn')}
            rows={rowsTopDown.map((slot) =>
              players
                .filter((p) => p.lineupPosition.id === slot)
                .sort(sortByName)
                .map((p) => (
                  <PlayerToken
                    key={p.playerId}
                    player={p}
                    teamColor={shirt}
                    changed={changed(p)}
                    label={`${p.name.fullName}, ${t(LONG[slot])}, ${t('skill')} ${p.skill}, ${t('shirtNo')} ${shirtText(p.shirtNumber)}${changed(p) ? `, ${t('changedTag')}` : ''}`}
                    onClick={() => setPicked(p.playerId)}
                  />
                )),
            )}
          />
        </section>

        <section aria-label={t('squadTitle')} className="plist">
          {groups.map((g) => {
            const list = players.filter((p) => groupOf(p) === g.key).sort((a, b) => a.lineupPosition.id - b.lineupPosition.id || sortByName(a, b));
            if (list.length === 0) return null;
            return (
              <div key={g.key} className="plist">
                <h3>
                  {t(g.label)} ({list.length})
                </h3>
                {list.map((p) => (
                  <PlayerCard key={p.playerId} variant="row" player={p} teamColor={shirt} changed={changed(p)} onClick={() => setPicked(p.playerId)} />
                ))}
              </div>
            );
          })}
        </section>
      </div>

      <details className="card" open>
        <summary>{t('squadAnalysis')}</summary>
        <BarChart
          title={t('chartSkillByPos')}
          desc={t('chartSkillByPosDesc')}
          orientation="vertical"
          series={[t('skill')]}
          decimals={1}
          items={skillByPosition(players).map((r) => ({ label: t(SHORT[r.pos]), values: [r.avg ?? 0] }))}
        />
        <BarChart
          title={t('chartAges')}
          desc={t('chartAgesDesc', { n: players.length })}
          orientation="vertical"
          series={[t('chartPlayers')]}
          items={ageDistribution(players).map((b) => ({ label: b.label, values: [b.count] }))}
        />
      </details>


      <SaveBar dirty={dirty} saving={saving} canSave={issues.length === 0} onSave={() => void save()} onDiscard={() => setPlayers(structuredClone(original))} hint={issues.length > 0 ? <span className="muted">{t('fixLineup')}</span> : undefined} />

      <PlayerSheet
        player={pickedPlayer}
        players={players}
        open={pickedPlayer !== null}
        onClose={() => setPicked(null)}
        onSetRole={applyRole}
        onShirtSaved={shirtSaved}
        faceEditable
        trendTeamId={session.activeTeamId}
        teamColor={shirt}
        headline={pickedPlayer ? <span className="chip">{t('currentSlot', { pos: t(LONG[pickedPlayer.lineupPosition.id] ?? 'slotO') })}</span> : undefined}
        actions={
          pickedPlayer && (
            <div className="field" role="group" aria-labelledby="mv-l">
              <span id="mv-l" className="lbl">
                {t('moveTo')}
              </span>
              <div className="slots6">
                {ALL_SLOTS.map((id) => (
                  <button key={id} type="button" className="btn" aria-pressed={pickedPlayer.lineupPosition.id === id} onClick={() => moveTo(id)}>
                    {t(LONG[id])}
                  </button>
                ))}
              </div>
            </div>
          )
        }
      >
        {pickedPlayer && (
          <div className="field" role="group" aria-labelledby="sw-l">
            <span id="sw-l" className="lbl">
              {t('swapWith')}
            </span>
            <div className="plist">
              {candidates.map((p) => (
                <PlayerCard
                  key={p.playerId}
                  variant="row"
                  player={{ ...p, specialSkills: [] }}
                  teamColor={shirt}
                  compactStats
                  posId={p.lineupPosition.id}
                  onClick={() => swapWith(p)}
                  end={
                    <span className="muted" aria-hidden="true">
                      ⇄
                    </span>
                  }
                />
              ))}
            </div>
          </div>
        )}
      </PlayerSheet>
    </>
  );
}

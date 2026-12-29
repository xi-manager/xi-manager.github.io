import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, type Player, type RosterPlayer, type TacticsModel } from '../api';
import { fmtNumber } from '../domain/format';
import { opponentOfNext, skillOf } from '../domain/opponent';
import { shirtText } from '../domain/profile';
import { skillDesc, skillName } from '../domain/skills';
import { tacticHelper, xiOf, type HelperSetting } from '../domain/tacticHelper';
import { FORMATIONS, LEVELS, PLAY_STYLES, TOGGLE_KEYS, currentWinLevel, optionsWith, sameTactics, setNumber, setToggle, setWinMoney, toPayload, type NumericKey, type ToggleKey } from '../domain/tactics';
import { SLOT } from '../domain/lineup';
import { useI18n, type Key } from '../i18n';
import { useAsync } from '../state/hooks';
import { useSession } from '../state/session';
import { ErrorState, Icon, Notice, SaveBar, Segmented, Skeleton, Switch, errorMessage, useToast } from '../components/ui';
import { PitchBoard, PlayerToken } from '../components/PitchBoard';
import { PlayerAvatar } from '../components/PlayerAvatar';
import { PlayerCard, PosChip } from '../components/PlayerCard';
import { PlayerSheet } from '../components/PlayerSheet';
import { teamRgb } from '../domain/face';
import { SkillBadges, SkillIcon, SkillLegend } from '../components/SkillIcon';

const TOGGLE_LABEL: Record<ToggleKey, Key> = { pressure: 'pressure', longball: 'longball', offsideTrap: 'offsideTrap', injurySubs: 'injurySubs', assistantSubs: 'assistantSubs', cheat: 'cheat' };
const SHORT: Record<number, Key> = { 1: 'shortGK', 2: 'shortD', 3: 'shortMF', 4: 'shortF', 5: 'shortR', 10: 'shortO' };
const LONG: Record<number, Key> = { 1: 'slotGK', 2: 'slotD', 3: 'slotMF', 4: 'slotF' };
const SETTING_LABEL: Record<HelperSetting, Key> = { cheat: 'cheat', aggression: 'aggression', pressure: 'pressure', winMoney: 'winMoney', longball: 'longball' };

/** XI ordered GK, D, MF, F (then by name): the order of the "team on the pitch" strip. */
const byLine = (a: Player, b: Player) => a.lineupPosition.id - b.lineupPosition.id || a.name.fullName.localeCompare(b.name.fullName);

export function Tactics() {
  const { t, lang } = useI18n();
  const toast = useToast();
  const { session } = useSession();
  const q = useAsync(() => api.tactics(), [session.activeTeamId]);
  const squad = useAsync(async () => api.squad(), [session.activeTeamId]);
  const [model, setModel] = useState<TacticsModel | null>(null);
  const [saving, setSaving] = useState(false);
  const [detail, setDetail] = useState<number | null>(null);

  // (Re)load the editable copy only when a NEW server model arrives (first load, team switch, after a save).
  useEffect(() => {
    if (q.data) setModel(structuredClone(q.data));
  }, [q.data]);

  const players = squad.data?.playerList ?? [];
  const xi = useMemo(() => xiOf(players).sort(byLine), [players]);
  const shirt = useMemo(() => teamRgb(session.activeTeamId ?? 0), [session.activeTeamId]);

  if (q.loading && !q.data) return <Skeleton rows={4} />;
  if (q.error) return <ErrorState error={q.error} onRetry={q.reload} />;
  if (!q.data || !model) return null;

  const dirty = !sameTactics(model, q.data);
  const num = (key: NumericKey, v: number) => setModel((m) => (m ? setNumber(m, key, v) : m));
  const levelOptions = (key: 'aggression' | 'offence' | 'defence') => optionsWith(LEVELS, model[key]).map((v) => ({ value: v, label: String(v) }));
  const opponent = opponentOfNext(model);
  const levels = model.winMoneyLevels ?? [];
  const winLevel = currentWinLevel(levels, model.winMoney);
  const opp: RosterPlayer[] = [...(model.opponentPlayers ?? [])].sort((a, b) => (a.lineupPosition?.id ?? 99) - (b.lineupPosition?.id ?? 99) || (skillOf(b) ?? -1) - (skillOf(a) ?? -1));
  const detailPlayer = players.find((p) => p.playerId === detail) ?? null;

  async function save() {
    if (!model) return;
    setSaving(true);
    try {
      const res = await api.updateTactics(toPayload(model));
      if (res.success) {
        toast.show(t('tacticsSaved'));
        q.reload();
      } else toast.show(res.errorMessage ?? t('errorGeneric'), 'bad'); // server message, verbatim
    } catch (e) {
      toast.show(errorMessage(e, t), 'bad');
    } finally {
      setSaving(false);
    }
  }

  const stateOf = (s: HelperSetting): string => {
    const onOff = (v: boolean) => `${t(SETTING_LABEL[s])}: ${v ? t('on') : t('off')}`;
    switch (s) {
      case 'cheat':
        return onOff(Boolean(model.cheat));
      case 'pressure':
        return onOff(model.pressure);
      case 'longball':
        return onOff(model.longball);
      case 'aggression':
        return `${t('aggression')}: ${model.aggression}`;
      case 'winMoney':
        return `${t('winMoney')}: ${winLevel ? (winLevel.amount === 0 ? t('winMoneyNone') : fmtNumber(winLevel.amount, lang)) : model.winMoney}`;
    }
  };

  return (
    <>
      {/* always visible while editing: who is on the pitch (number, skill, icons) */}
      <section className="xistrip" aria-label={t('fieldStripTitle')}>
        <div className="xistrip-head">
          <b>{t('fieldStripTitle')}</b>
          <span className="muted">{t('fieldStripCount', { n: xi.length })}</span>
        </div>
        {squad.loading && !squad.data ? (
          <Skeleton rows={1} />
        ) : squad.error ? (
          <p className="muted">{t('helperSquadError')}</p>
        ) : (
          <ul className="xichips">
            {xi.map((p) => (
              <li key={p.playerId}>
                <PlayerCard variant="compact" player={p} teamColor={shirt} onClick={() => setDetail(p.playerId)} label={`${p.name.fullName}, ${t('shirtNo')} ${shirtText(p.shirtNumber)}, ${t('skill')} ${p.skill}`} />
              </li>
            ))}
          </ul>
        )}
      </section>

      <Notice>{t('serverNoteSquad')}</Notice>
      {q.data.defaultTactics && <Notice tone="warn">{t('tacticsDefaultNote')}</Notice>}
      <div className="row between">
        {opponent ? <p className="muted grow">{t('opponent', { name: opponent.name })}</p> : <span className="grow" />}
        {opponent && (
          <Link to={`/opponent/${opponent.id}`} className="btn">
            <Icon name="opponent" /> {t('seeOpponent')}
          </Link>
        )}
      </div>
      <p className="muted">{t('tacticsHelp')}</p>

      <section className="card">
        <Segmented
          legend={t('playStyle')}
          value={model.playStyle}
          onChange={(v) => num('playStyle', v)}
          options={optionsWith(PLAY_STYLES, model.playStyle).map((v) => ({ value: v, label: String(v) }))}
        />
        <div className="row between muted" aria-hidden="true">
          <span>{t('playStyleLow')}</span>
          <span>{t('playStyleHigh')}</span>
        </div>
        <Segmented legend={t('aggression')} value={model.aggression} onChange={(v) => num('aggression', v)} options={levelOptions('aggression')} />
        <Segmented legend={t('offence')} value={model.offence} onChange={(v) => num('offence', v)} options={levelOptions('offence')} />
        <Segmented legend={t('defence')} value={model.defence} onChange={(v) => num('defence', v)} options={levelOptions('defence')} />
      </section>

      <section className="card">
        {TOGGLE_KEYS.map((k) => (
          <Switch key={k} label={t(TOGGLE_LABEL[k])} checked={model[k]} onChange={(v) => setModel((m) => (m ? setToggle(m, k, v) : m))} />
        ))}
      </section>

      <section className="card" aria-labelledby="dirty-h">
        <h2 id="dirty-h" className="vh">
          {t('cheat')}
        </h2>
        <Switch label={t('cheat')} hint={t('cheatHint')} checked={Boolean(model.cheat)} onChange={(v) => setModel((m) => (m ? setToggle(m, 'cheat', v) : m))} />
        {levels.length > 0 && (
          <div className="field">
            <label htmlFor="wm">{t('winMoney')}</label>
            <select id="wm" className="input" value={winLevel?.id ?? ''} onChange={(e) => setModel((m) => (m ? setWinMoney(m, Number(e.target.value)) : m))} aria-describedby="wm-hint">
              {!winLevel && <option value="">{String(model.winMoney)}</option>}
              {levels.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.amount === 0 ? t('winMoneyNone') : fmtNumber(l.amount, lang)}
                </option>
              ))}
            </select>
            <span id="wm-hint" className="muted" style={{ fontSize: 'var(--fs-sm)' }}>
              {t('winMoneyHint')}
            </span>
          </div>
        )}
      </section>

      <section className="card">
        <div className="field">
          <label htmlFor="fp">{t('formationPrep')}</label>
          <select id="fp" className="input" value={model.formationPreperation} onChange={(e) => num('formationPreperation', Number(e.target.value))}>
            {optionsWith(FORMATIONS, model.formationPreperation).map((f) => (
              <option key={f} value={f}>
                {f === 0 ? t('formationNone') : String(f).split('').join('-')}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="mk">{t('markedPlayer')}</label>
          <select id="mk" className="input" value={model.markedPlayerId} onChange={(e) => num('markedPlayerId', Number(e.target.value))}>
            <option value={0}>{t('markedNone')}</option>
            {opp.map((p) => (
              <option key={p.playerId} value={p.playerId}>
                {p.name.fullName} ({skillOf(p) ?? '?'})
              </option>
            ))}
            {model.markedPlayerId !== 0 && !opp.some((p) => p.playerId === model.markedPlayerId) && <option value={model.markedPlayerId}>#{model.markedPlayerId}</option>}
          </select>
        </div>
      </section>

      {/* Information for the owner's decision: counts from the saved XI and the game's own sentences. No predictions. */}
      <section className="card" aria-labelledby="helper-h">
        <div className="row between">
          <h2 id="helper-h">{t('helperTitle')}</h2>
          <SkillLegend />
        </div>
        <p className="muted">{t('helperIntro')}</p>
        {squad.loading && !squad.data ? (
          <Skeleton rows={2} />
        ) : squad.error ? (
          <Notice tone="warn">{t('helperSquadError')}</Notice>
        ) : (
          <ul className="skilllist helper">
            {tacticHelper(players).map((row) => {
              const skill = skillName(row.skillId, lang);
              return (
                <li key={row.skillId} data-count={row.count}>
                  <SkillIcon id={row.skillId} size={28} />
                  <span className="stack">
                    <b>{row.count === 0 ? t('helperZero', { skill }) : row.count === 1 ? t('helperCountOne', { skill }) : t('helperCount', { n: row.count, skill })}</b>
                    {row.count > 0 && <span>{t('helperNames', { names: row.players.map((p) => p.name.fullName).join(', ') })}</span>}
                    <span className="muted" style={{ fontSize: 'var(--fs-sm)' }}>
                      {t('helperRelates', { settings: row.settings.map((s) => t(SETTING_LABEL[s])).join(' / ') })} · {row.settings.map(stateOf).join(' · ')}
                    </span>
                    <span className="muted" style={{ fontSize: 'var(--fs-sm)' }}>
                      {t('skillGameSays')}: {skillDesc(row.skillId, lang)}
                    </span>
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <details className="card" open>
        <summary>{t('fieldPitchTitle')}</summary>
        <PitchBoard
          ariaLabel={t('pitchLabel')}
          topLabel={t('goalOpp')}
          bottomLabel={t('goalOwn')}
          rows={[SLOT.F, SLOT.MF, SLOT.D, SLOT.GK].map((slot) =>
            xi
              .filter((p) => p.lineupPosition.id === slot)
              .map((p) => <PlayerToken key={p.playerId} player={p} teamColor={shirt} label={`${p.name.fullName}, ${t(LONG[slot])}, ${t('skill')} ${p.skill}, ${t('shirtNo')} ${shirtText(p.shirtNumber)}`} onClick={() => setDetail(p.playerId)} />),
          )}
        />
      </details>

      <section className="card" aria-labelledby="opp-h">
        <h2 id="opp-h">{t('opponentPlayersTitle')}</h2>
        {opp.length === 0 ? (
          <p className="muted">{t('opponentNoData')}</p>
        ) : (
          <ul className="plist" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
            {opp.map((p) => {
              const marked = model.markedPlayerId === p.playerId;
              return (
                <li key={p.playerId} className="opprow">
                  <span className="pc-face">
                    <PlayerAvatar playerId={p.playerId} name={p.name.fullName} size={44} />
                    <PosChip id={p.lineupPosition?.id ?? p.prefPlayPosition.id} />
                  </span>
                  <span className="stack">
                    <b>{p.name.fullName}</b>
                    <span className="stats">
                      <span>
                        {t('skill')} <b>{skillOf(p) ?? '?'}</b>
                      </span>
                      <span>{t('ageYears', { n: p.age })}</span>
                    </span>
                    <SkillBadges ids={p.specialSkills} size={18} />
                  </span>
                  <button type="button" className="btn" aria-pressed={marked} aria-label={`${marked ? t('markedNow') : t('markPlayer')}: ${p.name.fullName}`} onClick={() => num('markedPlayerId', marked ? 0 : p.playerId)}>
                    {marked ? t('markedNow') : t('markPlayer')}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>


      <SaveBar dirty={dirty} saving={saving} onSave={() => void save()} onDiscard={() => setModel(structuredClone(q.data as TacticsModel))} />

      <PlayerSheet player={detailPlayer} players={players} open={detailPlayer !== null} onClose={() => setDetail(null)} />
    </>
  );
}

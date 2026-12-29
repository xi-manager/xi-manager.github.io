// Face editor (bottom sheet): live preview with the v2 renderer, one tab per feature, a strip of option previews, colour
// swatches from the game's palette, Reset and Save. FREE OPTIONS ONLY: paid options (cost > 0) and the accessory 61 are
// never offered and never sent; locked free options are shown disabled with the reason. No name editing (costs money).
import { useEffect, useMemo, useState } from 'react';
import { useI18n, type Key } from '../i18n';
import { rgbCss, type Rgb } from '../domain/face';
import {
  FEATURES,
  FaceApiError,
  FaceEditError,
  buildSaveBody,
  effective,
  fetchFaceOptions,
  isDirty,
  saveFace,
  specFromDraft,
  stripFor,
  type Draft,
  type FaceOptions,
  type FeatureKey, allowedColors } from '../domain/faceEditor';
import { invalidateFace, loadFace } from '../domain/faceCache';
import { paletteFor, type PaletteColor, type SwatchGroup } from '../domain/facePalette';
import { FaceArt } from './FaceArt';
import { Notice, Sheet, Skeleton, errorMessage, useToast } from './ui';

const FEATURE_LABEL: Record<FeatureKey, Key> = {
  hair: 'faceFeatHair',
  brows: 'faceFeatBrows',
  eyes: 'faceFeatEyes',
  facial: 'faceFeatFacial',
  accessory: 'faceFeatAccessory',
  skin: 'faceFeatSkin',
};
const NONE_LABEL: Partial<Record<FeatureKey, Key>> = { hair: 'faceNoneHair', facial: 'faceNoneFacial', accessory: 'faceNoneAccessory' };
const GROUP_LABEL: Record<SwatchGroup['key'], Key> = { skin: 'faceColorsSkin', natural: 'faceColorsNatural', fantasy: 'faceColorsFantasy' };

export interface FaceEditorProps {
  open: boolean;
  onClose: () => void;
  playerId: number;
  name: string;
  age?: number;
  shirt?: Rgb;
  /** Called after the game accepted the new face (the cached descriptor is already invalidated). */
  onSaved?: () => void;
}

export function FaceEditor({ open, onClose, playerId, name, age, shirt, onSaved }: FaceEditorProps) {
  const { t } = useI18n();
  const toast = useToast();
  const [options, setOptions] = useState<FaceOptions | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft>({});
  const [tab, setTab] = useState<FeatureKey>('hair');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    setSaveError(null);
    setDraft({});
    setOptions(null);
    fetchFaceOptions(playerId)
      .then((o) => {
        if (!cancelled) setOptions(o);
      })
      .catch((e: unknown) => {
        if (!cancelled) setLoadError(e instanceof FaceApiError && e.status !== 0 ? e.message : errorMessage(e, t));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, playerId, attempt]);

  const tabs = useMemo(() => {
    if (!options) return [];
    return FEATURES.filter((f) => {
      if (f.key === 'skin') return true;
      return options.groups.some((g) => g.type === f.type);
    });
  }, [options]);
  const active = tabs.find((f) => f.key === tab) ?? tabs[0];
  const preview = useMemo(() => (options ? specFromDraft(options, draft) : null), [options, draft]);
  const dirty = options ? isDirty(options, draft) : false;

  function pickOption(type: number, id: number) {
    setSaveError(null);
    setDraft((d) => ({ ...d, [type]: { ...d[type], id } }));
  }
  function pickColor(type: number, colorId: number) {
    setSaveError(null);
    setDraft((d) => ({ ...d, [type]: { ...d[type], colorId } }));
  }

  async function save() {
    if (!options) return;
    let body;
    try {
      body = buildSaveBody(playerId, options, draft);
    } catch (e) {
      setSaveError(e instanceof FaceEditError && e.code === 'nothing' ? t('faceNoChanges') : e instanceof Error ? e.message : t('errorGeneric'));
      return;
    }
    setSaving(true);
    setSaveError(null);
    try {
      const res = await saveFace(body);
      if (!res.success) {
        setSaveError(res.message ?? t('faceSaveFailed')); // the game's text, verbatim
        return;
      }
      invalidateFace(playerId); // every avatar of this player reads the new descriptor
      void loadFace(playerId);
      toast.show(t('faceSaved'));
      onSaved?.();
      onClose();
    } catch (e) {
      setSaveError(e instanceof FaceApiError && e.status !== 0 ? e.message : errorMessage(e, t)); // the server's text, verbatim
    } finally {
      setSaving(false);
    }
  }

  const footer = (
    <div className="fe-foot">
      <p className="muted fe-note">{t('faceSaveNote')}</p>
      <div className="row">
        <button type="button" className="btn" onClick={() => { setDraft({}); setSaveError(null); }} disabled={!dirty || saving}>
          {t('faceReset')}
        </button>
        <button type="button" className="btn primary grow" onClick={() => void save()} disabled={!dirty || saving || !options}>
          {saving ? t('saving') : t('faceSaveBtn')}
        </button>
      </div>
    </div>
  );

  return (
    <Sheet open={open} onClose={onClose} title={t('faceEditTitle', { name })} footer={footer}>
      <div className="fe">
        {loading && <Skeleton rows={3} />}
        {loadError && (
          <div className="stack">
            <Notice tone="bad">{`${t('faceOptionsFailed')} ${loadError}`}</Notice>
            <button type="button" className="btn" onClick={() => setAttempt((n) => n + 1)}>
              {t('retry')}
            </button>
          </div>
        )}
        {options && preview && active && (
          <>
            <div className="fe-top">
              <div className="fe-preview" role="img" aria-label={`${t('facePreview')}: ${name}`}>
                <FaceArt spec={preview} shirt={shirt} size={160} age={age} />
              </div>
              <div className="stack">
                <span className="chip ok">{t('faceFreeOnly')}</span>
                {dirty && <span className="chip warn">{t('faceUnsaved')}</span>}
              </div>
            </div>

            <div className="fe-tabs" role="tablist" aria-label={t('faceFeatures')}>
              {tabs.map((f) => (
                <button key={f.key} type="button" role="tab" id={`fe-tab-${f.key}`} aria-selected={f.key === active.key} aria-controls="fe-panel" className="fe-tab" onClick={() => setTab(f.key)}>
                  {t(FEATURE_LABEL[f.key])}
                </button>
              ))}
            </div>

            <div id="fe-panel" role="tabpanel" aria-labelledby={`fe-tab-${active.key}`} className="stack">
              <FeaturePanel key={active.key} feature={active.key} type={active.type} hasColor={active.color} options={options} draft={draft} shirt={shirt} age={age} onOption={pickOption} onColor={pickColor} />
            </div>
          </>
        )}
        {saveError && <Notice tone="bad">{saveError}</Notice>}
      </div>
    </Sheet>
  );
}

function FeaturePanel({
  feature,
  type,
  hasColor,
  options,
  draft,
  shirt,
  age,
  onOption,
  onColor,
}: {
  feature: FeatureKey;
  type: number;
  hasColor: boolean;
  options: FaceOptions;
  draft: Draft;
  shirt?: Rgb;
  age?: number;
  onOption: (type: number, id: number) => void;
  onColor: (type: number, colorId: number) => void;
}) {
  const { t } = useI18n();
  const strip = useMemo(() => stripFor(options, type), [options, type]);
  const eff = effective(options, draft, type);
  const label = t(FEATURE_LABEL[feature]);
  const noneKey = NONE_LABEL[feature];
  // Skin has a single shape: no strip, only the colour.
  const showStrip = feature !== 'skin' && strip.shown.length > 0;
  const currentRgb = useMemo(() => {
    const c = options.colors.find((x) => x.id === eff.colorId);
    return c ? { r: c.r, g: c.g, b: c.b } : null;
  }, [options.colors, eff.colorId]);
  // Only the colours the game accepts for THIS part (group.colorIds): anything else is refused with "Wrong color posted".
  const allowed = useMemo(() => allowedColors(options, type), [options, type]);
  const groups = useMemo(() => {
    if (!hasColor || allowed.length === 0) return [];
    if (feature === 'skin') return [{ key: 'skin' as const, colors: [...allowed].sort((a, b) => b.r + b.g + b.b - (a.r + a.g + a.b) || a.id - b.id) }];
    return paletteFor(feature === 'eyes' ? 'eyes' : 'hair', allowed, currentRgb);
  }, [hasColor, allowed, feature, currentRgb]);

  return (
    <>
      {showStrip && (
        <div role="group" aria-label={t('faceStripLabel', { feature: label })} className="fe-strip">
          {strip.shown.map((o, i) => {
            const spec = specFromDraft(options, { ...draft, [type]: { ...draft[type], id: o.id } });
            const none = o.id === 0 && noneKey;
            const aria = none ? t('faceOptionNone', { feature: label, none: t(noneKey as Key) }) : t('faceOption', { feature: label, n: i + 1 });
            const selected = eff.id === o.id;
            const locked = o.state === 'locked';
            return (
              <button
                key={o.id}
                type="button"
                className="fe-opt"
                aria-pressed={selected}
                aria-label={locked ? `${aria}, ${t('faceLockedShort')}` : aria}
                aria-describedby={locked ? 'fe-locked-note' : undefined}
                disabled={locked}
                data-option-id={o.id}
                onClick={() => onOption(type, o.id)}
              >
                {spec && <FaceArt spec={spec} shirt={shirt} size={64} age={age} />}
                {none && <span className="fe-optlabel">{t(noneKey as Key)}</span>}
                {locked && <span className="fe-optlabel">{t('faceLockedShort')}</span>}
              </button>
            );
          })}
        </div>
      )}
      {showStrip && strip.shown.some((o) => o.state === 'locked') && (
        <p id="fe-locked-note" className="muted">
          {t('faceLocked')}
        </p>
      )}
      {!showStrip && feature !== 'skin' && <p className="muted">{t('faceNoOptions')}</p>}
      {strip.hidden > 0 && <p className="muted fe-hidden">{t('facePaidHidden', { n: strip.hidden })}</p>}

      {hasColor && (
        <div className="stack">
          <h3 className="fe-h">{t('faceColors')}</h3>
          {groups.length === 0 && <p className="muted">{t('faceNoColors')}</p>}
          {groups.map((g) => (
            <div key={g.key} role="group" aria-label={t(GROUP_LABEL[g.key])} className="stack">
              <span className="lbl">{t(GROUP_LABEL[g.key])}</span>
              <div className="fe-swatches">
                {g.colors.map((c) => (
                  <Swatch key={c.id} color={c} selected={eff.colorId === c.id} label={t('faceColorN', { n: c.id })} onPick={() => onColor(type, c.id)} />
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  );
}

function Swatch({ color, selected, label, onPick }: { color: PaletteColor; selected: boolean; label: string; onPick: () => void }) {
  return (
    <button type="button" className="fe-swatch" aria-pressed={selected} aria-label={label} data-color-id={color.id} onClick={onPick}>
      <span style={{ background: rgbCss(color) }} />
    </button>
  );
}

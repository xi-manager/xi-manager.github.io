// Escritório > Identidade: editor do escudo (type 1) e do equipamento (type 2) with a live preview in OUR own art.
// Free options (cost 0 or unlocked) always work. Options with cost > 0 and unlocked:false are shown with a coin badge and the price:
// they can be chosen only when the paid-actions switch is on, and the save then goes through the "Confirmar gasto" sheet.
import { useEffect, useMemo, useRef, useState } from 'react';
import { api, type CanvasGroup, type CanvasOptions } from '../api';
import { KitArt, OptionThumb, ShieldArt, type PartLook } from '../components/CrestArt';
import { SpendSheet } from '../components/SpendSheet';
import { ErrorState, Notice, Segmented, Skeleton, errorMessage, useToast } from '../components/ui';
import {
  KIT_TYPE,
  SHIELD_TYPE,
  buildSaveBody,
  changesOf,
  colorOf,
  initialSel,
  kindOf,
  optionIndex,
  optionKind,
  paidCount,
  parseCanvas,
  partColors,
  partsOf,
  priceOf,
  saveBlock,
  type PartRole,
  type Sel,
} from '../domain/canvas';
import { useI18n, type Key } from '../i18n';
import { useAsync } from '../state/hooks';
import { useSession } from '../state/session';
import { useWallet } from '../state/wallet';

const PART_LABEL: Record<PartRole, Key> = {
  base: 'x_cvBase',
  pattern: 'x_cvPattern',
  symbol: 'x_cvSymbol',
  ribbon: 'x_cvRibbon',
  shirt: 'x_cvShirt',
  shirtPattern: 'x_cvShirtPattern',
  shorts: 'x_cvShorts',
  shortsPattern: 'x_cvShortsPattern',
  extra: 'x_cvExtra',
};

export function Identity() {
  const { t } = useI18n();
  const [type, setType] = useState<number>(SHIELD_TYPE);
  return (
    <>
      <p className="muted">{t('x_cvIntro')}</p>
      <Segmented<number>
        legend={t('x_cvKind')}
        value={type}
        onChange={setType}
        options={[
          { value: SHIELD_TYPE, label: t('x_cvShield') },
          { value: KIT_TYPE, label: t('x_cvKit') },
        ]}
      />
      <CanvasEditor key={type} type={type} />
    </>
  );
}

function CanvasEditor({ type }: { type: number }) {
  const { t } = useI18n();
  const toast = useToast();
  const { session } = useSession();
  const { wallet } = useWallet();
  const paidOn = wallet?.paidActions === true;
  const q = useAsync(async () => parseCanvas(await api.canvasOptions(type)), [type, session.activeTeamId]);
  const opts = q.data ?? null;
  const [sel, setSel] = useState<Sel>({});
  const [tab, setTab] = useState(0);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [spend, setSpend] = useState(false);
  const loaded = useRef<CanvasOptions | null>(null);
  useEffect(() => {
    if (opts && loaded.current !== opts) {
      loaded.current = opts;
      setSel(initialSel(opts));
      setErr(null);
    }
  }, [opts]);

  const parts = useMemo(() => (opts ? partsOf(type, opts.groups) : []), [opts, type]);
  const look = (role: PartRole): PartLook | null => {
    const p = parts.find((x) => x.role === role);
    if (!p || !opts) return null;
    const s = sel[p.group.type];
    if (!s) return null;
    return { variant: optionIndex(p.group, s.id), color: colorOf(opts, s.colorId) };
  };

  if (q.loading && !q.data) return <Skeleton rows={3} />;
  if (q.error) return <ErrorState error={q.error} onRetry={q.reload} />;
  if (!opts || parts.length === 0) return <Notice>{t('dataNotShown', { what: t('x_cvTitle') })}</Notice>;

  const kind = kindOf(type);
  const active = parts[Math.min(tab, parts.length - 1)];
  const group: CanvasGroup = active.group;
  const cur = sel[group.type] ?? { id: group.items[0]?.id ?? 0, colorId: null };
  const colors = partColors(opts, group);
  const price = priceOf(opts, sel);
  const nPaid = paidCount(opts, sel);
  const dirty = changesOf(opts, sel).length > 0;
  const block = saveBlock(opts, sel, paidOn);
  const hasPaidOptions = opts.groups.some((g) => g.items.some((i) => i.cost > 0 && !i.unlocked));
  const baseLook = look(kind === 'shield' ? 'base' : 'shirt');

  const set = (patch: Partial<{ id: number; colorId: number | null }>) => {
    setErr(null);
    setSel((s) => ({ ...s, [group.type]: { ...(s[group.type] ?? cur), ...patch } }));
  };

  async function save(spent?: number): Promise<{ success: boolean; errorMessage?: string }> {
    const body = buildSaveBody(type, opts as CanvasOptions, sel);
    return api.canvasSave(body, spent);
  }
  async function saveFree() {
    setBusy(true);
    setErr(null);
    try {
      const res = await save();
      if (res.success) {
        toast.show(t('x_cvSaved'));
        q.reload();
      } else setErr(res.errorMessage ?? t('errorGeneric'));
    } catch (e) {
      setErr(errorMessage(e, t));
    } finally {
      setBusy(false);
    }
  }

  const preview =
    kind === 'shield' ? (
      baseLook ? (
        <ShieldArt size={150} label={t('x_cvPreviewLabel')} looks={{ base: baseLook, pattern: look('pattern'), symbol: look('symbol'), ribbon: look('ribbon') }} />
      ) : null
    ) : baseLook && look('shorts') ? (
      <KitArt size={150} label={t('x_cvPreviewLabel')} looks={{ shirt: baseLook, shirtPattern: look('shirtPattern'), shorts: look('shorts') as PartLook, shortsPattern: look('shortsPattern') }} />
    ) : null;

  return (
    <section className="card x-canvas" aria-labelledby="x-cv-h">
      <h2 id="x-cv-h">{kind === 'shield' ? t('x_cvShield') : t('x_cvKit')}</h2>
      <div className="x-preview">
        {preview}
        <div className="stack">
          <span className="chip">{t('x_cvOurArt')}</span>
          {dirty && <span className="chip warn">{t('unsaved')}</span>}
        </div>
      </div>
      <p className="muted">{t('x_cvOurArtNote')}</p>

      <div role="tablist" aria-label={t('x_cvParts')} className="x-tabs">
        {parts.map((p, i) => (
          <button key={p.group.type} type="button" role="tab" aria-selected={i === tab} className="btn" onClick={() => setTab(i)}>
            {p.role === 'extra' ? p.group.name || t(PART_LABEL.extra) : t(PART_LABEL[p.role])}
          </button>
        ))}
      </div>

      <div role="tabpanel" className="stack" aria-label={active.role === 'extra' ? active.group.name : t(PART_LABEL[active.role])}>
        <ul className="x-options" aria-label={t('x_cvOptions')}>
          {group.items.map((it, idx) => {
            const k = optionKind(group, it.id);
            const chosen = cur.id === it.id;
            const lockedByPaid = k === 'paid' && !paidOn && !chosen;
            const name = t('x_cvOption', { n: idx + 1 });
            const priceText = k === 'paid' ? t('x_cvPaidTile', { n: it.cost }) : k === 'owned' ? t('x_cvOwned') : t('x_cvFreeTile');
            return (
              <li key={it.id}>
                <button
                  type="button"
                  className="x-opt"
                  aria-pressed={chosen}
                  disabled={lockedByPaid}
                  aria-label={`${name}: ${priceText}${lockedByPaid ? `. ${t('x_cvNeedsPaid')}` : ''}`}
                  onClick={() => set({ id: it.id })}
                >
                  <OptionThumb role={active.role} variant={idx} color={colorOf(opts, cur.colorId)} />
                  <span className="x-opt-label" aria-hidden="true">
                    {k === 'paid' ? <>🪙 {it.cost}</> : k === 'owned' ? '✓' : ''}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
        {hasPaidOptions && !paidOn && <p className="muted">{t('x_paidOffHint')}</p>}

        {colors.length > 0 && (
          <div className="stack">
            <span className="lbl" id="x-cv-col">
              {t('x_cvColors')}
            </span>
            <ul className="x-swatches" aria-labelledby="x-cv-col">
              {colors.map((c) => (
                <li key={c.id}>
                  <button
                    type="button"
                    className="x-swatch"
                    aria-pressed={cur.colorId === c.id}
                    aria-label={t('x_cvColor', { n: c.id })}
                    style={{ background: `rgb(${c.r}, ${c.g}, ${c.b})` }}
                    onClick={() => set({ colorId: c.id })}
                  />
                </li>
              ))}
            </ul>
            <span className="muted">{t('x_cvColorsNote')}</span>
          </div>
        )}
      </div>

      <div className="stack x-total" role="status" data-testid="canvas-total">
        {price > 0 ? <b>{t('x_cvTotal', { n: price, parts: nPaid })}</b> : <span>{t('x_cvAllFree')}</span>}
      </div>
      {block === 'colour' && <Notice tone="warn">{t('x_cvBlockColour')}</Notice>}
      {block === 'paidOff' && <Notice tone="warn">{t('x_paidOffHint')}</Notice>}
      {err && (
        <Notice tone="bad">
          <span>{err}</span>
        </Notice>
      )}
      <div className="row">
        <button type="button" className="btn" disabled={!dirty || busy} onClick={() => setSel(initialSel(opts))}>
          {t('discard')}
        </button>
        <button
          type="button"
          className="btn primary grow"
          aria-haspopup={price > 0 ? 'dialog' : undefined}
          disabled={block !== null || busy}
          onClick={() => (price > 0 ? setSpend(true) : void saveFree())}
        >
          {busy ? t('saving') : price > 0 ? t('x_cvSavePaid', { n: price }) : t('save')}
        </button>
      </div>
      <p className="muted">{t('x_cvFreeNote')}</p>

      <SpendSheet
        open={spend}
        onClose={() => setSpend(false)}
        what={t('x_cvWhat', { parts: nPaid, what: kind === 'shield' ? t('x_cvShield') : t('x_cvKit') })}
        price={price}
        onSpend={(p) => save(p)}
        onDone={() => {
          setSpend(false);
          q.reload();
        }}
      />
    </section>
  );
}

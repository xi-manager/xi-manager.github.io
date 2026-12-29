// /settings/faces: the face gallery. A permanent design-review tool: every real style of the game drawn by OUR renderer,
// at several sizes, ages and backgrounds, plus 24 sample players from the mock squad. Nothing here talks to the server.
import { useMemo, useState } from 'react';
import squadFx from '../../fixtures/squad.json';
import { FaceArt } from '../components/FaceArt';
import { Segmented } from '../components/ui';
import { ACCESSORY_GLASSES, BROW_IDS, EYES_IDS, FACIAL_IDS, HAIR_IDS, HAIR_TONES, hash32, makeFace, sampleFace, shade, teamRgb, type FaceSpec } from '../domain/face';
import { useI18n } from '../i18n';

export const GALLERY_SIZES = [32, 44, 64, 96, 160] as const;
export const GALLERY_AGES = [22, 35, 40] as const;
export type GalleryAge = (typeof GALLERY_AGES)[number];
export const SQUAD_SAMPLE = 24;

const KIT = teamRgb(1000001);
/** The three sample hair colours of the hair grid: black, brown, blond. */
const HAIR_SAMPLES = [HAIR_TONES[0], HAIR_TONES[2], HAIR_TONES[5]];

/** Small seeded generator (mulberry32) so "Shuffle" is repeatable for a given seed. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface SamplePlayer {
  playerId: number;
  name: string;
  age: number;
}

/** 24 players from the mock squad (shuffled by `seed`); padded with invented ones if the squad has fewer. Pure. */
export function pickSquadSample(seed: number, count = SQUAD_SAMPLE): SamplePlayer[] {
  const squad = (squadFx.playerList as unknown as { playerId: number; name: { fullName: string }; age: number }[]).map((p) => ({ playerId: p.playerId, name: p.name.fullName, age: p.age }));
  const rand = rng(seed);
  const order = squad
    .map((p) => ({ p, k: rand() }))
    .sort((a, b) => a.k - b.k)
    .map((x) => x.p);
  const out = order.slice(0, count);
  for (let i = 0; out.length < count; i++) {
    const h = hash32(`pad:${seed}:${i}`);
    out.push({ playerId: 9000000 + h % 100000, name: `#${out.length + 1}`, age: 19 + (h % 21) });
  }
  return out;
}

function Cell({ id, label, spec, sizes, age }: { id: string; label: string; spec: FaceSpec; sizes: readonly number[]; age: number }) {
  const { t } = useI18n();
  return (
    <figure className="fg-cell" data-cell={id} aria-label={t('facesCell', { what: label, age })}>
      <div className="fg-faces" aria-hidden="true">
        {sizes.map((s) => (
          <FaceArt key={s} spec={spec} shirt={KIT} size={s} age={age} />
        ))}
      </div>
      <figcaption>{label}</figcaption>
    </figure>
  );
}

export function FaceGallery() {
  const { t } = useI18n();
  const [bg, setBg] = useState<'dark' | 'light'>('dark');
  const [age, setAge] = useState<GalleryAge>(22);
  const [seed, setSeed] = useState(1);
  const squad = useMemo(() => pickSquadSample(seed), [seed]);
  const base = useMemo(() => makeFace({ skin: { r: 211, g: 160, b: 120 }, hair: HAIR_TONES[1], brow: shade(HAIR_TONES[1], 0.9), facial: HAIR_TONES[1], hairId: 51 }), []);
  const colourNames = [t('facesColorBlack'), t('facesColorBrown'), t('facesColorBlond')];

  return (
    <div className={`fg fg-${bg}`} data-testid="face-gallery" data-bg={bg} data-age={age}>
      <section className="card" aria-labelledby="fg-h">
        <h2 id="fg-h">{t('facesTitle')}</h2>
        <p className="muted">{t('facesIntro')}</p>
        <Segmented<'dark' | 'light'>
          legend={t('facesBackground')}
          value={bg}
          options={[
            { value: 'dark', label: t('facesDark') },
            { value: 'light', label: t('facesLight') },
          ]}
          onChange={setBg}
        />
        <Segmented<GalleryAge> legend={t('facesAge')} value={age} options={GALLERY_AGES.map((a) => ({ value: a, label: String(a) }))} onChange={setAge} />
      </section>

      <section className="card" aria-labelledby="fg-sizes">
        <h3 id="fg-sizes">{t('facesSizes')}</h3>
        <p className="muted">{t('facesSizesDesc')}</p>
        <div className="fg-row">
          {GALLERY_SIZES.map((s) => (
            <figure key={s} className="fg-cell" data-cell={`size-${s}`} aria-label={`${s} px`}>
              <div className="fg-faces" aria-hidden="true">
                <FaceArt spec={makeFace({ ...base, hairId: 77, facialId: 72, accId: 0 })} shirt={KIT} size={s} age={age} />
              </div>
              <figcaption>{s} px</figcaption>
            </figure>
          ))}
        </div>
      </section>

      <section className="card" aria-labelledby="fg-hair">
        <h3 id="fg-hair">{t('facesHair')}</h3>
        <div className="fg-grid">
          {[0, ...HAIR_IDS].map((id) => (
            <div key={id} className="fg-rowcell" data-row={`hair-${id}`}>
              <b className="fg-id">{id === 0 ? t('facesBald') : t('facesHairId', { id })}</b>
              <div className="fg-row">
                {HAIR_SAMPLES.map((c, i) => (
                  <Cell key={i} id={`hair-${id}-${i}`} label={`${id === 0 ? t('facesBald') : t('facesHairId', { id })}, ${colourNames[i]}`} spec={makeFace({ ...base, hairId: id, hair: c, brow: shade(c, 0.9), facial: c })} sizes={[64]} age={age} />
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="card" aria-labelledby="fg-brows">
        <h3 id="fg-brows">{t('facesBrows')}</h3>
        <div className="fg-grid">
          {BROW_IDS.map((id) => (
            <Cell key={id} id={`brow-${id}`} label={t('facesBrowId', { id })} spec={makeFace({ ...base, browId: id })} sizes={[32, 64, 96]} age={age} />
          ))}
        </div>
      </section>

      <section className="card" aria-labelledby="fg-facial">
        <h3 id="fg-facial">{t('facesFacial')}</h3>
        <div className="fg-grid">
          {[0, ...FACIAL_IDS].map((id) => (
            <Cell key={id} id={`facial-${id}`} label={id === 0 ? t('facesNone') : t('facesFacialId', { id })} spec={makeFace({ ...base, facialId: id })} sizes={[32, 64, 96]} age={age} />
          ))}
        </div>
      </section>

      <section className="card" aria-labelledby="fg-eyes">
        <h3 id="fg-eyes">{t('facesEyes')}</h3>
        <div className="fg-grid">
          {EYES_IDS.map((id) => (
            <Cell key={id} id={`eyes-${id}`} label={t('facesEyesId', { id })} spec={makeFace({ ...base, eyesId: id })} sizes={[44, 96, 160]} age={age} />
          ))}
        </div>
      </section>

      <section className="card" aria-labelledby="fg-acc">
        <h3 id="fg-acc">{t('facesAccessory')}</h3>
        <div className="fg-grid">
          {[0, ACCESSORY_GLASSES].map((id) => (
            <Cell key={id} id={`acc-${id}`} label={id === 0 ? t('facesNone') : t('facesAccessoryId', { id })} spec={makeFace({ ...base, accId: id })} sizes={[32, 64, 96]} age={age} />
          ))}
        </div>
      </section>

      <section className="card" aria-labelledby="fg-squad">
        <div className="row between">
          <h3 id="fg-squad">{t('facesSquad')}</h3>
          <button type="button" className="btn" onClick={() => setSeed((n) => n + 1)}>
            {t('facesShuffle')}
          </button>
        </div>
        <p className="muted">{t('facesSquadDesc')}</p>
        <div className="fg-grid" data-testid="fg-squad-grid">
          {squad.map((p) => (
            <Cell key={p.playerId} id={`squad-${p.playerId}`} label={p.name} spec={sampleFace(p.playerId)} sizes={[64]} age={p.age} />
          ))}
        </div>
      </section>
    </div>
  );
}

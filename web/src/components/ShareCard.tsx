import { useMemo, useState } from 'react';
import type { Game } from '../api';
import { downloadBlob, shareOrDownload } from '../domain/download';
import { buildResultCardSvg, cardFileName, cardFromGame, readPalette, svgToPngBlob, CARD_H, CARD_W } from '../domain/shareCard';
import { useI18n } from '../i18n';
import { Icon, Notice, Sheet } from './ui';

/**
 * "Share result": a card drawn from our own SVG (generated crests, score, date) turned into a PNG with a canvas. "Share" uses the Web Share
 * API with the file when the browser has it, otherwise the PNG is downloaded. No game logo or asset, nothing is uploaded anywhere.
 */
export function ShareCardButton({ game, teamId }: { game: Game; teamId: number }) {
  const { t, lang } = useI18n();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'ok' | 'bad'; text: string } | null>(null);
  const card = useMemo(() => cardFromGame(game, teamId, lang), [game, teamId, lang]);
  const svg = useMemo(() => {
    if (!card || !open) return '';
    const outcome = card.outcome === 'W' ? t('win') : card.outcome === 'L' ? t('loss') : card.outcome === 'D' ? t('draw') : '';
    return buildResultCardSvg(card, readPalette(), { fullTime: t('fulltime'), outcome, footer: t('appName') });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [card, open, lang]);
  if (!card) return null;
  const name = cardFileName(card, game.gameId);
  const alt = t('y_shareAlt', { home: card.home.name, hs: card.homeScore, as: card.awayScore, away: card.away.name });

  async function run(mode: 'share' | 'download') {
    if (!card) return;
    setBusy(true);
    setMsg(null);
    try {
      const png = await svgToPngBlob(svg, CARD_W, CARD_H);
      if (mode === 'download') {
        setMsg(downloadBlob(png, name) ? { tone: 'ok', text: t('y_shareDownloaded', { name }) } : { tone: 'bad', text: t('y_shareFailed') });
      } else {
        const r = await shareOrDownload(png, name, alt);
        if (r === 'shared') setMsg({ tone: 'ok', text: t('y_shareShared') });
        else if (r === 'downloaded') setMsg({ tone: 'ok', text: t('y_shareDownloaded', { name }) });
        else if (r === 'failed') setMsg({ tone: 'bad', text: t('y_shareFailed') });
      }
    } catch {
      setMsg({ tone: 'bad', text: t('y_shareFailed') });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button type="button" className="btn" aria-haspopup="dialog" onClick={() => { setMsg(null); setOpen(true); }}>
        <Icon name="share" className="tab-icon" /> {t('y_shareOpen')}
      </button>
      <Sheet
        open={open}
        onClose={() => setOpen(false)}
        title={t('y_shareTitle')}
        footer={
          <>
            {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
            <button type="button" className="btn primary block" disabled={busy} onClick={() => void run('share')}>
              {busy ? t('saving') : t('y_shareGo')}
            </button>
            <button type="button" className="btn block" disabled={busy} onClick={() => void run('download')}>
              {t('y_shareDownload')}
            </button>
          </>
        }
      >
        {svg && <img className="sharecard" src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`} alt={alt} width={CARD_W} height={CARD_H} />}
        <p className="muted">{t('y_shareNote')}</p>
      </Sheet>
    </>
  );
}

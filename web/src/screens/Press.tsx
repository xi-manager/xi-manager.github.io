// Imprensa: list + article with comments, and (verified 2026-12-29) writing an article, commenting and kudos.
// Writing is PUBLIC to the whole league: every send first opens a confirmation sheet ("Isto fica visível para a liga").
// The BFF allows at most 1 article, 10 comments and 20 kudos a day and answers 429 with a clear message, shown verbatim.
import { useId, useMemo, useState } from 'react';
import { api } from '../api';
import { TeamChip } from '../components/TeamChip';
import { EmptyState, ErrorState, Notice, Sheet, Skeleton, errorMessage, useToast } from '../components/ui';
import { fmtDateTime, fmtNumber } from '../domain/format';
import {
  COMMENT_MAX,
  CONTENT_MAX,
  DAILY_LIMITS,
  KUDOS_VERIFIED,
  PRESS_COMMENT_VERIFIED,
  PRESS_WRITE_VERIFIED,
  TITLE_MAX,
  bonusProgress,
  collapseRuns,
  commentBody,
  creditedAmount,
  excerpt,
  nextBonusDate,
  paragraphs,
  parsePress,
  pressBody,
  type PressItem,
} from '../domain/press';
import { useI18n } from '../i18n';
import { useAsync } from '../state/hooks';
import { useSession } from '../state/session';

// A gosto (kudos) needs no confirmation (BRIEF 15 / U8): one tap, then a toast and a line inside the article sheet. Article and comment keep their sheet.
type Confirm = { kind: 'article' } | { kind: 'comment'; item: PressItem };
type KudosMsg = { tone: 'ok' | 'bad'; text: string };

function Article({
  item,
  comment,
  onComment,
  onAskComment,
  onKudos,
  kudosBusy,
  kudosMsg,
}: {
  item: PressItem;
  comment: string;
  onComment: (v: string) => void;
  onAskComment: () => void;
  onKudos: () => void;
  kudosBusy: boolean;
  kudosMsg: KudosMsg | null;
}) {
  const { t, lang } = useI18n();
  const commentId = useId();
  const body = commentBody(item.id, comment);
  return (
    <article className="pressarticle">
      <div className="row between wrap">
        <TeamChip id={item.teamId} name={item.teamName || '?'} size={24} />
        <span className="muted">{item.date ? fmtDateTime(item.date, lang) : ''}</span>
      </div>
      {item.manager && <p className="muted">{t('prBy', { name: item.manager })}</p>}
      {paragraphs(item.content).map((p, i) => (
        <p key={i} className="presstext">
          {collapseRuns(p)}
        </p>
      ))}
      <div className="row wrap">
        <span className="chip">{t('prKudos', { n: item.kudosCount })}</span>
        <span className="chip">{t('prComments', { n: item.numberOfComments })}</span>
        {item.official && <span className="chip info">{t('prOfficial')}</span>}
      </div>
      <h3>{t('prCommentsTitle')}</h3>
      {item.comments.length === 0 ? (
        <p className="muted">{t('prNoComments')}</p>
      ) : (
        <ul className="plainlist">
          {item.comments.map((c, i) => (
            <li key={i} className="stack">
              <span>
                <b>{c.author || '?'}</b> <span className="muted">{c.date ? fmtDateTime(c.date, lang) : ''}</span>
              </span>
              <span className="presstext">{collapseRuns(c.text)}</span>
            </li>
          ))}
        </ul>
      )}
      {KUDOS_VERIFIED && (
        <div className="stack">
          <button type="button" className="btn" disabled={!item.kudosAvailable || kudosBusy} onClick={onKudos}>
            {t('prKudosBtn')}
          </button>
          {!item.kudosAvailable && !kudosMsg && <span className="muted">{t('x_prKudosGone')}</span>}
          {/* a modal sheet sits above the toast layer: the answer is also written here */}
          {kudosMsg && (
            <div role={kudosMsg.tone === 'bad' ? 'alert' : 'status'} className={`notice ${kudosMsg.tone === 'ok' ? 'ok' : 'bad'}`} data-testid="kudos-msg">
              {kudosMsg.text}
            </div>
          )}
        </div>
      )}
      {PRESS_COMMENT_VERIFIED && (
        <div className="field">
          <label htmlFor={commentId}>{t('x_prCommentField', { max: COMMENT_MAX })}</label>
          <textarea id={commentId} className="r6-input" rows={3} maxLength={COMMENT_MAX} value={comment} onChange={(e) => onComment(e.target.value)} />
          <span className="muted" aria-live="polite">
            {t('x_prCount', { n: comment.trim().length, max: COMMENT_MAX })}
          </span>
          <button type="button" className="btn" aria-haspopup="dialog" disabled={body === null} onClick={onAskComment}>
            {t('prCommentSend')}
          </button>
        </div>
      )}
    </article>
  );
}

/** Imprensa. */
export function Press() {
  const { t, lang } = useI18n();
  const toast = useToast();
  const { session } = useSession();
  const [openId, setOpenId] = useState<number | null>(null);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [comment, setComment] = useState('');
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [kudosBusy, setKudosBusy] = useState(false);
  const [kudosMsg, setKudosMsg] = useState<KudosMsg | null>(null);
  const titleId = useId();
  const contentId = useId();
  const q = useAsync<unknown>(() => api.pressList(), [session.activeTeamId]);
  const items = useMemo(() => parsePress(q.data), [q.data]);
  const open = openId !== null ? (items?.find((i) => i.id === openId) ?? null) : null;
  if (q.loading && !q.data) return <Skeleton rows={4} />;
  if (q.error) return <ErrorState error={q.error} onRetry={q.reload} />;
  if (!items) return <Notice>{t('dataNotShown', { what: t('pressTitle') })}</Notice>;

  const progress = bonusProgress(content);
  const articleBody = pressBody(title, content);
  const bonusDate = nextBonusDate(q.data);
  const bonusPossible = bonusDate === null || new Date(bonusDate).getTime() <= Date.now();

  function ask(c: Confirm) {
    setErr(null);
    setConfirm(c);
  }
  function closeConfirm() {
    if (!busy) setConfirm(null);
  }

  async function giveKudos(item: PressItem) {
    if (kudosBusy) return;
    setKudosBusy(true);
    setKudosMsg(null);
    try {
      const res = await api.kudos(item.id);
      if (!res.success) setKudosMsg({ tone: 'bad', text: res.errorMessage ?? t('errorGeneric') });
      else {
        toast.show(t('x_prKudosDone'));
        setKudosMsg({ tone: 'ok', text: t('x_prKudosDone') });
        q.reload();
      }
    } catch (e) {
      setKudosMsg({ tone: 'bad', text: errorMessage(e, t) }); // 429 daily limit: the server's text, verbatim
    } finally {
      setKudosBusy(false);
    }
  }

  async function send() {
    if (!confirm) return;
    setBusy(true);
    setErr(null);
    try {
      if (confirm.kind === 'article') {
        const body = pressBody(title, content);
        if (!body) return;
        const res = await api.pressWrite(body);
        if (!res.success) {
          setErr(res.errorMessage ?? t('errorGeneric'));
          return;
        }
        const credited = creditedAmount(res);
        const msg = credited !== null ? t('x_prPublishedBonus', { n: fmtNumber(credited, lang) }) : t('x_prPublished');
        setDone(msg);
        toast.show(msg);
        setTitle('');
        setContent('');
      } else if (confirm.kind === 'comment') {
        const body = commentBody(confirm.item.id, comment);
        if (!body) return;
        const res = await api.pressComment(body);
        if (!res.success) {
          setErr(res.errorMessage ?? t('errorGeneric'));
          return;
        }
        toast.show(t('x_prCommented'));
        setComment('');
      }
      setConfirm(null);
      q.reload();
    } catch (e) {
      setErr(errorMessage(e, t)); // 429 daily limits and every other refusal: the server's text, verbatim
    } finally {
      setBusy(false);
    }
  }

  const confirmText =
    confirm?.kind === 'article'
      ? t('x_prConfirmArticle', { title: title.trim(), n: progress.chars })
      : confirm?.kind === 'comment'
        ? t('x_prConfirmComment', { title: confirm.item.title || t('prUntitled') })
        : '';
  const confirmGo = confirm?.kind === 'article' ? t('prPublish') : t('prCommentSend');

  return (
    <>
      <p className="muted">{t('x_prIntro')}</p>

      <section className="card" aria-labelledby="pc-h">
        <h2 id="pc-h">{t('prComposeTitle')}</h2>
        <div className="field">
          <label className="lbl" htmlFor={titleId}>
            {t('prTitleField')}
          </label>
          <input id={titleId} className="r6-input" type="text" maxLength={TITLE_MAX} value={title} disabled={!PRESS_WRITE_VERIFIED} onChange={(e) => setTitle(e.target.value)} />
          <span className="muted">{t('x_prCount', { n: title.trim().length, max: TITLE_MAX })}</span>
        </div>
        <div className="field">
          <label className="lbl" htmlFor={contentId}>
            {t('prContentField')}
          </label>
          <textarea id={contentId} className="r6-input" rows={6} maxLength={CONTENT_MAX} value={content} disabled={!PRESS_WRITE_VERIFIED} onChange={(e) => setContent(e.target.value)} />
          <span className={`chip ${progress.enough ? 'ok' : ''}`} role="status" data-testid="bonus-counter">
            {progress.enough ? t('x_prBonusEnough', { n: progress.chars }) : t('x_prBonusCounter', { n: progress.chars, needed: progress.needed })}
          </span>
          <span className="muted">{t('x_prCount', { n: progress.chars, max: CONTENT_MAX })}</span>
        </div>
        <p className="muted" data-testid="bonus-date">
          {bonusDate === null ? t('x_prBonusUnknown') : bonusPossible ? t('x_prBonusNow') : t('x_prBonusWhen', { date: fmtDateTime(bonusDate, lang) })}
        </p>
        <button type="button" className="btn primary" aria-haspopup="dialog" disabled={!PRESS_WRITE_VERIFIED || articleBody === null} onClick={() => ask({ kind: 'article' })}>
          {t('prPublish')}
        </button>
        {done && (
          <Notice tone="ok">
            <span role="status">{done}</span>
          </Notice>
        )}
        <Notice>{t('x_prLimits', { a: DAILY_LIMITS.articles, c: DAILY_LIMITS.comments, k: DAILY_LIMITS.kudos })}</Notice>
      </section>

      {items.length === 0 ? (
        <EmptyState title={t('prEmpty')} help={t('prEmptyHelp')} />
      ) : (
        <ul className="presslist" aria-label={t('pressTitle')}>
          {items.map((it) => (
            <li key={it.id}>
              <button
                type="button"
                className="presscard"
                aria-haspopup="dialog"
                aria-label={t('prOpen', { title: it.title || t('prUntitled') })}
                onClick={() => {
                  setComment('');
                  setKudosMsg(null);
                  setOpenId(it.id);
                }}
              >
                <b>{it.title || t('prUntitled')}</b>
                <span className="muted">
                  {it.teamName} · {it.date ? fmtDateTime(it.date, lang) : ''}
                </span>
                <span className="presstext">{collapseRuns(excerpt(it.content))}</span>
                <span className="row wrap">
                  <span className="chip">{t('prKudos', { n: it.kudosCount })}</span>
                  <span className="chip">{t('prComments', { n: it.numberOfComments })}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      <Sheet open={open !== null} onClose={() => setOpenId(null)} title={open?.title || t('prUntitled')}>
        {open && (
          <Article
            item={open}
            comment={comment}
            onComment={setComment}
            onAskComment={() => ask({ kind: 'comment', item: open })}
            onKudos={() => void giveKudos(open)}
            kudosBusy={kudosBusy}
            kudosMsg={kudosMsg}
          />
        )}
      </Sheet>

      {/* PUBLIC: nothing is sent before this sheet is confirmed */}
      <Sheet
        open={confirm !== null}
        onClose={closeConfirm}
        title={t('x_prConfirmTitle')}
        footer={
          <>
            {err && (
              <Notice tone="bad">
                <span>{err}</span>
              </Notice>
            )}
            <button type="button" className="btn block" autoFocus onClick={closeConfirm}>
              {t('cancel')}
            </button>
            <button type="button" className="btn primary block" disabled={busy} onClick={() => void send()}>
              {busy ? t('x_prSending') : confirmGo}
            </button>
          </>
        }
      >
        <Notice tone="warn">
          <b>{t('x_prPublicWarn')}</b>
        </Notice>
        <p>{confirmText}</p>
        {confirm?.kind === 'article' && <p className="presstext muted">{collapseRuns(excerpt(content, 200))}</p>}
        {confirm?.kind === 'comment' && <p className="presstext muted">{collapseRuns(comment.trim())}</p>}
      </Sheet>
    </>
  );
}

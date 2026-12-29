// PlayerSheet (own players only): "Mudar o nome" for X-Coins. Paid, opt-in: hidden unless the paid-actions switch is on.
// Price = playerProfile.nameChangeCost (5 seen), only when playerProfile.nameChange is true. The name is 2-40 letters.
// The call goes through the shared "Confirmar gasto" sheet and carries X-Confirm-Spend with the exact price.
import { useId, useState } from 'react';
import { api, type PlayerProfile } from '../api';
import { cleanName, renamePrice, validName } from '../domain/paid';
import { useI18n } from '../i18n';
import { useWallet } from '../state/wallet';
import { SpendSheet } from './SpendSheet';
import { Notice } from './ui';

export function RenamePlayer({ profile, onRenamed }: { profile: PlayerProfile; onRenamed?: (name: string) => void }) {
  const { t } = useI18n();
  const { wallet } = useWallet();
  const [name, setName] = useState('');
  const [ask, setAsk] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const fieldId = useId();
  const price = renamePrice(profile);
  if (profile.nameChange === undefined) return null; // the game did not say: nothing is offered
  const clean = cleanName(name);
  const valid = validName(name);

  return (
    <section className="stack x-rename" aria-labelledby="x-rn-h">
      <h3 id="x-rn-h">{t('x_rnTitle')}</h3>
      {price === null ? (
        <p className="muted">{t('x_rnNotNow')}</p>
      ) : !wallet || !wallet.paidActions ? (
        <p className="muted" data-testid="rename-off">
          {t('x_paidOffHint')}
        </p>
      ) : (
        <>
          <p className="muted">{t('x_rnIntro', { n: price })}</p>
          <div className="field">
            <label htmlFor={fieldId}>{t('x_rnField')}</label>
            <input id={fieldId} className="input" type="text" maxLength={40} autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} aria-invalid={name !== '' && !valid} />
            {name !== '' && !valid && <span className="chip bad">{t('x_rnInvalid')}</span>}
          </div>
          <button type="button" className="btn" aria-haspopup="dialog" disabled={!valid} onClick={() => setAsk(true)}>
            {t('x_rnButton', { n: price })}
          </button>
          {done && (
            <Notice tone="ok">
              <span role="status">{t('x_rnDone', { name: done })}</span>
            </Notice>
          )}
          <SpendSheet
            open={ask}
            onClose={() => setAsk(false)}
            what={t('x_rnWhat', { old: profile.name.fullName, name: clean })}
            price={price}
            onSpend={(p) => api.changePlayerName({ playerId: profile.playerId, name: clean }, p)}
            onDone={() => {
              setAsk(false);
              setDone(clean);
              setName('');
              onRenamed?.(clean);
            }}
          />
        </>
      )}
    </section>
  );
}

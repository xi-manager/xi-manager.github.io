// "Adicionar equipa (N/3)" entry point (Conta). Shown only while the account holds fewer than 3 teams.
// Works with or without a router around it (like the link in Definições).
import { Link, useInRouterContext } from 'react-router-dom';
import { canAddTeam } from '../domain/start';
import { useI18n } from '../i18n';
import { Icon } from './ui';

export function AddTeam({ count }: { count: number }) {
  const { t } = useI18n();
  const inRouter = useInRouterContext();
  if (!canAddTeam(count)) return null;
  const body = (
    <>
      <Icon name="plus" className="tab-icon" /> {t('y_addTeam', { n: count })}
    </>
  );
  return (
    <div className="stack" data-testid="add-team">
      <p className="muted">{t('y_addTeamHelp')}</p>
      {inRouter ? (
        <Link className="btn block" to="/start">
          {body}
        </Link>
      ) : (
        <a className="btn block" href="/start">
          {body}
        </a>
      )}
    </div>
  );
}

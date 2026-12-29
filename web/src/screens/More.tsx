import { Link } from 'react-router-dom';
import { Icon } from '../components/ui';
import { ALL_ITEMS, HUB, UNAVAILABLE, type NavItem } from '../domain/nav';
import { todoByGroup, type TodoGroup } from '../domain/todo';
import { useI18n } from '../i18n';

function StatusChip({ status }: { status: NavItem['status'] }) {
  const { t } = useI18n();
  if (status === 'soon') return <span className="chip warn">{t('soon')}</span>;
  if (status === 'staff') return <span className="chip info">{t('requiresStaff')}</span>;
  if (status === 'notplanned') return <span className="chip">{t('chipNotPlanned')}</span>;
  if (status === 'unavailable') return <span className="chip">{t('chipUnavailable')}</span>;
  if (status === 'never') return <span className="chip bad">{t('chipNever')}</span>;
  return null;
}

/** "Mais": the hub with EVERY section of the app. At the end: what will not be built (no route) and the link to "O que falta". */
export function More() {
  const { t } = useI18n();
  return (
    <>
      <p className="muted">{t('moreIntro')}</p>
      {HUB.map((g) => (
        <section key={g.id} className="card" aria-labelledby={`hub-${g.id}`}>
          <h2 id={`hub-${g.id}`}>{t(g.titleKey)}</h2>
          <ul className="hublist">
            {g.items.map((it) => (
              <li key={it.id}>
                <Link to={it.path} className={`hubcard ${it.status}`}>
                  <Icon name={it.icon} className="hub-icon" />
                  <span className="stack">
                    <span className="hub-title">
                      <b>{t(it.titleKey)}</b> <StatusChip status={it.status} />
                    </span>
                    <span className="muted hub-desc">{t(it.descKey)}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
      <section className="card" aria-labelledby="hub-out">
        <h2 id="hub-out">{t('outOfScopeTitle')}</h2>
        <ul className="hublist">
          {UNAVAILABLE.map((it) => (
            <li key={it.id}>
              <div className={`hubcard ${it.status} static`}>
                <Icon name={it.icon} className="hub-icon" />
                <span className="stack">
                  <span className="hub-title">
                    <b>{t(it.titleKey)}</b> <StatusChip status={it.status} />
                  </span>
                  <span className="muted hub-desc">{t(it.descKey)}</span>
                </span>
              </div>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

const GROUP_TITLE: Record<TodoGroup, 'todoGroupNext' | 'todoGroupGated' | 'todoGroupNever'> = { next: 'todoGroupNext', gated: 'todoGroupGated', never: 'todoGroupNever' };

/** "O que falta": honest, short list of what XI Manager does not do yet, with the reason (domain/todo.ts). */
export function Todo() {
  const { t, lang } = useI18n();
  return (
    <>
      <p className="muted">{t('todoIntro')}</p>
      {(['next', 'gated', 'never'] as TodoGroup[]).map((g) => {
        const items = todoByGroup(g);
        if (items.length === 0) return null;
        return (
          <section key={g} className="card" aria-labelledby={`todo-${g}`}>
            <h2 id={`todo-${g}`}>{t(GROUP_TITLE[g])}</h2>
            <ul className="todolist">
              {items.map((it) => (
                <li key={it.id} data-testid={`todo-${it.id}`}>
                  <b>{it[lang].title}</b>
                  <span className="muted">
                    {t('todoWhy')}: {it[lang].why}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </>
  );
}

/** Placeholder of a section that is not built yet (kept for future sections; none uses it after round 6). */
export function Placeholder({ id }: { id: string }) {
  const { t } = useI18n();
  const it = ALL_ITEMS.find((i) => i.id === id);
  if (!it) return null;
  return (
    <section className="card placeholder" aria-labelledby="ph-h">
      <Icon name={it.icon} className="ph-icon" />
      <h2 id="ph-h">{t(it.titleKey)}</h2>
      <span className="chip warn">{t('soon')}</span>
      <p>{t(it.descKey)}</p>
      <p className="muted">{t('soonNote')}</p>
      <Link to="/more" className="btn">
        {t('backToMore')}
      </Link>
    </section>
  );
}

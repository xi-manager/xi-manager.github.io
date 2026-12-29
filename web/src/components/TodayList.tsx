import { Link } from 'react-router-dom';
import type { Task, TaskKind } from '../domain/dashboard';
import { useI18n, type Key } from '../i18n';
import { Icon } from './ui';

const TASK_KEY: Record<TaskKind, Key> = {
  lineup: 'y_taskLineup',
  unfitXI: 'y_taskUnfit',
  bidsEnding: 'y_taskBids',
  watchEnding: 'y_taskWatch',
  sponsor: 'y_taskSponsor',
  youth: 'y_taskYouth',
  bets: 'bt_taskBets',
};
const TASK_ICON: Record<TaskKind, string> = { lineup: 'squad', unfitXI: 'squad', bidsEnding: 'clock', watchEnding: 'star', sponsor: 'office', youth: 'youth', bets: 'ball' };

/** Up to three "things to do today", each one a link (>= 48 px) to the place where it is done. */
export function TodayList({ tasks }: { tasks: Task[] }) {
  const { t } = useI18n();
  if (tasks.length === 0) return <p className="muted">{t('y_taskNone')}</p>;
  return (
    <ul className="hublist" data-testid="today-list">
      {tasks.map((k) => (
        <li key={k.kind}>
          <Link to={k.to} className="hubcard">
            <Icon name={TASK_ICON[k.kind]} className="hub-icon" />
            <span className="stack">
              <b>{t(TASK_KEY[k.kind], { n: k.n })}</b>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

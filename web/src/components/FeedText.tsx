import { fillPlaceholders, type Ref } from '../domain/feed';
import { TeamChip } from './TeamChip';

/** A log text with its [PLACEHOLDERS] filled: teams are team chips (link to the team page), players bold, users muted. Plain text only, never HTML. */
export function FeedText({ text, refs, myTeamId }: { text: string; refs: Record<string, Ref>; myTeamId?: number }) {
  const pieces = fillPlaceholders(text, refs);
  return (
    <span className="feedtext">
      {pieces.map((p, i) => {
        if ('text' in p) return <span key={i}>{p.text}</span>;
        const r = p.ref;
        if (r.kind === 'team' && r.id > 0) return <TeamChip key={i} id={r.id} name={r.value} size={20} mine={r.id === myTeamId} />;
        if (r.kind === 'player') return <b key={i}>{r.value}</b>;
        return (
          <span key={i} className={r.kind === 'user' ? 'muted' : undefined}>
            {r.value}
          </span>
        );
      })}
    </span>
  );
}

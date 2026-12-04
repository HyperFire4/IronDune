import { MAPS, type MapId } from '@irondune/shared';
import { resetCareer, useCareer } from '../state/career';
import { Button } from './Button';
import { Dialog } from './Dialog';

const pct = (a: number, b: number) => (b === 0 ? '–' : `${Math.round((a / b) * 100)}%`);

/** Totals from every match played on this device. */
export function RecordDialog({ onClose }: { onClose: () => void }) {
  const c = useCareer();
  const fav = (Object.entries(c.maps) as [MapId, number][]).sort((a, b) => b[1] - a[1])[0];
  const rows: [string, string | number][] = [
    ['Matches', c.matches],
    ['Wins', `${c.wins} (${pct(c.wins, c.matches)})`],
    ['Against the bot', c.botMatches ? `${c.botWins} of ${c.botMatches} won` : '–'],
    ['Draws', c.draws],
    ['Accuracy', pct(c.hits, c.shots)],
    ['Damage dealt', c.damage],
    ['Kills', c.kills],
    ['Most damage in a match', c.bestDamage],
    ['Longest win streak', c.bestStreak],
    ['Favourite battlefield', fav ? `${MAPS[fav[0]].name} (${fav[1]})` : '–'],
  ];
  return (
    <Dialog title="Service record" onClose={onClose}>
      {c.matches === 0 ? (
        <p className="plate__sub">No matches yet. Play one against the bot and your record starts here.</p>
      ) : (
        <dl className="record">
          {rows.map(([k, v]) => (
            <div key={k}><dt>{k}</dt><dd>{v}</dd></div>
          ))}
        </dl>
      )}
      <p className="hint">Kept on this device only.</p>
      <div className="dialog__actions">
        {c.matches > 0 && (
          <Button variant="ghost" onClick={() => { if (window.confirm('Clear your service record on this device?')) resetCareer(); }}>Reset</Button>
        )}
        <Button variant="primary" onClick={onClose}>Close</Button>
      </div>
    </Dialog>
  );
}

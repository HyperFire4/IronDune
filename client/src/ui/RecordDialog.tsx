import { MAPS, type MapId } from '@irondune/shared';
import { resetCareer, useCareer } from '../state/career';
import { rankFor, rankProgress } from '../state/rank';
import { callsignOrDefault, useSettings } from '../state/settings';
import { Button } from './Button';
import { Dialog } from './Dialog';
import { MapPreview } from './MapPreview';
import { RankInsignia } from './RankInsignia';

const pct = (a: number, b: number) => (b === 0 ? '–' : `${Math.round((a / b) * 100)}%`);

/** Totals from every match played on this device, as a soldier's file. */
export function RecordDialog({ onClose }: { onClose: () => void }) {
  const c = useCareer();
  const settings = useSettings();
  const rank = rankFor(c);
  const fav = (Object.entries(c.maps) as [MapId, number][]).sort((a, b) => b[1] - a[1])[0];
  const tiles: [string, string | number, string?][] = [
    ['Matches', c.matches],
    ['Wins', c.wins, pct(c.wins, c.matches)],
    ['Kills', c.kills],
    ['Accuracy', pct(c.hits, c.shots), `${c.hits} of ${c.shots} shots`],
    ['Damage dealt', c.damage],
    ['Best match', c.bestDamage, 'damage'],
    ['Best streak', c.bestStreak, c.streak > 1 ? `${c.streak} now` : undefined],
    ['Vs the bot', c.botMatches ? `${c.botWins}/${c.botMatches}` : '–', c.botMatches ? 'won' : undefined],
    ['Draws', c.draws],
  ];
  return (
    <Dialog title="Service record" tag="Personnel file" onClose={onClose} className="dialog--record">
      <div className="dossier">
        <RankInsignia level={rank.level} className="dossier__insignia" />
        <div className="dossier__id">
          <span className="stamp">{rank.name}</span>
          <p className="dossier__name">{callsignOrDefault(settings)}</p>
          <div className="dossier__bar" aria-label={rank.nextName ? `${rank.points} of ${rank.next} merit points to ${rank.nextName}` : 'Top rank'}>
            <i style={{ width: `${Math.round(rankProgress(rank) * 100)}%` }} />
          </div>
          <p className="hint">{rank.nextName ? `${rank.points} merit · ${rank.next! - rank.points} more to ${rank.nextName}` : `${rank.points} merit · top rank`}</p>
        </div>
      </div>
      {c.matches === 0 ? (
        <p className="plate__sub" style={{ marginTop: 12 }}>No matches yet. Play one against the bot and your record starts here.</p>
      ) : (
        <>
          <dl className="record">
            {tiles.map(([k, v, sub]) => (
              <div key={k}><dt>{k}</dt><dd>{v}</dd>{sub && <small>{sub}</small>}</div>
            ))}
          </dl>
          {fav && (
            <div className="record__fav">
              <MapPreview mapId={fav[0]} />
              <div><span className="stamp">Favourite battlefield</span><p>{MAPS[fav[0]].name} <small>· {fav[1]} {fav[1] === 1 ? 'match' : 'matches'}</small></p></div>
            </div>
          )}
        </>
      )}
      <p className="hint">Kept on this device only. Merit: 1 a match, 3 a win, 1 a kill.</p>
      <div className="dialog__actions">
        {c.matches > 0 && (
          <Button variant="ghost" onClick={() => { if (window.confirm('Clear your service record on this device?')) resetCareer(); }}>Reset</Button>
        )}
        <Button variant="primary" onClick={onClose}>Close</Button>
      </div>
    </Dialog>
  );
}

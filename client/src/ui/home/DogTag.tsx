import { useCareer } from '../../state/career';
import { rankFor } from '../../state/rank';
import { callsignOrDefault, useSettings } from '../../state/settings';
import { RankInsignia } from '../RankInsignia';

/** Your callsign, rank and record, stamped on a dog tag. Opens the service record. */
export function DogTag({ onOpen }: { onOpen: () => void }) {
  const settings = useSettings();
  const c = useCareer();
  const rank = rankFor(c);
  return (
    <button type="button" className="dogtag" onClick={onOpen} aria-label={`Service record: ${rank.name} ${callsignOrDefault(settings)}`}>
      <span className="dogtag__hole" aria-hidden="true" />
      <RankInsignia level={rank.level} className="dogtag__rank" />
      <span className="dogtag__text">
        <span className="dogtag__rankname">{rank.name}</span>
        <span className="dogtag__name">{callsignOrDefault(settings)}</span>
        <span className="dogtag__line">{c.matches === 0 ? 'No matches yet' : `${c.wins} W · ${c.matches} played · ${c.kills} kills`}</span>
      </span>
    </button>
  );
}

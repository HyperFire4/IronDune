import { enterFullscreenOnTouch } from '../platform/fullscreen';
import { useState, type FormEvent } from 'react';
import { NAME_MAX_LENGTH, ROOM_CODE_ALPHABET, ROOM_CODE_LENGTH } from '@irondune/shared';
import { callsignOrDefault, getSettings, updateSettings, useSettings } from '../state/settings';
import { useSession } from '../state/session';
import { Button } from './Button';
import { Dialog } from './Dialog';

type Kind = 'bot' | 'create' | 'join' | 'watch';

const COPY: Record<Kind, { title: string; blurb: string; action: string; tag: string }> = {
  bot: { title: 'Play vs bot', blurb: 'Runs entirely in your browser. Use it to test every update without a server or a friend.', action: 'Start practice', tag: 'Offline' },
  create: { title: 'Create room', blurb: 'You become the host and choose the rules. Friends join with the room code.', action: 'Create room', tag: 'Host' },
  join: { title: 'Join room', blurb: 'Ask the host for the four letter code.', action: 'Join room', tag: 'Online' },
  watch: { title: 'Watch a match', blurb: 'Enter the room code to watch without playing. You see every shot live, and you can take a seat in the lobby between matches.', action: 'Start watching', tag: 'Spectate' },
};

export function PlayDialog({ kind, initialCode = '', onClose }: { kind: Kind; initialCode?: string; onClose: () => void }) {
  const { callsign } = useSettings();
  const { startSolo, createRoom, joinRoom } = useSession();
  const [code, setCode] = useState(initialCode);
  const copy = COPY[kind];
  const needsCode = kind === 'join' || kind === 'watch';
  const codeOk = !needsCode || code.length === ROOM_CODE_LENGTH;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!codeOk) return;
    const name = callsignOrDefault(getSettings());
    if (kind === 'bot') {
      enterFullscreenOnTouch();
      startSolo(name);
    }
    else if (kind === 'create') void createRoom(name);
    else void joinRoom(code, name, kind === 'watch');
    onClose();
  };

  return (
    <Dialog title={copy.title} onClose={onClose} tag={copy.tag} className="dialog--play">
      <form onSubmit={submit}>
        <p className="plate__sub">{copy.blurb}</p>
        {needsCode && (
          <label className="field">
            <span>Room code</span>
            <input
              className="code" inputMode="text" autoComplete="off" autoCapitalize="characters" spellCheck={false}
              maxLength={ROOM_CODE_LENGTH} value={code} placeholder="ABCD"
              onChange={(e) => setCode([...e.target.value.toUpperCase()].filter((c) => ROOM_CODE_ALPHABET.includes(c)).join(''))}
            />
          </label>
        )}
        <label className="field field--callsign">
          <span>Your callsign</span>
          <input
            value={callsign} maxLength={NAME_MAX_LENGTH} placeholder="Commander" autoComplete="nickname"
            onChange={(e) => updateSettings({ callsign: e.target.value })}
          />
        </label>
        <div className="dialog__actions">
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant="primary" type="submit" disabled={!codeOk}>{copy.action}</Button>
        </div>
      </form>
    </Dialog>
  );
}

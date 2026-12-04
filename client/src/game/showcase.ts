import {
  BOT_NAMES, BotBrain, DEFAULT_SETTINGS, MAP_IDS, MAPS, Match, type MapId, type RoomSettings,
} from '@irondune/shared';
import { MatchStore } from '../network/matchStore';
import { getSettings } from '../state/settings';
import { BattleView } from './BattleView';
import { markSlowDevice, resolveQuality, type Quality } from './quality';

export interface ShowcaseHandle {
  destroy: () => void;
}

export interface ShowcaseEvents {
  /** A new battle started: which map, and who is fighting. */
  onBattle?: (info: { map: string; names: string[] }) => void;
  /** This device cannot keep up even on Low: go back to the flat picture. */
  onTooSlow?: () => void;
}

/** A match ends this long after the result, or after this long in any case. */
const LINGER = 7;
const MAX_LENGTH = 150;

const shuffle = <T,>(list: readonly T[]): T[] => {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
};

/**
 * The home screen's backdrop: a real battle between bots, drawn by the same 3D battlefield as a
 * match, with the same rules engine running right here in the page. Nothing is sent anywhere.
 * When a battle ends, another starts on the next map.
 */
export async function mountShowcase(parent: HTMLElement, events: ShowcaseEvents = {}): Promise<ShowcaseHandle> {
  await document.fonts.load('700 17px "Barlow Condensed"').catch(() => undefined);
  let destroyed = false;
  let view: BattleView | null = null;
  let quality: Quality = homeQuality();
  let mapIndex = Math.floor(Math.random() * MAP_IDS.length);
  const store = new MatchStore(false);
  let match: Match;
  let brains = new Map<string, BotBrain>();
  let ids: string[] = [];
  let age = 0;
  let overFor = 0;
  let sendAcc = 0;

  const startBattle = () => {
    const mapId: MapId = MAP_IDS[mapIndex % MAP_IDS.length]!;
    mapIndex += 1;
    const names = shuffle(BOT_NAMES).slice(0, 3);
    const settings: RoomSettings = {
      ...DEFAULT_SETTINGS, mode: 'ffa', mapId, maxPlayers: 3, ammoPreset: 'abundant', turnSeconds: 0, wind: true,
    };
    match = new Match(names.map((name, i) => ({ id: `show${i}`, name, team: null, isBot: true })), settings);
    ids = names.map((_, i) => `show${i}`);
    brains = new Map(ids.map((id) => [id, new BotBrain(Math.random)]));
    age = 0;
    overFor = 0;
    store.setInit(structuredClone(match.init));
    store.setState(match.snapshot());
    events.onBattle?.({ map: MAPS[mapId].name, names });
  };

  const build = async () => {
    view?.destroy();
    view = new BattleView(parent, quality, onSlow, { store, showcase: { shift: 0.32 } });
    await view.warmUp();
    if (destroyed) {
      view.destroy();
      return;
    }
    view.start();
  };

  const onSlow = () => {
    if (quality.level === 'high') {
      // Too slow for High: remember it (the match screen will start on Low too) and rebuild.
      markSlowDevice();
      quality = homeQuality();
      void build();
    } else {
      events.onTooSlow?.();
    }
  };

  startBattle();
  await build();

  // The rules run here, about 30 times a second, like the offline mode's room.
  let last = performance.now();
  const timer = setInterval(() => {
    const now = performance.now();
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (document.hidden) return; // nobody is watching: don't burn the battery
    for (const id of ids) brains.get(id)!.update(match, id, dt);
    match.tick(dt);
    age += dt;
    if (match.phase === 'over') overFor += dt;
    sendAcc += dt;
    if (sendAcc >= 0.05) {
      sendAcc = 0;
      store.setState(match.snapshot());
    }
    if (overFor > LINGER || age > MAX_LENGTH) {
      startBattle();
      void build();
    }
  }, 33);

  return {
    destroy: () => {
      destroyed = true;
      clearInterval(timer);
      view?.destroy();
      view = null;
    },
  };
}

/** The user's graphics setting, but never sharper than 1.5x on the home screen: it is a backdrop. */
function homeQuality(): Quality {
  const q = resolveQuality(getSettings().graphics);
  return { ...q, pixelRatio: Math.min(q.pixelRatio, 1.5) };
}

import { getSettings } from '../state/settings';
import { BattleView } from './BattleView';
import { markSlowDevice, resolveQuality } from './quality';

export interface BattleHandle {
  destroy: () => void;
}

/**
 * Loaded on demand (dynamic import) so the menu never pays for the 3D engine.
 * Throws if the browser has no WebGL, so the screen can say so.
 */
export async function mountBattle(parent: HTMLElement, onRebuild?: () => void): Promise<BattleHandle> {
  await Promise.all([
    document.fonts.load('700 17px "Barlow Condensed"'),
    document.fonts.load('400 20px "Saira Stencil One"'),
  ]).catch(() => undefined);
  const view = new BattleView(parent, resolveQuality(getSettings().graphics), () => {
    // Too slow on High with Auto graphics: remember that, and rebuild on Low.
    markSlowDevice();
    onRebuild?.();
  });
  try {
    await view.warmUp();
  } catch (e) {
    view.destroy();
    throw e;
  }
  view.start();
  return { destroy: () => view.destroy() };
}

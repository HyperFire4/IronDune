import Phaser from 'phaser';
import { BattleScene } from '../scenes/BattleScene';

export interface BattleHandle {
  destroy: () => void;
}

/**
 * Loaded on demand (dynamic import) so the menu never pays for the game engine.
 * The canvas is transparent: the sky is plain CSS behind it.
 */
export async function mountBattle(parent: HTMLElement): Promise<BattleHandle> {
  // Phaser text is drawn to a canvas, so the font must exist before the first label is made.
  await Promise.all([
    document.fonts.load('700 17px "Barlow Condensed"'),
    document.fonts.load('400 20px "Saira Stencil One"'),
  ]).catch(() => undefined);

  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent,
    transparent: true,
    scale: { mode: Phaser.Scale.RESIZE, width: parent.clientWidth || 800, height: parent.clientHeight || 600 },
    render: { antialias: true, roundPixels: false },
    input: { windowEvents: false },
    banner: false,
    scene: [BattleScene],
  });
  return { destroy: () => game.destroy(true) };
}

import Phaser from 'phaser';
import { PLAYER_COLORS } from '@irondune/shared';
import { shade } from '../game/colors';

const SS = 2; // texture supersampling so tanks stay crisp when the camera zooms in

export function makeTexture(
  scene: Phaser.Scene,
  key: string,
  w: number,
  h: number,
  draw: (ctx: CanvasRenderingContext2D) => void,
): void {
  if (scene.textures.exists(key)) return;
  const tex = scene.textures.createCanvas(key, Math.ceil(w * SS), Math.ceil(h * SS))!;
  const ctx = tex.getContext();
  ctx.scale(SS, SS);
  draw(ctx);
  tex.refresh();
}

export const tankKeys = (i: number) => ({
  hull: `tank-hull-${i}`,
  turret: `tank-turret-${i}`,
});

const rr = (ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) => {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
};

/** Parts are drawn facing right, lit from the upper left, with a roof face to hint at depth. */
export function ensureTankTextures(scene: Phaser.Scene, colorIndex: number): void {
  const base = PLAYER_COLORS[colorIndex % PLAYER_COLORS.length]!;
  const keys = tankKeys(colorIndex);

  makeTexture(scene, keys.hull, 66, 24, (c) => {
    // roof face (the plane receding away from us)
    c.fillStyle = shade(base, 0.42);
    c.beginPath(); c.moveTo(12, 7); c.lineTo(46, 7); c.lineTo(53, 3); c.lineTo(19, 3); c.closePath(); c.fill();
    // side
    const g = c.createLinearGradient(0, 7, 0, 22);
    g.addColorStop(0, shade(base, 0.22)); g.addColorStop(0.45, base); g.addColorStop(1, shade(base, -0.42));
    c.fillStyle = g;
    c.beginPath();
    c.moveTo(3, 22); c.lineTo(5, 12); c.lineTo(12, 7); c.lineTo(46, 7); c.lineTo(61, 15); c.lineTo(62, 22); c.closePath();
    c.fill();
    c.strokeStyle = shade(base, -0.6); c.lineWidth = 0.9; c.stroke();
    // armour seams and details
    c.strokeStyle = 'rgba(0,0,0,0.28)'; c.lineWidth = 0.8;
    c.beginPath(); c.moveTo(8, 15); c.lineTo(56, 15); c.stroke();
    c.fillStyle = 'rgba(0,0,0,0.35)'; rr(c, 6, 9.5, 9, 4, 1); c.fill();
    c.fillStyle = shade(base, 0.5); c.globalAlpha = 0.55; c.fillRect(18, 17.5, 30, 1.6); c.globalAlpha = 1;
    c.fillStyle = shade(base, -0.5);
    for (const rx of [20, 28, 36, 44, 52]) { c.beginPath(); c.arc(rx, 11, 0.9, 0, Math.PI * 2); c.fill(); }
  });

  makeTexture(scene, keys.turret, 38, 21, (c) => {
    // dome
    const g = c.createRadialGradient(13, 8, 2, 19, 14, 20);
    g.addColorStop(0, shade(base, 0.5)); g.addColorStop(0.5, base); g.addColorStop(1, shade(base, -0.5));
    c.fillStyle = g;
    c.beginPath(); c.ellipse(19, 17, 16, 12, 0, Math.PI, 0); c.lineTo(35, 19); c.lineTo(3, 19); c.closePath(); c.fill();
    c.strokeStyle = shade(base, -0.6); c.lineWidth = 0.9; c.stroke();
    // top face + hatch
    c.fillStyle = shade(base, 0.45);
    c.beginPath(); c.ellipse(19, 6.4, 9.5, 2.8, 0, 0, Math.PI * 2); c.fill();
    c.fillStyle = shade(base, -0.45);
    c.beginPath(); c.ellipse(22, 6.6, 3.4, 1.3, 0, 0, Math.PI * 2); c.fill();
    // gun mantlet
    c.fillStyle = shade(base, -0.55); rr(c, 31, 9, 5, 8, 1.5); c.fill();
  });

  makeTexture(scene, 'tank-tracks', 76, 24, (c) => {
    const guard = c.createLinearGradient(0, 4, 0, 9);
    guard.addColorStop(0, '#6a7479'); guard.addColorStop(1, '#2c3338');
    c.fillStyle = guard; rr(c, 4, 4, 68, 5, 2.5); c.fill();
    const body = c.createLinearGradient(0, 6, 0, 22);
    body.addColorStop(0, '#4b545a'); body.addColorStop(1, '#171b1e');
    c.fillStyle = body; rr(c, 2, 7, 72, 14, 7); c.fill();
    c.strokeStyle = 'rgba(255,255,255,0.22)'; c.lineWidth = 0.9;
    c.beginPath(); c.moveTo(9, 7.6); c.lineTo(67, 7.6); c.stroke();
    c.fillStyle = 'rgba(0,0,0,0.5)';
    for (let x = 6; x < 70; x += 4.6) c.fillRect(x, 19.4, 2, 2);
    for (const wx of [13, 25, 37, 49, 61]) {
      const wg = c.createRadialGradient(wx - 1.5, 12, 0.5, wx, 13.5, 6);
      wg.addColorStop(0, '#8b949a'); wg.addColorStop(1, '#262b2e');
      c.fillStyle = wg; c.beginPath(); c.arc(wx, 13.5, 5.4, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#0c0e0f'; c.beginPath(); c.arc(wx, 13.5, 1.8, 0, Math.PI * 2); c.fill();
    }
  });

  makeTexture(scene, 'tank-barrel', 42, 10, (c) => {
    const g = c.createLinearGradient(0, 1.5, 0, 8.5);
    g.addColorStop(0, '#a7b0b5'); g.addColorStop(0.4, '#626c71'); g.addColorStop(1, '#22292d');
    c.fillStyle = g; c.fillRect(0, 2, 35, 6);
    c.fillStyle = '#1c2225'; rr(c, 34, 0.8, 7, 8.4, 1.5); c.fill();
    c.fillStyle = 'rgba(255,255,255,0.3)'; c.fillRect(0, 2.4, 34, 1);
  });

  makeTexture(scene, 'tank-shadow', 128, 24, (c) => {
    const g = c.createRadialGradient(64, 12, 2, 64, 12, 62);
    g.addColorStop(0, 'rgba(0,0,0,0.55)'); g.addColorStop(0.6, 'rgba(0,0,0,0.25)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    c.save(); c.translate(0, 12); c.scale(1, 0.19); c.translate(0, -12);
    c.fillStyle = g; c.beginPath(); c.arc(64, 12, 62, 0, Math.PI * 2); c.fill(); c.restore();
  });

  makeTexture(scene, 'dust', 32, 32, (c) => {
    const g = c.createRadialGradient(16, 16, 1, 16, 16, 15);
    g.addColorStop(0, 'rgba(255,255,255,0.9)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g; c.beginPath(); c.arc(16, 16, 15, 0, Math.PI * 2); c.fill();
  });
}

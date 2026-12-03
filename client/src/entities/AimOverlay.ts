import Phaser from 'phaser';
import { AIM, barrelPivot, previewPath } from '@irondune/shared';
import { hexToNumber, mix } from '../game/colors';
import type { TankView } from './TankView';

const FONT = '"Saira Stencil One", "Barlow Condensed", sans-serif';
const ARC_RADIUS = 54;
const ARROW_REACH = 210; // world units the arrow reaches at full power
const SEGMENTS = 12;
const LOW = '#ffe9a8';
const MID = '#ffab45';
const HIGH = '#ff5f3a';

const ease = (dt: number, rate: number) => 1 - Math.exp(-dt * rate);
const rad = (deg: number) => (deg * Math.PI) / 180;
const powerColor = (power01: number) =>
  hexToNumber(power01 < 0.5 ? mix(LOW, MID, power01 * 2) : mix(MID, HIGH, (power01 - 0.5) * 2));

export interface AimFrame {
  dt: number;
  time: number;
  view: TankView | undefined;
  draft: { angle: number; power: number } | null;
  dragging: boolean;
  wind: number;
  terrain: number[];
  camera: Phaser.Cameras.Scene2D.Camera;
}

/**
 * Everything drawn around the local player's tank while they line up a shot: an angle arc, a
 * segmented power arrow, a flowing preview of the shell's path, and a small readout.
 * It is all eased, fades in and out, and is sized in screen pixels so it looks the same at any zoom.
 */
export class AimOverlay {
  private readonly gfx: Phaser.GameObjects.Graphics;
  private readonly pill: Phaser.GameObjects.Graphics;
  private readonly label: Phaser.GameObjects.Text;
  private visibility = 0;
  private emphasis = 0.7;
  private powerShown: number = AIM.startPower;
  private last = { angle: 45, power: 60 as number, view: undefined as TankView | undefined };

  constructor(scene: Phaser.Scene) {
    this.gfx = scene.add.graphics().setDepth(23);
    this.pill = scene.add.graphics().setDepth(40);
    this.label = scene.add
      .text(0, 0, '', { fontFamily: FONT, fontSize: '20px', color: '#fff0cf' })
      .setOrigin(0.5)
      .setDepth(41)
      .setResolution(2);
  }

  update(f: AimFrame): void {
    const { dt, camera: cam } = f;
    const active = !!f.draft && !!f.view;
    if (f.draft && f.view) {
      this.last = { angle: f.view.aimDeg, power: f.draft.power, view: f.view };
      if (this.visibility < 0.05) this.powerShown = f.draft.power; // appear in place, do not sweep in
    }
    this.visibility += ((active ? 1 : 0) - this.visibility) * ease(dt, active ? 9 : 14);
    this.emphasis += ((f.dragging ? 1 : 0.72) - this.emphasis) * ease(dt, 12);
    this.powerShown += (this.last.power - this.powerShown) * ease(dt, 26);

    this.gfx.clear();
    this.pill.clear();
    const view = this.last.view;
    if (this.visibility < 0.02 || !view) {
      this.label.setVisible(false);
      return;
    }

    const px = 1 / cam.zoom; // one screen pixel, in world units
    const vis = this.visibility;
    const angle = this.last.angle;
    const power01 = (this.powerShown - AIM.minPower) / (AIM.maxPower - AIM.minPower);
    const facing = view.facingNow;
    const pivot = barrelPivot(f.terrain, view.x, facing);
    const muzzle = view.muzzle();
    const dir = { x: Math.cos(rad(angle)), y: -Math.sin(rad(angle)) };
    const color = powerColor(power01);

    this.drawArc(pivot, facing, angle, px, vis, color);
    this.drawPreview(f, muzzle, angle, px, vis, f.time);
    this.drawArrow(muzzle, dir, power01, px, vis, color);
    this.drawLabel(cam, muzzle, dir, angle, power01, px, vis, color);
  }

  /** Angle gauge: a quarter circle from level to straight up, on the side the tank faces. */
  private drawArc(pivot: { x: number; y: number }, facing: 1 | -1, angle: number, px: number, vis: number, color: number): void {
    const g = this.gfx;
    const r = ARC_RADIUS;
    const at = (deg: number, rr = r) => ({ x: pivot.x + Math.cos(rad(deg)) * rr, y: pivot.y - Math.sin(rad(deg)) * rr });
    const level = facing === 1 ? 0 : 180;
    const up = 90;
    const steps = 24;
    g.lineStyle(5 * px, 0x12150f, 0.28 * vis * this.emphasis);
    g.beginPath();
    for (let i = 0; i <= steps; i += 1) {
      const p = at(level + ((up - level) * i) / steps);
      if (i === 0) g.moveTo(p.x, p.y);
      else g.lineTo(p.x, p.y);
    }
    g.strokePath();
    g.lineStyle(2 * px, 0xfff0cf, 0.4 * vis * this.emphasis);
    g.beginPath();
    for (let i = 0; i <= steps; i += 1) {
      const p = at(level + ((up - level) * i) / steps);
      if (i === 0) g.moveTo(p.x, p.y);
      else g.lineTo(p.x, p.y);
    }
    g.strokePath();
    for (let d = 0; d <= 90; d += 15) {
      const deg = facing === 1 ? d : 180 - d;
      const major = d % 45 === 0;
      const a = at(deg, r - (major ? 9 : 5));
      const b = at(deg, r + (major ? 4 : 2));
      g.lineStyle((major ? 2.6 : 1.8) * px, 0xfff0cf, (major ? 0.75 : 0.45) * vis * this.emphasis);
      g.lineBetween(a.x, a.y, b.x, b.y);
    }
    // The filled part of the arc, and a marker where the barrel is now.
    const clamped = Math.min(Math.max(angle, 0), 180);
    g.lineStyle(3.2 * px, color, 0.75 * vis * this.emphasis);
    g.beginPath();
    const fillSteps = 18;
    for (let i = 0; i <= fillSteps; i += 1) {
      const p = at(level + ((clamped - level) * i) / fillSteps);
      if (i === 0) g.moveTo(p.x, p.y);
      else g.lineTo(p.x, p.y);
    }
    g.strokePath();
    const m = at(clamped);
    g.fillStyle(0x12150f, 0.85 * vis).fillCircle(m.x, m.y, 6.5 * px);
    g.fillStyle(color, vis).fillCircle(m.x, m.y, 4.5 * px);
  }

  /** The first moments of the shell's path, as dots that drift along it. */
  private drawPreview(f: AimFrame, muzzle: { x: number; y: number }, angle: number, px: number, vis: number, time: number): void {
    const pts = previewPath(f.terrain, muzzle, angle, this.powerShown, f.wind, 0.9, 0.05);
    if (pts.length < 2) return;
    const phase = (time * 0.0016) % 1;
    for (let i = 0; i < pts.length - 1; i += 1) {
      const a = pts[i]!;
      const b = pts[i + 1]!;
      const x = a.x + (b.x - a.x) * phase;
      const y = a.y + (b.y - a.y) * phase;
      const fade = 1 - i / pts.length;
      this.gfx.fillStyle(0xfff0cf, (0.18 + 0.6 * fade) * vis * this.emphasis);
      this.gfx.fillCircle(x, y, (1.6 + 1.7 * fade) * px);
    }
  }

  /** A row of chevrons from the muzzle: more of them light up, and warmer, as power rises. */
  private drawArrow(muzzle: { x: number; y: number }, dir: { x: number; y: number }, power01: number, px: number, vis: number, color: number): void {
    const g = this.gfx;
    const start = 26;
    const seg = (ARROW_REACH - start) / SEGMENTS;
    const lit = power01 * SEGMENTS;
    for (let i = 0; i < SEGMENTS; i += 1) {
      const fill = Math.min(1, Math.max(0, lit - i));
      const d0 = start + seg * i + seg * 0.18;
      const d1 = start + seg * (i + 1) - seg * 0.18;
      const a = { x: muzzle.x + dir.x * d0, y: muzzle.y + dir.y * d0 };
      const b = { x: muzzle.x + dir.x * d1, y: muzzle.y + dir.y * d1 };
      const w = (4.2 + i * 0.32) * px; // chevrons widen towards the tip
      if (fill > 0) {
        g.lineStyle(w + 3 * px, 0x12150f, 0.34 * fill * vis * this.emphasis); // dark under-stroke, so it reads on sky and ground alike
        g.lineBetween(a.x, a.y, b.x, b.y);
      }
      g.lineStyle(w, fill > 0 ? color : 0xfff0cf, (fill > 0 ? 0.4 + 0.6 * fill : 0.16) * vis * this.emphasis);
      g.lineBetween(a.x, a.y, b.x, b.y);
    }
    // A small head at the end of the lit part.
    const tipD = start + (ARROW_REACH - start) * Math.max(power01, 0.04);
    const tip = { x: muzzle.x + dir.x * tipD, y: muzzle.y + dir.y * tipD };
    const hs = 8 * px;
    g.fillStyle(color, vis * this.emphasis);
    g.fillTriangle(
      tip.x + dir.x * hs * 1.4, tip.y + dir.y * hs * 1.4,
      tip.x - dir.x * hs * 0.6 + dir.y * hs, tip.y - dir.y * hs * 0.6 - dir.x * hs,
      tip.x - dir.x * hs * 0.6 - dir.y * hs, tip.y - dir.y * hs * 0.6 + dir.x * hs,
    );
  }

  /** "45°  72" in a small pill, kept inside the visible area so it never slides off screen. */
  private drawLabel(cam: Phaser.Cameras.Scene2D.Camera, muzzle: { x: number; y: number }, dir: { x: number; y: number }, angle: number, power01: number, px: number, vis: number, color: number): void {
    const elevation = Math.round(angle <= 90 ? angle : 180 - angle);
    const power = Math.round(this.powerShown);
    this.label.setText(`${elevation}°   ${power}`).setScale(px).setVisible(true).setAlpha(vis);
    const halfW = (this.label.width * px) / 2 + 12 * px;
    const halfH = (this.label.height * px) / 2 + 6 * px;
    // Sit just beyond the arrow's head: far enough along the aim direction that the pill's own edge clears it.
    const tipD = 26 + (ARROW_REACH - 26) * Math.max(power01, 0.04);
    const clear = halfW * Math.abs(dir.x) + halfH * Math.abs(dir.y) + 18 * px;
    let x = muzzle.x + dir.x * (tipD + clear);
    let y = muzzle.y + dir.y * (tipD + clear);
    const view = cam.worldView;
    x = Math.min(view.right - halfW - 8 * px, Math.max(view.left + halfW + 8 * px, x));
    y = Math.min(view.bottom - halfH - 90 * px, Math.max(view.top + halfH + 70 * px, y));
    this.label.setPosition(x, y);
    this.pill.fillStyle(0x12150f, 0.74 * vis * this.emphasis);
    this.pill.fillRoundedRect(x - halfW, y - halfH, halfW * 2, halfH * 2, halfH);
    this.pill.lineStyle(1.6 * px, color, 0.9 * vis);
    this.pill.strokeRoundedRect(x - halfW, y - halfH, halfW * 2, halfH * 2, halfH);
  }

  destroy(): void {
    this.gfx.destroy();
    this.pill.destroy();
    this.label.destroy();
  }
}

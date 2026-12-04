import { AIM, barrelPivot, previewPath } from '@irondune/shared';
import { mix } from '../game/colors';
import type { TankView } from './TankView';

const FONT = '"Saira Stencil One", "Barlow Condensed", sans-serif';
const ARC_RADIUS = 54;
const ARROW_REACH = 210; // world units the arrow reaches at full power
const SEGMENTS = 12;
const LOW = '#ffe9a8';
const MID = '#ffab45';
const HIGH = '#ff5f3a';
const INK = '18,21,15';

const ease = (dt: number, rate: number) => 1 - Math.exp(-dt * rate);
const rad = (deg: number) => (deg * Math.PI) / 180;
const powerColor = (p: number) => (p < 0.5 ? mix(LOW, MID, p * 2) : mix(MID, HIGH, (p - 0.5) * 2));

/** World point (server units, y down, on the battle plane) to screen pixels. */
export type Project = (x: number, y: number) => { x: number; y: number };

export interface AimFrame {
  dt: number;
  time: number;
  view: TankView | undefined;
  draft: { angle: number; power: number } | null;
  dragging: boolean;
  wind: number;
  /** Shell gravity on this map (low on the moon). */
  gravity: number;
  /** The shooter's class range (muzzle speed multiplier). */
  range: number;
  /** Laser sight armed: show the whole path. */
  laser: boolean;
  terrain: number[];
  project: Project;
  width: number;
  height: number;
}

/**
 * Everything drawn around the local player's tank while they line up a shot: an angle arc, a
 * segmented power arrow, a flowing preview of the shell's path, and a small readout.
 * Drawn flat on a 2D canvas over the 3D view, from projected world points, so lines stay crisp
 * and the same thickness at any zoom.
 */
export class AimOverlay {
  readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private visibility = 0;
  private emphasis = 0.7;
  private powerShown: number = AIM.startPower;
  private last = { angle: 45, power: 60 as number, view: undefined as TankView | undefined };
  private dpr = 1;
  private drawn = false;

  constructor(parent: HTMLElement) {
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'battle__aim';
    parent.appendChild(this.canvas);
    this.ctx = this.canvas.getContext('2d')!;
  }

  resize(w: number, h: number): void {
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.width = Math.round(w * this.dpr);
    this.canvas.height = Math.round(h * this.dpr);
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
  }

  update(f: AimFrame): void {
    const { dt } = f;
    const active = !!f.draft && !!f.view;
    if (f.draft && f.view) {
      this.last = { angle: f.view.aimDeg, power: f.draft.power, view: f.view };
      if (this.visibility < 0.05) this.powerShown = f.draft.power;
    }
    this.visibility += ((active ? 1 : 0) - this.visibility) * ease(dt, active ? 9 : 14);
    this.emphasis += ((f.dragging ? 1 : 0.72) - this.emphasis) * ease(dt, 12);
    this.powerShown += (this.last.power - this.powerShown) * ease(dt, 26);

    const c = this.ctx;
    const view = this.last.view;
    if (this.visibility < 0.02 || !view) {
      if (this.drawn) c.clearRect(0, 0, this.canvas.width, this.canvas.height);
      this.drawn = false;
      return;
    }
    this.drawn = true;
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    c.clearRect(0, 0, f.width, f.height);
    c.lineCap = 'round';

    const vis = this.visibility;
    const angle = this.last.angle;
    const power01 = (this.powerShown - AIM.minPower) / (AIM.maxPower - AIM.minPower);
    const facing = view.facingNow;
    const pivot = barrelPivot(f.terrain, view.x, facing, view.size);
    const muzzle = view.muzzle();
    const color = powerColor(power01);

    this.drawArc(f, pivot, facing, angle, vis, color);
    this.drawPreview(f, muzzle, angle, vis);
    this.drawArrow(f, muzzle, angle, power01, vis, color);
    this.drawLabel(f, muzzle, angle, power01, vis, color);
  }

  private polyline(f: AimFrame, pts: { x: number; y: number }[]): void {
    const c = this.ctx;
    c.beginPath();
    pts.forEach((p, i) => {
      const s = f.project(p.x, p.y);
      if (i === 0) c.moveTo(s.x, s.y);
      else c.lineTo(s.x, s.y);
    });
  }

  /** Angle gauge: a quarter circle from level to straight up, on the side the tank faces. */
  private drawArc(f: AimFrame, pivot: { x: number; y: number }, facing: 1 | -1, angle: number, vis: number, color: string): void {
    const c = this.ctx;
    const e = this.emphasis;
    const at = (deg: number, r = ARC_RADIUS) => ({ x: pivot.x + Math.cos(rad(deg)) * r, y: pivot.y - Math.sin(rad(deg)) * r });
    const level = facing === 1 ? 0 : 180;
    const arc = (from: number, to: number, steps: number) => Array.from({ length: steps + 1 }, (_, i) => at(from + ((to - from) * i) / steps));
    this.polyline(f, arc(level, 90, 24));
    c.strokeStyle = `rgba(${INK},${0.32 * vis * e})`;
    c.lineWidth = 5;
    c.stroke();
    c.strokeStyle = `rgba(255,240,207,${0.45 * vis * e})`;
    c.lineWidth = 2;
    c.stroke();
    for (let d = 0; d <= 90; d += 15) {
      const deg = facing === 1 ? d : 180 - d;
      const major = d % 45 === 0;
      const a = f.project(at(deg, ARC_RADIUS - (major ? 9 : 5)).x, at(deg, ARC_RADIUS - (major ? 9 : 5)).y);
      const b = f.project(at(deg, ARC_RADIUS + (major ? 4 : 2)).x, at(deg, ARC_RADIUS + (major ? 4 : 2)).y);
      c.strokeStyle = `rgba(255,240,207,${(major ? 0.8 : 0.5) * vis * e})`;
      c.lineWidth = major ? 2.6 : 1.8;
      c.beginPath();
      c.moveTo(a.x, a.y);
      c.lineTo(b.x, b.y);
      c.stroke();
    }
    const clamped = Math.min(Math.max(angle, 0), 180);
    this.polyline(f, arc(level, clamped, 18));
    c.globalAlpha = 0.85 * vis * e;
    c.strokeStyle = color;
    c.lineWidth = 3.4;
    c.stroke();
    c.globalAlpha = 1;
    const m = f.project(at(clamped).x, at(clamped).y);
    c.fillStyle = `rgba(${INK},${0.85 * vis})`;
    c.beginPath();
    c.arc(m.x, m.y, 6.5, 0, Math.PI * 2);
    c.fill();
    c.globalAlpha = vis;
    c.fillStyle = color;
    c.beginPath();
    c.arc(m.x, m.y, 4.5, 0, Math.PI * 2);
    c.fill();
    c.globalAlpha = 1;
  }

  /**
   * The first moments of the shell's path, as a short dashed line that fades out and creeps
   * forward. (Loose dots read as random specks on a phone, so it is one joined line now.)
   */
  private drawPreview(f: AimFrame, muzzle: { x: number; y: number }, angle: number, vis: number): void {
    if (f.laser) {
      this.drawLaser(f, muzzle, angle, vis);
      return;
    }
    const pts = [muzzle, ...previewPath(f.terrain, muzzle, angle, this.powerShown, f.wind, 0.7, 0.025, f.gravity, f.range)];
    if (pts.length < 3) return;
    const c = this.ctx;
    const screen = pts.map((p) => f.project(p.x, p.y));
    const offset = -((f.time * 0.03) % 16);
    c.save();
    c.lineCap = 'round';
    c.setLineDash([7, 9]);
    c.lineDashOffset = offset;
    const first = screen[0]!;
    const last = screen[screen.length - 1]!;
    const fading = (rgb: string, alpha: number) => {
      const g = c.createLinearGradient(first.x, first.y, last.x, last.y);
      g.addColorStop(0, `rgba(${rgb},${alpha})`);
      g.addColorStop(1, `rgba(${rgb},0)`);
      return g;
    };
    const trace = (dy: number) => {
      c.beginPath();
      c.moveTo(first.x, first.y + dy);
      for (const p of screen) c.lineTo(p.x, p.y + dy);
      c.stroke();
    };
    const a = vis * this.emphasis;
    c.strokeStyle = fading(INK, 0.35 * a);
    c.lineWidth = 5;
    trace(1);
    c.strokeStyle = fading('255,240,207', 0.9 * a);
    c.lineWidth = 2.6;
    trace(0);
    c.restore();
  }

  /** Sniper laser sight: the whole flight, wind and all, as a red beam with a target ring where it lands. */
  private drawLaser(f: AimFrame, muzzle: { x: number; y: number }, angle: number, vis: number): void {
    const pts = [muzzle, ...previewPath(f.terrain, muzzle, angle, this.powerShown, f.wind, 15, 0.02, f.gravity, f.range)];
    if (pts.length < 2) return;
    const c = this.ctx;
    this.polyline(f, pts);
    c.strokeStyle = `rgba(255,40,40,${0.25 * vis})`;
    c.lineWidth = 7;
    c.stroke();
    c.strokeStyle = `rgba(255,90,80,${0.95 * vis})`;
    c.lineWidth = 2;
    c.setLineDash([10, 6]);
    c.lineDashOffset = -(f.time * 0.05) % 16;
    c.stroke();
    c.setLineDash([]);
    const end = pts[pts.length - 1]!;
    const s = f.project(end.x, end.y);
    c.strokeStyle = `rgba(255,90,80,${vis})`;
    c.lineWidth = 2.5;
    for (const r of [8, 15]) {
      c.beginPath();
      c.arc(s.x, s.y, r + Math.sin(f.time * 0.008) * 1.5, 0, Math.PI * 2);
      c.stroke();
    }
  }

  /** A row of chevrons from the muzzle: more of them light up, and warmer, as power rises. */
  private drawArrow(f: AimFrame, muzzle: { x: number; y: number }, angle: number, power01: number, vis: number, color: string): void {
    const c = this.ctx;
    const e = this.emphasis;
    const dir = { x: Math.cos(rad(angle)), y: -Math.sin(rad(angle)) };
    const at = (d: number) => f.project(muzzle.x + dir.x * d, muzzle.y + dir.y * d);
    const start = 26;
    const seg = (ARROW_REACH - start) / SEGMENTS;
    const lit = power01 * SEGMENTS;
    for (let i = 0; i < SEGMENTS; i += 1) {
      const fill = Math.min(1, Math.max(0, lit - i));
      const a = at(start + seg * i + seg * 0.18);
      const b = at(start + seg * (i + 1) - seg * 0.18);
      const w = 4.2 + i * 0.32;
      if (fill > 0) {
        c.strokeStyle = `rgba(${INK},${0.38 * fill * vis * e})`;
        c.lineWidth = w + 3;
        c.beginPath();
        c.moveTo(a.x, a.y);
        c.lineTo(b.x, b.y);
        c.stroke();
      }
      c.globalAlpha = (fill > 0 ? 0.4 + 0.6 * fill : 0.18) * vis * e;
      c.strokeStyle = fill > 0 ? color : '#fff0cf';
      c.lineWidth = w;
      c.beginPath();
      c.moveTo(a.x, a.y);
      c.lineTo(b.x, b.y);
      c.stroke();
      c.globalAlpha = 1;
    }
    const tip = at(start + (ARROW_REACH - start) * Math.max(power01, 0.04));
    const ahead = at(start + (ARROW_REACH - start) * Math.max(power01, 0.04) + 10);
    const len = Math.hypot(ahead.x - tip.x, ahead.y - tip.y) || 1;
    const dx = (ahead.x - tip.x) / len;
    const dy = (ahead.y - tip.y) / len;
    const hs = 8;
    c.globalAlpha = vis * e;
    c.fillStyle = color;
    c.beginPath();
    c.moveTo(tip.x + dx * hs * 1.4, tip.y + dy * hs * 1.4);
    c.lineTo(tip.x - dx * hs * 0.6 + dy * hs, tip.y - dy * hs * 0.6 - dx * hs);
    c.lineTo(tip.x - dx * hs * 0.6 - dy * hs, tip.y - dy * hs * 0.6 + dx * hs);
    c.closePath();
    c.fill();
    c.globalAlpha = 1;
  }

  /** "45°  72" in a small pill just beyond the arrow, kept on screen. */
  private drawLabel(f: AimFrame, muzzle: { x: number; y: number }, angle: number, power01: number, vis: number, color: string): void {
    const c = this.ctx;
    const elevation = Math.round(angle <= 90 ? angle : 180 - angle);
    const text = `${elevation}°   ${Math.round(this.powerShown)}`;
    c.font = `20px ${FONT}`;
    const tw = c.measureText(text).width;
    const halfW = tw / 2 + 12;
    const halfH = 15;
    const dir = { x: Math.cos(rad(angle)), y: -Math.sin(rad(angle)) };
    const tipD = 26 + (ARROW_REACH - 26) * Math.max(power01, 0.04);
    const tip = f.project(muzzle.x + dir.x * tipD, muzzle.y + dir.y * tipD);
    const ahead = f.project(muzzle.x + dir.x * (tipD + 20), muzzle.y + dir.y * (tipD + 20));
    const len = Math.hypot(ahead.x - tip.x, ahead.y - tip.y) || 1;
    const sx = (ahead.x - tip.x) / len;
    const sy = (ahead.y - tip.y) / len;
    const clear = halfW * Math.abs(sx) + halfH * Math.abs(sy) + 16;
    let x = tip.x + sx * clear;
    let y = tip.y + sy * clear;
    x = Math.min(f.width - halfW - 8, Math.max(halfW + 8, x));
    y = Math.min(f.height - halfH - 90, Math.max(halfH + 70, y));
    c.globalAlpha = vis;
    c.fillStyle = `rgba(${INK},${0.76 * this.emphasis})`;
    c.beginPath();
    c.roundRect(x - halfW, y - halfH, halfW * 2, halfH * 2, halfH);
    c.fill();
    c.strokeStyle = color;
    c.lineWidth = 1.6;
    c.stroke();
    c.fillStyle = '#fff0cf';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(text, x, y + 1);
    c.globalAlpha = 1;
  }

  dispose(): void {
    this.canvas.remove();
  }
}

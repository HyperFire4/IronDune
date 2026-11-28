import { useEffect, useRef } from 'react';

interface Layer { base: number; waves: [amp: number, freq: number, phase: number][]; speed: number; color: string }

const LAYERS: Layer[] = [
  { base: 0.6, waves: [[0.04, 0.0035, 0.5], [0.015, 0.011, 1.7]], speed: 4, color: '#a8663a' },
  { base: 0.7, waves: [[0.05, 0.0028, 2.2], [0.02, 0.009, 0.4]], speed: 8, color: '#8a4f2f' },
  { base: 0.8, waves: [[0.035, 0.0021, 1.0], [0.012, 0.0075, 3.1]], speed: 0, color: '#4b2f20' }, // battle ridge
  { base: 0.94, waves: [[0.03, 0.0016, 4.0], [0.01, 0.006, 0.2]], speed: 18, color: '#22150e' },
];
const RIDGE = 2;
const G = 700;

interface Tank { x: number; dir: 1 | -1; aim: number; recoil: number }
interface Shell { t0: number; T: number; x0: number; y0: number; vx: number; vy: number; trail: { x: number; y: number; t: number }[]; target: number }
interface Particle { x: number; y: number; vx: number; vy: number; age: number; life: number; r: number; kind: 'fire' | 'smoke' }

const heightAt = (L: Layer, x: number, h: number, t: number) => {
  let y = h * L.base;
  for (const [amp, freq, ph] of L.waves) y -= amp * h * Math.sin(freq * (x + L.speed * t) + ph);
  return y;
};

/**
 * Animated menu scene: two silhouette tanks trade shells across a ridge at dusk.
 * Pure canvas, no assets. Honors the reduce-motion setting by drawing one still frame.
 */
export function BattlefieldBackdrop({ animate }: { animate: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current!;
    const ctx = canvas.getContext('2d')!;
    let w = 0, h = 0, raf = 0, last = performance.now(), now = 0;
    const tanks: Tank[] = [{ x: 0, dir: 1, aim: 0.8, recoil: 0 }, { x: 0, dir: -1, aim: 0.8, recoil: 0 }];
    const particles: Particle[] = [];
    const motes = Array.from({ length: 36 }, () => ({ x: Math.random(), y: Math.random(), s: 6 + Math.random() * 14, r: 0.6 + Math.random() * 1.4 }));
    let shell: Shell | null = null;
    let turn = 0;
    let nextShot = 1.2;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = canvas.clientWidth; h = canvas.clientHeight;
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      tanks[0]!.x = w < 800 ? w * 0.2 : w * 0.56;
      tanks[1]!.x = w * 0.9;
      if (!animate) draw();
    };

    const ground = (x: number) => heightAt(LAYERS[RIDGE]!, x, h, 0);
    const slopeAt = (x: number) => Math.atan2(ground(x + 8) - ground(x - 8), 16);
    const scale = () => Math.max(0.9, Math.min(1.6, h / 620));

    const muzzle = (t: Tank) => {
      const s = scale(), sl = slopeAt(t.x);
      const lx = (2 + 26 * Math.cos(t.aim)) * t.dir * s, ly = (-21 - 26 * Math.sin(t.aim)) * s;
      const c = Math.cos(sl), sn = Math.sin(sl);
      return { x: t.x + lx * c - ly * sn, y: ground(t.x) + lx * sn + ly * c };
    };

    const fire = () => {
      const a = tanks[turn % 2]!, b = tanks[(turn + 1) % 2]!;
      turn += 1;
      const aimX = b.x + (Math.random() - 0.5) * 110;
      const from = muzzle(a);
      const T = 1.2 + Math.abs(aimX - from.x) / 1400;
      const toY = ground(aimX);
      const vx = (aimX - from.x) / T;
      const vy = (toY - from.y - 0.5 * G * T * T) / T;
      a.aim = Math.min(1.25, Math.max(0.35, Math.atan2(-vy, Math.abs(vx)) * 0.9));
      a.recoil = 7;
      shell = { t0: now, T, x0: from.x, y0: from.y, vx, vy, trail: [], target: aimX };
      for (let i = 0; i < 8; i += 1) particles.push({ x: from.x, y: from.y, vx: (Math.random() - 0.2) * 60 * a.dir, vy: -Math.random() * 50, age: 0, life: 0.9 + Math.random(), r: 4 + Math.random() * 5, kind: 'smoke' });
    };

    const explode = (x: number, y: number) => {
      for (let i = 0; i < 22; i += 1) {
        const ang = Math.random() * Math.PI, sp = 60 + Math.random() * 220;
        particles.push({ x, y, vx: Math.cos(ang) * sp * (Math.random() < 0.5 ? -1 : 1), vy: -Math.sin(ang) * sp, age: 0, life: 0.5 + Math.random() * 0.5, r: 3 + Math.random() * 5, kind: 'fire' });
      }
      for (let i = 0; i < 14; i += 1) {
        particles.push({ x: x + (Math.random() - 0.5) * 30, y, vx: (Math.random() - 0.5) * 40, vy: -20 - Math.random() * 50, age: 0, life: 1.6 + Math.random() * 1, r: 8 + Math.random() * 10, kind: 'smoke' });
      }
    };

    const drawTank = (t: Tank) => {
      const s = scale(), sl = slopeAt(t.x);
      ctx.save();
      ctx.translate(t.x - t.dir * t.recoil * Math.cos(sl), ground(t.x) - t.dir * t.recoil * Math.sin(sl));
      ctx.rotate(sl);
      ctx.scale(t.dir * s, s);
      ctx.fillStyle = '#120b07';
      ctx.beginPath(); ctx.roundRect(-22, -9, 44, 9, 4); ctx.fill();
      ctx.beginPath(); ctx.moveTo(-20, -9); ctx.lineTo(-14, -18); ctx.lineTo(16, -18); ctx.lineTo(22, -9); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.arc(0, -18, 9, Math.PI, 0); ctx.fill();
      ctx.save(); ctx.translate(2, -21); ctx.rotate(-t.aim); ctx.fillRect(0, -1.8, 26, 3.6); ctx.restore();
      ctx.strokeStyle = 'rgba(245,154,77,0.45)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(-14, -18); ctx.lineTo(16, -18); ctx.stroke();
      ctx.beginPath(); ctx.arc(0, -18, 9, Math.PI * 1.05, Math.PI * 1.6); ctx.stroke();
      ctx.restore();
    };

    const draw = () => {
      const sky = ctx.createLinearGradient(0, 0, 0, h * 0.7);
      sky.addColorStop(0, '#1c272b'); sky.addColorStop(0.45, '#46514c'); sky.addColorStop(0.85, '#d98c4a'); sky.addColorStop(1, '#f0b06a');
      ctx.fillStyle = sky; ctx.fillRect(0, 0, w, h);
      // low sun
      const sx = w * 0.74, sy = h * 0.5, sr = Math.min(w, h) * 0.085;
      const glow = ctx.createRadialGradient(sx, sy, sr * 0.4, sx, sy, sr * 4);
      glow.addColorStop(0, 'rgba(255,196,120,0.55)'); glow.addColorStop(1, 'rgba(255,196,120,0)');
      ctx.fillStyle = glow; ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#f7c586'; ctx.beginPath(); ctx.arc(sx, sy, sr, 0, Math.PI * 2); ctx.fill();

      LAYERS.forEach((L, i) => {
        ctx.fillStyle = L.color;
        ctx.beginPath(); ctx.moveTo(0, h);
        for (let x = 0; x <= w + 6; x += 6) ctx.lineTo(x, heightAt(L, x, h, now));
        ctx.lineTo(w, h); ctx.closePath(); ctx.fill();
        if (i === RIDGE) tanks.forEach(drawTank);
      });

      // ambient dust
      ctx.fillStyle = 'rgba(240,200,140,0.28)';
      for (const m of motes) { ctx.beginPath(); ctx.arc(m.x * w, m.y * h * 0.9 + h * 0.1, m.r, 0, Math.PI * 2); ctx.fill(); }

      if (shell) {
        ctx.lineWidth = 2.5; ctx.lineCap = 'round';
        for (let i = 1; i < shell.trail.length; i += 1) {
          const p0 = shell.trail[i - 1]!, p1 = shell.trail[i]!;
          const a = Math.max(0, 1 - (now - p1.t) / 0.7);
          ctx.strokeStyle = `rgba(255,214,160,${(a * 0.7).toFixed(3)})`;
          ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y); ctx.stroke();
        }
        const p = shell.trail[shell.trail.length - 1];
        if (p) { ctx.fillStyle = '#fff1d6'; ctx.beginPath(); ctx.arc(p.x, p.y, 3.2, 0, Math.PI * 2); ctx.fill(); }
      }
      for (const p of particles) {
        const k = p.age / p.life;
        if (p.kind === 'fire') ctx.fillStyle = `rgba(${Math.round(255 - k * 90)},${Math.round(170 - k * 110)},${Math.round(70 - k * 40)},${(1 - k).toFixed(3)})`;
        else ctx.fillStyle = `rgba(60,50,44,${(0.38 * (1 - k)).toFixed(3)})`;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r * (p.kind === 'smoke' ? 1 + k * 1.6 : 1 - k * 0.5), 0, Math.PI * 2); ctx.fill();
      }
    };

    const frame = (ts: number) => {
      const dt = Math.min(0.05, (ts - last) / 1000); last = ts; now += dt;
      for (const m of motes) { m.x += (m.s * dt) / Math.max(w, 1); if (m.x > 1.02) m.x = -0.02; }
      for (const t of tanks) t.recoil = Math.max(0, t.recoil - dt * 18);
      if (!shell && now >= nextShot) fire();
      if (shell) {
        const t = now - shell.t0;
        const x = shell.x0 + shell.vx * t, y = shell.y0 + shell.vy * t + 0.5 * G * t * t;
        shell.trail.push({ x, y, t: now });
        if (shell.trail.length > 60) shell.trail.shift();
        if (t >= shell.T) { explode(x, ground(x)); shell = null; nextShot = now + 2.4 + Math.random() * 1.2; }
      }
      for (let i = particles.length - 1; i >= 0; i -= 1) {
        const p = particles[i]!;
        p.age += dt; p.x += p.vx * dt; p.y += p.vy * dt;
        p.vy += (p.kind === 'fire' ? 380 : -14) * dt; p.vx *= 0.99;
        if (p.age >= p.life) particles.splice(i, 1);
      }
      draw();
      raf = requestAnimationFrame(frame);
    };

    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    resize();
    if (animate) raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); };
  }, [animate]);

  return <canvas ref={ref} className="menu__backdrop" aria-hidden="true" />;
}

import type { TankState } from '@irondune/shared';
import type { TankView } from './TankView';

interface Tag {
  el: HTMLDivElement;
  hp: HTMLElement;
  ghost: HTMLElement;
  marker: HTMLElement;
  crown: HTMLElement;
  name: HTMLElement;
  perks: HTMLElement;
  perksShown: string;
  shown: string;
}

interface Popup { el: HTMLDivElement; x: number; y: number; t: number; life: number }

/** Screen position (px) of a 3D point, or null when it is behind the camera. */
export type Project3 = (x: number, y: number, z: number) => { x: number; y: number } | null;

const POPUP_LIFE = 1.3;

/**
 * Names, health bars, the turn marker, the winner's crown and floating damage numbers.
 * Plain HTML laid over the 3D view and moved to follow the tanks: always crisp, any zoom.
 */
export class Labels {
  readonly root: HTMLDivElement;
  private readonly tags = new Map<string, Tag>();
  private readonly popups: Popup[] = [];
  private readonly hitFlash: HTMLDivElement;

  constructor(parent: HTMLElement) {
    this.root = document.createElement('div');
    this.root.className = 'world-labels';
    this.hitFlash = document.createElement('div');
    this.hitFlash.className = 'hit-flash';
    this.root.appendChild(this.hitFlash);
    parent.appendChild(this.root);
  }

  private tag(t: TankState): Tag {
    let tag = this.tags.get(t.id);
    if (tag) return tag;
    const el = document.createElement('div');
    el.className = 'wtag';
    el.innerHTML =
      '<i class="wtag__crown"></i><i class="wtag__marker"></i><span class="wtag__perks"></span><span class="wtag__name"></span><span class="wtag__bar"><i class="wtag__ghost"></i><i class="wtag__hp"></i></span>';
    this.root.appendChild(el);
    tag = {
      el,
      hp: el.querySelector('.wtag__hp')!,
      ghost: el.querySelector('.wtag__ghost')!,
      marker: el.querySelector('.wtag__marker')!,
      crown: el.querySelector('.wtag__crown')!,
      name: el.querySelector('.wtag__name')!,
      perks: el.querySelector('.wtag__perks')!,
      perksShown: '',
      shown: '',
    };
    tag.name.textContent = t.name;
    this.tags.set(t.id, tag);
    return tag;
  }

  update(tanks: TankState[], views: Map<string, TankView>, currentId: string | null, project: Project3, dt: number): void {
    for (const t of tanks) {
      const v = views.get(t.id);
      if (!v) continue;
      const tag = this.tag(t);
      const p = project(v.x, -v.y + 60 * v.size, 0);
      const show = (t.alive || v.winner) && p !== null;
      if (!show) {
        if (tag.shown !== 'none') {
          tag.el.style.display = 'none';
          tag.shown = 'none';
        }
        continue;
      }
      if (tag.shown !== 'block') {
        tag.el.style.display = '';
        tag.shown = 'block';
      }
      tag.el.style.transform = `translate3d(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px, 0)`;
      tag.el.dataset.current = String(t.alive && t.id === currentId);
      tag.el.dataset.winner = String(v.winner);
      tag.el.dataset.alive = String(t.alive);
      const pct = Math.max(0, v.hpShown / t.maxHp);
      tag.hp.style.width = `${pct * 100}%`;
      tag.hp.dataset.tone = pct > 0.5 ? 'ok' : pct > 0.25 ? 'warn' : 'bad';
      // v1.9: crate bonuses everyone can see (a shield is worth knowing about before you shoot).
      const perks = [t.perks?.block ? '<b data-k="block">SHIELD</b>' : '', t.perks?.power ? '<b data-k="power">2× DMG</b>' : '', t.perks?.fuel ? '<b data-k="fuel">FUEL ×2</b>' : ''].join('');
      if (perks !== tag.perksShown) {
        tag.perksShown = perks;
        tag.perks.innerHTML = perks;
      }
      tag.ghost.style.width = `${Math.max(0, v.hpGhost / t.maxHp) * 100}%`;
    }
    for (let i = this.popups.length - 1; i >= 0; i -= 1) {
      const pop = this.popups[i]!;
      pop.t += dt;
      const u = pop.t / pop.life;
      if (u >= 1) {
        pop.el.remove();
        this.popups.splice(i, 1);
        continue;
      }
      const p = project(pop.x, pop.y + 54 * (1 - (1 - u) ** 3), 0);
      if (!p) continue;
      pop.el.style.transform = `translate3d(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px, 0) translate(-50%, -100%)`;
      pop.el.style.opacity = String(1 - u * u);
    }
  }

  /** Floating text at a 3D point (y up). */
  popup(x: number, y: number, text: string, color: string, size = 26, life = POPUP_LIFE): void {
    const el = document.createElement('div');
    el.className = 'wpopup';
    el.textContent = text;
    el.style.color = color;
    el.style.fontSize = `${size}px`;
    this.root.appendChild(el);
    this.popups.push({ el, x, y, t: 0, life });
  }

  /** A red flash around the edges of the screen: you were hit. */
  hurt(): void {
    this.hitFlash.classList.remove('hit-flash--on');
    void this.hitFlash.offsetWidth; // restart the animation
    this.hitFlash.classList.add('hit-flash--on');
  }

  dispose(): void {
    this.root.remove();
  }
}

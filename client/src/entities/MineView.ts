import * as THREE from 'three';
import { surfaceY, type MineState } from '@irondune/shared';

/**
 * Scout mines: a squat dark disc half sunk in the ground with a blinking red light.
 * Your own side's mines are easy to see; an enemy's are faint, so you have to look for them.
 */
export class Mines {
  readonly group = new THREE.Group();
  private readonly views = new Map<number, { mesh: THREE.Group; light: THREE.MeshBasicMaterial; phase: number }>();
  private readonly body = new THREE.MeshStandardMaterial({ color: 0x2a2d2a, roughness: 0.6, metalness: 0.5 });
  private readonly faint = new THREE.MeshStandardMaterial({ color: 0x2a2d2a, roughness: 0.6, metalness: 0.5, transparent: true, opacity: 0.35 });
  private readonly disc = new THREE.CylinderGeometry(11, 13, 6, 18);
  private readonly cap = new THREE.SphereGeometry(3.2, 10, 8);
  private time = 0;

  constructor(private readonly terrain: number[]) {
    this.group.name = 'mines';
  }

  /** Brings the mines in line with the snapshot. Returns the mines that are new (for a sound). */
  sync(mines: readonly MineState[], friendly: (owner: string) => boolean): MineState[] {
    const fresh: MineState[] = [];
    const live = new Set<number>();
    for (const m of mines) {
      live.add(m.id);
      let v = this.views.get(m.id);
      if (!v) {
        const own = friendly(m.owner);
        const mesh = new THREE.Group();
        mesh.add(new THREE.Mesh(this.disc, own ? this.body : this.faint));
        const light = new THREE.MeshBasicMaterial({ color: 0xff3030, transparent: true, opacity: own ? 1 : 0.4 });
        const cap = new THREE.Mesh(this.cap, light);
        cap.position.y = 4;
        mesh.add(cap);
        this.group.add(mesh);
        v = { mesh, light, phase: Math.random() * 6 };
        this.views.set(m.id, v);
        fresh.push(m);
      }
      // The ground may have been dug or built up since: sit on it.
      v.mesh.position.set(m.x, -surfaceY(this.terrain, m.x) + 1, 8);
    }
    for (const [id, v] of this.views) {
      if (live.has(id)) continue;
      this.group.remove(v.mesh);
      v.light.dispose();
      this.views.delete(id);
    }
    return fresh;
  }

  update(dt: number): void {
    this.time += dt;
    for (const v of this.views.values()) {
      const on = Math.sin((this.time + v.phase) * 5) > 0.2;
      v.light.color.setHex(on ? 0xff3030 : 0x4a1010);
    }
  }

  dispose(): void {
    for (const v of this.views.values()) v.light.dispose();
    this.body.dispose();
    this.faint.dispose();
    this.disc.dispose();
    this.cap.dispose();
  }
}

import { useId } from 'react';
import type { TankClassId } from '@irondune/shared';
import { paintFrom } from './tankArt/palette';
import { ArtDefs, GroundShadow } from './tankArt/parts';
import { BackKit, FrontKit, Gun, Hull, Tracks, Turret, buildOf, layout } from './tankArt/classes';

/** A detailed side view of a class's tank (v1.7): shaded hull, tracks with road wheels, turret, gun and class kit. */
export function TankBadge({ cls, color = '#7b8746' }: { cls: TankClassId; color?: string }) {
  const p = `tb${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const paint = paintFrom(color);
  const b = buildOf(cls);
  const l = layout(cls);
  return (
    <svg className="tb" viewBox="6 12 232 100" aria-hidden="true">
      <ArtDefs p={p} paint={paint} />
      <GroundShadow p={p} x0={l.x0} x1={l.x1} />
      <BackKit cls={cls} p={p} paint={paint} l={l} />
      <Tracks p={p} x0={l.x0} x1={l.x1} h={b.th} wheels={b.wheels} returnRollers={b.rollers} />
      <Hull p={p} paint={paint} h={l.hull} skirt={b.skirt} />
      <Turret p={p} paint={paint} t={l.tur} cupola={b.cupola !== false} />
      <Gun p={p} paint={paint} g={l.gun} />
      <FrontKit cls={cls} p={p} paint={paint} l={l} />
    </svg>
  );
}

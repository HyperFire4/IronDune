import { useRef } from 'react';
import { AIM } from '@irondune/shared';
import { aimControl, useAimDraft } from '../network/aimControl';
import { Button } from './Button';

const CX = 70;
const CY = 72;
const R = 58;
const polar = (deg: number, r: number) => {
  const a = (deg * Math.PI) / 180;
  return { x: CX + Math.cos(a) * r, y: CY - Math.sin(a) * r };
};

/** Half-circle dial. Drag or tap anywhere on it to point the barrel; 0 is right, 90 straight up, 180 left. */
function Dial({ angle, power }: { angle: number; power: number }) {
  const ref = useRef<SVGSVGElement>(null);
  const set = (e: React.PointerEvent) => {
    const box = ref.current!.getBoundingClientRect();
    const x = ((e.clientX - box.left) / box.width) * 140 - CX;
    const y = CY - ((e.clientY - box.top) / box.height) * 82;
    const deg = y < 0 ? (x >= 0 ? 0 : 180) : (Math.atan2(y, x) * 180) / Math.PI;
    aimControl.edit(deg, aimControl.getDraft()?.power ?? power);
  };
  const tip = polar(angle, R - 4);
  const ticks = [];
  for (let d = 0; d <= 180; d += 15) {
    const major = d % 45 === 0;
    const a = polar(d, R + 2);
    const b = polar(d, R - (major ? 9 : 5));
    ticks.push(<line key={d} x1={a.x} y1={a.y} x2={b.x} y2={b.y} className={major ? 'dial__tick dial__tick--major' : 'dial__tick'} />);
  }
  const from = polar(0, R);
  const to = polar(180, R);
  const fill = polar(angle, R);
  return (
    <svg
      ref={ref}
      viewBox="0 0 140 82"
      className="dial"
      role="slider"
      aria-label="Barrel angle. Keys Q and E rotate it."
      aria-valuemin={0}
      aria-valuemax={180}
      aria-valuenow={Math.round(angle)}
      onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); set(e); }}
      onPointerMove={(e) => { if (e.buttons) set(e); }}
    >
      <path d={`M${from.x} ${from.y} A${R} ${R} 0 0 0 ${to.x} ${to.y}`} className="dial__track" />
      <path d={`M${from.x} ${from.y} A${R} ${R} 0 0 0 ${fill.x} ${fill.y}`} className="dial__fill" />
      {ticks}
      <line x1={CX} y1={CY} x2={tip.x} y2={tip.y} className="dial__needle" />
      <circle cx={CX} cy={CY} r="5" className="dial__hub" />
    </svg>
  );
}

export function AimPanel() {
  const draft = useAimDraft();
  if (!draft) return null;
  const angle = draft.angle;
  const power = draft.power;
  return (
    <section className="plate aim" aria-label="Aim and fire">
      <div className="aim__angle">
        <Dial angle={angle} power={power} />
        <div className="aim__row aim__row--tight">
          <button type="button" className="aim__step" aria-label="Rotate barrel counter-clockwise" onClick={() => aimControl.nudge(1, 0)}>↺</button>
          <output className="aim__value" aria-live="off">{Math.round(angle)}°</output>
          <button type="button" className="aim__step" aria-label="Rotate barrel clockwise" onClick={() => aimControl.nudge(-1, 0)}>↻</button>
        </div>
      </div>

      <div className="aim__power">
        <label className="aim__label" htmlFor="power-range">Power <output className="aim__value">{Math.round(power)}</output></label>
        <div className="aim__row">
          <button type="button" className="aim__step" aria-label="Less power" onClick={() => aimControl.nudge(0, -1)}>−</button>
          <input
            id="power-range"
            className="aim__range"
            type="range"
            min={AIM.minPower}
            max={AIM.maxPower}
            step={1}
            value={Math.round(power)}
            onChange={(e) => aimControl.edit(aimControl.getDraft()?.angle ?? angle, Number(e.target.value))}
          />
          <button type="button" className="aim__step" aria-label="More power" onClick={() => aimControl.nudge(0, 1)}>+</button>
        </div>
      </div>

      <Button variant="primary" className="aim__fire" onClick={(e) => { e.currentTarget.blur(); aimControl.fire(); }} sub="Space">
        Fire
      </Button>
    </section>
  );
}

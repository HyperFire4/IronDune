import type { ReactNode } from 'react';

/** A stencilled section heading with a number tab: "02  COMBATANTS". */
export function SectionHead({ n, title, children }: { n: string; title: string; children?: ReactNode }) {
  return (
    <div className="shead">
      <span className="shead__n" aria-hidden="true">{n}</span>
      <h2 className="shead__title">{title}</h2>
      {children && <div className="shead__extra">{children}</div>}
    </div>
  );
}

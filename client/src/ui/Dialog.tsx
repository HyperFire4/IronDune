import { useEffect, useRef, type ReactNode } from 'react';

interface Props {
  title: string;
  onClose?: () => void;
  children: ReactNode;
  className?: string;
  /** Small stencilled label in the header, like "Field manual". */
  tag?: string;
}

/** A steel case: stencilled header with a hazard edge, a steel body. Escape or the X closes it. */
export function Dialog({ title, onClose, children, className, tag }: Props) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.querySelector<HTMLElement>('.dialog__body input, .dialog__body button.btn--primary, .dialog__body button')?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && onClose) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      prev?.focus?.();
    };
  }, [onClose]);

  return (
    <div className="scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
      <div className={className ? `plate dialog ${className}` : 'plate dialog'} role="dialog" aria-modal="true" aria-label={title} ref={ref}>
        <header className="dialog__head">
          <h2 className="plate__title">{title}</h2>
          {tag && <span className="dialog__tag">{tag}</span>}
          {onClose && (
            <button type="button" className="ibtn dialog__close" onClick={onClose} aria-label="Close">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
            </button>
          )}
        </header>
        <div className="dialog__body">{children}</div>
      </div>
    </div>
  );
}

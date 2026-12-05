import { useEffect, useRef, type ReactNode } from 'react';
import { Button } from './Button';

interface Props {
  title: string;
  onClose?: () => void;
  children: ReactNode;
  className?: string;
}

export function Dialog({ title, onClose, children, className }: Props) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.querySelector<HTMLElement>('input, button.btn--primary, button')?.focus();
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
        {onClose && (
          <Button variant="ghost" small className="dialog__close" onClick={onClose} aria-label="Close">
            Close
          </Button>
        )}
        <h2 className="plate__title">{title}</h2>
        {children}
      </div>
    </div>
  );
}

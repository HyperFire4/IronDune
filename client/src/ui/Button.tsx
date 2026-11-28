import type { ButtonHTMLAttributes, ReactNode } from 'react';

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'steel' | 'primary' | 'ghost' | 'danger';
  small?: boolean;
  wide?: boolean;
  /** Second, smaller line under the label. */
  sub?: ReactNode;
}

export function Button({ variant = 'steel', small, wide, sub, children, className = '', type = 'button', ...rest }: Props) {
  const cls = ['btn', variant !== 'steel' && `btn--${variant}`, small && 'btn--small', wide && 'btn--wide', className]
    .filter(Boolean)
    .join(' ');
  return (
    <button type={type} className={cls} {...rest}>
      {children}
      {sub ? <small>{sub}</small> : null}
    </button>
  );
}

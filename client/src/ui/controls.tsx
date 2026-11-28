interface SegOption<T> { value: T; label: string }

export function Segmented<T extends string | number>(props: {
  label: string; value: T; options: SegOption<T>[]; onChange: (v: T) => void; disabled?: boolean;
}) {
  return (
    <div className="seg" role="radiogroup" aria-label={props.label}>
      {props.options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          role="radio"
          aria-checked={o.value === props.value}
          disabled={props.disabled}
          onClick={() => props.onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Stepper(props: {
  label: string; value: number; min: number; max: number; onChange: (v: number) => void; disabled?: boolean;
}) {
  const { value, min, max, onChange, disabled } = props;
  return (
    <div className="stepper" role="group" aria-label={props.label}>
      <button type="button" aria-label={`Fewer ${props.label}`} disabled={disabled || value <= min} onClick={() => onChange(value - 1)}>−</button>
      <output aria-live="polite">{value}</output>
      <button type="button" aria-label={`More ${props.label}`} disabled={disabled || value >= max} onClick={() => onChange(value + 1)}>+</button>
    </div>
  );
}

export function Toggle(props: { label: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <button type="button" role="switch" className="switch" aria-checked={props.checked} disabled={props.disabled} onClick={() => props.onChange(!props.checked)}>
      <i aria-hidden="true" />
      {props.label}
    </button>
  );
}

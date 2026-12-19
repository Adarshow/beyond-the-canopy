import { useId } from "react";
import { Icon } from "./Icon";

interface SelectButtonProps<T extends string> {
  label: string;
  icon: string;
  iconClassName?: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
  title?: string;
  disabled?: boolean;
}

/** A native select dressed as the Stitch secondary button, so keyboard and screen-reader behaviour stay native. */
export function SelectButton<T extends string>({ label, icon, iconClassName = "text-on-surface-variant", value, options, onChange, title, disabled }: SelectButtonProps<T>) {
  const id = useId();
  return (
    <div className="relative inline-flex items-center gap-gutter-sm pl-gutter-md pr-gutter-sm py-gutter-sm rounded bg-surface-container border border-outline text-on-surface hover:bg-surface-container-high transition-colors duration-state-change">
      <Icon name={icon} className={`text-headline-sm ${iconClassName}`} />
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <select
        id={id}
        value={value}
        disabled={disabled}
        title={title}
        onChange={(event) => onChange(event.target.value as T)}
        className="appearance-none bg-transparent border-0 p-0 pr-gutter-lg font-label text-label-lg text-on-surface focus:ring-0 cursor-pointer disabled:cursor-not-allowed"
      >
        {options.map((option) => (
          <option key={option.value} value={option.value} className="bg-surface-container text-on-surface">
            {option.label}
          </option>
        ))}
      </select>
      <Icon name="expand_more" className="text-headline-sm text-on-surface-variant absolute right-gutter-sm pointer-events-none" />
    </div>
  );
}

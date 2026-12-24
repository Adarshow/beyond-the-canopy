import { ShadcnButton } from "./shadcn-button";

interface SegmentedControlProps<T extends string> {
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  label: string;
}

export function SegmentedControl<T extends string>({ options, value, onChange, label }: SegmentedControlProps<T>) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap items-center gap-gutter-xs bg-surface-container-low p-1 rounded border border-outline">
      {options.map((option) => {
        const active = option.value === value;
        return (
          <ShadcnButton variant="ghost" size="sm"
            key={option.value}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(option.value)}
            className={`px-gutter-md py-1 rounded-sm font-label text-label-sm transition-colors duration-state-change ${
              active ? "bg-primary/10 text-primary shadow-sm ring-1 ring-inset ring-primary/15" : "text-on-surface-variant hover:text-on-surface"
            }`}
          >
            {option.label}
          </ShadcnButton>
        );
      })}
    </div>
  );
}

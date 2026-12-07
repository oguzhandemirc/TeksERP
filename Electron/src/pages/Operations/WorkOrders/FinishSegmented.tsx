import { cn } from "@/lib/utils";

interface SegmentedProps<T extends string> {
  label: string;
  value: T | null;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  small?: boolean;
}

/** Bölmeli düğme — tek seçim (radyo grubu); seçenek az olduğunda açılır liste yerine. */
export function Segmented<T extends string>({ label, value, options, onChange, small }: SegmentedProps<T>) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex flex-wrap overflow-hidden rounded-md border">
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(o.value)}
            className={cn(
              "border-r font-medium transition-colors last:border-r-0",
              small ? "px-2.5 py-1 text-xs" : "px-3 py-1.5 text-sm",
              on ? "bg-primary text-primary-foreground" : "bg-background hover:bg-muted",
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

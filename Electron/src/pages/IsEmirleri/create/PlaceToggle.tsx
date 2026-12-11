// İçeride / Fasonda iki düğmesi — her aşama bölümünde aynı dil (K6: fason ayrı tür değil).
import { cn } from "@/lib/utils";

export type Place = "IN" | "OUT";

export function PlaceToggle({ value, onChange, testId }: { value: Place; onChange: (p: Place) => void; testId: string }) {
  const opt = (p: Place, label: string) => (
    <button type="button" role="radio" aria-checked={value === p} data-testid={`${testId}-${p}`} onClick={() => onChange(p)}
      className={cn("flex-1 rounded-md px-3 py-1.5 text-sm", value === p ? "bg-primary text-primary-foreground" : "hover:bg-muted")}>
      {label}
    </button>
  );
  return (
    <div className="flex gap-1 rounded-lg border border-card-border p-1" role="radiogroup" aria-label="Nerede yapılacak">
      {opt("IN", "İçeride")}
      {opt("OUT", "Fasonda")}
    </div>
  );
}

import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, SlidersHorizontal } from "lucide-react";

const STYLES = {
  in: { cls: "bg-emerald-50 text-emerald-600", Icon: ArrowDownLeft, label: "Stock in" },
  out: { cls: "bg-brand-soft text-brand", Icon: ArrowUpRight, label: "Stock out" },
  adjust: { cls: "bg-amber-50 text-amber-600", Icon: SlidersHorizontal, label: "Adjustment" },
  transfer: { cls: "bg-sky-50 text-sky-700", Icon: ArrowLeftRight, label: "Transfer" },
} as const;

export function MovementBadge({ type, withLabel = false }: { type: "in" | "out" | "adjust" | "transfer"; withLabel?: boolean }) {
  const { cls, Icon, label } = STYLES[type];
  if (withLabel) {
    return (
      <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${cls}`}>
        <Icon className="h-3 w-3" /> {label}
      </span>
    );
  }
  return (
    <span title={label} className={`grid h-8 w-8 shrink-0 place-items-center rounded-full ${cls}`}>
      <Icon className="h-4 w-4" />
    </span>
  );
}

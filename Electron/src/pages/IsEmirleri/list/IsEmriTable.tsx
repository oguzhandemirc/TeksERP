// Birleşik iş emri tablosu: Ana iş emri tek satır, oka basınca aşamaları (children) altında açılır.
// Satır tıklaması detaya gider (hedef `rowTarget`); ok tıklaması yalnız katlar. Dar ekranda yatay kayar.
import { Fragment, useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { formatCalendarDay } from "@/lib/factory-time";
import { kindLabel, STATUS_GROUP_META } from "../labels";
import type { IsEmriRow } from "../types";

interface Props {
  rows: IsEmriRow[];
  onOpen: (row: IsEmriRow) => void;
}

const TH = "px-3 py-2 text-left text-xs font-medium text-muted-foreground whitespace-nowrap";
const TD = "px-3 py-2 text-sm align-middle";

export function IsEmriTable({ rows, onOpen }: Props) {
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const toggle = (id: string) =>
    setOpen((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  return (
    <div className="w-full overflow-x-auto">
      <table className="w-full min-w-[720px] border-collapse" data-testid="is-emri-table">
        <thead className="sticky top-0 z-10 bg-card">
          <tr className="border-b">
            <th className={`${TH} w-8`} aria-label="Aç / kapa" />
            <th className={TH}>Numara</th>
            <th className={TH}>Tür</th>
            <th className={TH}>Ne</th>
            <th className={TH}>Müşteri</th>
            <th className={TH}>Miktar</th>
            <th className={TH}>Termin</th>
            <th className={TH}>Durum</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const kids = r.children ?? [];
            const expanded = open.has(r.id);
            return (
              <Fragment key={`${r.kind}:${r.id}`}>
                <Row row={r} depth={0} onOpen={onOpen} toggle={kids.length > 0 ? () => toggle(r.id) : undefined} expanded={expanded} />
                {expanded && kids.map((c) => <Row key={`${c.kind}:${c.id}`} row={c} depth={1} onOpen={onOpen} />)}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function Row({ row, depth, onOpen, toggle, expanded }: { row: IsEmriRow; depth: number; onOpen: (r: IsEmriRow) => void; toggle?: () => void; expanded?: boolean }) {
  const meta = STATUS_GROUP_META[row.statusGroup];
  return (
    <tr
      className={`cursor-pointer border-b hover:bg-muted/50 ${depth > 0 ? "bg-muted/20" : ""}`}
      data-testid={depth > 0 ? "is-emri-child-row" : "is-emri-row"}
      onClick={() => onOpen(row)}
    >
      <td className={TD}>
        {toggle && (
          <button
            type="button"
            className="rounded p-0.5 hover:bg-muted"
            aria-label={expanded ? "Aşamaları gizle" : "Aşamaları göster"}
            aria-expanded={expanded}
            data-testid="is-emri-toggle"
            onClick={(e) => {
              e.stopPropagation();
              toggle();
            }}
          >
            {expanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
          </button>
        )}
      </td>
      <td className={`${TD} whitespace-nowrap font-medium ${depth > 0 ? "pl-8" : ""}`}>{row.number}</td>
      <td className={`${TD} whitespace-nowrap`}>
        {kindLabel(row.kind)}
        {depth === 0 && row.kind !== "PLAN" && row.planNumber && <span className="text-muted-foreground ml-1 text-xs">({row.planNumber})</span>}
      </td>
      <td className={TD}>{row.title}</td>
      <td className={TD}>{row.customerName ?? "—"}</td>
      <td className={`${TD} whitespace-nowrap`}>{row.quantityLabel ?? "—"}</td>
      <td className={`${TD} whitespace-nowrap`}>{formatCalendarDay(row.plannedEndDate)}</td>
      <td className={TD}>
        <Badge variant={meta.tone} title={row.status}>{meta.label}</Badge>
      </td>
    </tr>
  );
}

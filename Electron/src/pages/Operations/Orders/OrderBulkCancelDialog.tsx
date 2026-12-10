import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { BulkCancelDialog, type BulkCancelView } from "@/components/operations/BulkCancelDialog";
import { reasonPresetService, type ReasonPreset } from "@/pages/ReasonPresets/service";
import { TERIM } from "@/lib/terim";
import { orderService, type OrderCancelAction } from "./service";
import type { Order } from "./types";
import { buildOrderCancelReason, loadOrderCancelPlan, type OrderBlocked, type OrderPlanned } from "./bulk-cancel";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** İptal hedefi — seçimdeki sırayla. */
  orders: Order[];
  /** Koşu bittiğinde — seçim temizlenir. */
  onDone?: () => void;
}

const ACTION_SHORT: Record<OrderCancelAction, string> = {
  UNLINK_ONLY: "bağı koparılır",
  CONVERT_TO_STOCK: "stoğa çevrilir",
  get CANCEL_WO() { return `${TERIM.terbiyeIsEmri.tekilKucuk} iptal edilir`; },
};

const VIEW: BulkCancelView<Order, OrderPlanned, OrderBlocked> = {
  noun: "sipariş",
  plannedTarget: (p) => p.order,
  blockedTarget: (b) => b.order,
  blockedReason: (b) => b.reason,
  label: (o) => (
    <>
      <span className="font-mono font-semibold">{o.orderNumber}</span>{" "}
      <span className="text-muted-foreground">{o.customer?.name ?? "—"}</span>
    </>
  ),
  labelText: (o) => o.orderNumber,
  plannedDetail: (p) =>
    p.workOrders.length > 0
      ? p.workOrders.map((wo) => `${wo.workOrderNumber}: ${ACTION_SHORT[wo.defaultAction]}`).join(" · ")
      : null,
};

/** Sipariş iptal sebebi — katalogdan; toplu akışta BİR KEZ sorulur. */
function useOrderCancelReason(open: boolean) {
  const [code, setCode] = useState("");
  const [text, setText] = useState("");
  const presets = useQuery({
    queryKey: ["reason-presets", "order-cancel"],
    queryFn: () => reasonPresetService.list(false),
    enabled: open,
    staleTime: 5 * 60_000,
  });
  const options = useMemo(
    () => (presets.data ?? []).filter((p) => p.kind === "ORDER_CANCEL").sort((a, b) => a.sortOrder - b.sortOrder),
    [presets.data],
  );
  useEffect(() => {
    if (open) {
      setCode("");
      setText("");
    }
  }, [open]);
  const chosen = options.find((p) => p.code === code);
  return { code, setCode, text, setText, options, chosen, needsText: chosen?.requiresText === true };
}

function ReasonField({ r }: { r: ReturnType<typeof useOrderCancelReason> }) {
  return (
    <div className="grid gap-1">
      <label htmlFor="bulk-cancel-reason" className="text-xs text-muted-foreground">
        İptal sebebi (isteğe bağlı, seçilen bütün siparişlere yazılır)
      </label>
      <select
        id="bulk-cancel-reason"
        className="h-8 rounded-md border bg-background px-2 text-sm"
        value={r.code}
        onChange={(e) => {
          r.setCode(e.target.value);
          r.setText("");
        }}
      >
        <option value="">— Seçilmedi</option>
        {r.options.map((p: ReasonPreset) => (
          <option key={p.code} value={p.code}>{p.label}</option>
        ))}
      </select>
      {r.needsText && (
        <input
          autoFocus
          className="h-8 rounded-md border bg-background px-2 text-sm"
          placeholder="Sebebi yazın"
          value={r.text}
          onChange={(e) => r.setText(e.target.value)}
        />
      )}
    </div>
  );
}

/**
 * TOPLU SİPARİŞ İPTALİ: iptal edilecek ve edilemeyecek HER sipariş listelenir, kayıt başına
 * seçim kutusu; bağlı iş emirleri önizlemenin varsayılan işlemiyle uygulanır (listede yazar).
 */
export function OrderBulkCancelDialog({ open, onOpenChange, orders, onDone }: Props) {
  const qc = useQueryClient();
  const r = useOrderCancelReason(open);
  return (
    <BulkCancelDialog<Order, OrderPlanned, OrderBlocked>
      open={open}
      onOpenChange={onOpenChange}
      targets={orders}
      view={VIEW}
      description={`Bu işlem geri alınamaz. İptal edilecek ve edilemeyecek siparişler tek tek listelendi; istemediğiniz satırın işaretini kaldırın. Bağlı ${TERIM.terbiyeIsEmri.cogulKucuk} yazan işlemle uygulanır; farklı işlem için siparişi tek başına iptal edin.`}
      previewKey="order-bulk-cancel-preview"
      loadPlan={loadOrderCancelPlan}
      reasonSlot={<ReasonField r={r} />}
      reasonReady={!(r.needsText && r.text.trim().length === 0)}
      runOne={(p) =>
        orderService.cancelWithActions(
          p.order.id,
          // Kullanıcının listede gördüğü işlem gönderilir (önizlemenin varsayılanı).
          p.workOrders.map((wo) => ({ workOrderId: wo.id, action: wo.defaultAction })),
          buildOrderCancelReason(r.chosen, r.text),
          { quiet: true },
        )
      }
      onDone={() => {
        void qc.invalidateQueries({ queryKey: ["orders"] });
        void qc.invalidateQueries({ queryKey: ["work-orders"] });
        onDone?.();
      }}
    />
  );
}

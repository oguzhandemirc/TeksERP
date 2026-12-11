// Detay panelinin bağlı belge grupları (saf): her belge kendi ekranına gider. Yanıtta anahtarı olmayan grup
// (izin/modül) hiç çizilmez; boş grup da düşer. Adresler mevcut ekranların yollarıdır (yeni rota yok).
import { anaIsEmriPath, rowTarget } from "@/pages/IsEmirleri/paths";
import { orderRecordPath } from "@/pages/Operations/Orders/record/order-record";
import { fmtFactoryDate } from "@/lib/factory-time";
import { formatQty } from "@/lib/format";
import { IS_EMRI_UST } from "@/lib/terim";
import { statusLabel } from "./labels";
import type { OpsDetail, OpsShipment } from "./types";

export interface OpsDetailLink {
  key: string;
  label: string;
  sub: string;
  /** Yoksa satır bağlantısız çizilir (kimliksiz eski kayıt). */
  to?: string;
}

export interface OpsDetailGroup {
  key: string;
  title: string;
  items: OpsDetailLink[];
}

export function opsShipmentPath(s: Pick<OpsShipment, "id" | "kind">): string {
  return s.kind === "DIRECT" ? `/operations/shipments/direct/${s.id}` : `/operations/shipments/${s.id}`;
}

export function opsDetailGroups(d: OpsDetail): OpsDetailGroup[] {
  const b = d.belgeler;
  const docs = (key: string, title: string, list: { id: string; no: string; status: string }[] | undefined, to: (x: { id: string; no: string }) => string): OpsDetailGroup | null =>
    list === undefined ? null : { key, title, items: list.map((x) => ({ key: `${key}-${x.id}`, label: x.no, sub: statusLabel(x.status), to: to(x) })) };
  const groups: (OpsDetailGroup | null)[] = [
    {
      key: "siparis",
      title: "Sipariş",
      items: [{ key: `order-${d.line.order.id}`, label: d.line.order.no, sub: d.line.customer.name, to: orderRecordPath(d.line.order.id) }],
    },
    docs("ana", IS_EMRI_UST.ana.tekil, b.anaIsEmirleri, (x) => anaIsEmriPath(x.id)),
    docs("levent", "Leventler", b.leventler, (x) => rowTarget({ kind: "WARP_BEAM", id: x.id, number: x.no })),
    docs("dokuma", "Dokuma", b.dokuma, (x) => rowTarget({ kind: "WEAVING_ORDER", id: x.id, number: x.no })),
    docs("terbiye", "Terbiye", b.terbiye, (x) => rowTarget({ kind: "WORK_ORDER", id: x.id, number: x.no })),
    {
      key: "sevk",
      title: "Sevkiyatlar (brüt)",
      // Eski toplu DIRECT satırında `id` boş: kayda gidilemez, satır yine görünür (bağlantısız).
      items: d.sevkiyatlar.map((s, i) => ({
        key: `sevk-${s.id || `${s.no}-${i}`}`,
        label: s.no,
        sub: [s.date ? fmtFactoryDate(s.date) : null, `${formatQty(s.metre, 1)} m`].filter(Boolean).join(" · "),
        to: s.id ? opsShipmentPath(s) : undefined,
      })),
    },
  ];
  return groups.filter((g): g is OpsDetailGroup => g !== null && g.items.length > 0);
}

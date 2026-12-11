// Detay panelinin bağlı belgeleri kendi ekranlarına gider; anahtarı olmayan (izin/modül) ya da boş grup çizilmez.
import { describe, expect, it } from "vitest";
import { opsDetailGroups } from "../detail-links";
import type { OpsDetail } from "../types";
import { opsRow } from "./fixtures";

const detail = (over: Partial<OpsDetail> = {}): OpsDetail => ({
  line: opsRow(),
  belgeler: {
    anaIsEmirleri: [{ id: "ae1", no: "AE-0001", status: "IN_PROGRESS" }],
    leventler: [{ id: "b1", no: "LV-0009", status: "PLANNED" }],
    dokuma: [{ id: "w1", no: "DK-0007", status: "IN_PROGRESS" }],
    terbiye: [{ id: "t1", no: "TE-0003", status: "PLANNED" }],
  },
  sevkiyatlar: [
    { id: "sh1", no: "SV-0001", kind: "SHIPMENT", status: "SHIPPED", date: "2026-12-05T10:00:00Z", metre: 400 },
    { id: "sh2", no: "FS-0002", kind: "DIRECT", status: "SHIPPED", date: null, metre: 120 },
  ],
  ...over,
});

describe("opsDetailGroups", () => {
  it("⭐ her belge kendi ekranının adresine gider", () => {
    const to = Object.fromEntries(opsDetailGroups(detail()).flatMap((g) => g.items.map((i) => [i.label, i.to])));
    expect(to).toEqual({
      "SP-0001": "/operations/orders/o1",
      "AE-0001": "/is-emirleri/ae1",
      "LV-0009": "/operations/warp-beams?search=LV-0009",
      "DK-0007": "/operations/weaving-orders?search=DK-0007",
      "TE-0003": "/operations/work-orders/t1",
      "SV-0001": "/operations/shipments/sh1",
      "FS-0002": "/operations/shipments/direct/sh2",
    });
  });

  it("⭐ anahtarı olmayan ya da boş grup çizilmez; durum kod değil ad", () => {
    const g = opsDetailGroups(detail({ belgeler: { dokuma: [], terbiye: [{ id: "t1", no: "TE-0003", status: "PLANNED" }] }, sevkiyatlar: [] }));
    expect(g.map((x) => x.key)).toEqual(["siparis", "terbiye"]);
    expect(g[1]!.items[0]!.sub).toBe("Planlandı");
  });

  it("sevkiyat satırı tarih ve brüt metre taşır", () => {
    const sevk = opsDetailGroups(detail()).find((x) => x.key === "sevk")!;
    expect(sevk.items[0]!.sub).toMatch(/400 m$/);
    expect(sevk.items[1]!.sub).toBe("120 m");
  });

  it("kimliksiz eski toplu DIRECT satırı görünür ama bağlantısızdır", () => {
    const d = detail({ sevkiyatlar: [{ id: "", no: "FS-ESKI", kind: "DIRECT", status: "SHIPPED", date: null, metre: 50 }] });
    const sevk = opsDetailGroups(d).find((x) => x.key === "sevk")!;
    expect(sevk.items[0]!.label).toBe("FS-ESKI");
    expect(sevk.items[0]!.to).toBeUndefined();
  });
});

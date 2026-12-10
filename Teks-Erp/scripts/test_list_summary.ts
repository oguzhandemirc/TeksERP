// =============================================================================
// Bekçi: LİSTE ALTI ÖZETİ = FİLTRELİ LİSTENİN TAMAMI (2026-12-07, Adnan Aralık F2 taşıması)
// Çalıştır: npx tsx scripts/run-all-tests.ts test_list_summary
// =============================================================================
// Liste ilk sayfada (`withTotal=true`; sevkiyatta `withSummary=true`) `summary` döndürür;
// özet listeyle AYNI where'den sunucuda kurulur. Sözleşme:
//   özet = listenin BÜTÜN sayfaları boşaltılınca satırlardan toplanan değer
// (sayfa boyu 1: her sayfa tek satır → sayfa kapsamlı hesap satırın kendi değeridir).
// `withTotal` yokken ve sonraki sayfalarda `summary` YOK (eski istemci yanıtı değişmeden alır).
//
//   §1 İş emirleri — sayı · Σ hedef · hedefsiz · çıkan metre/top (fire hariç; aynı İE içi
//      re-cut torunu düşer, BAŞKA İE'nin deposundan kesilen çocuk sayılır)
//   §2 Çuvallar — çuval · top · metre (hayalet hariç) · kg · tartılmamış · eşleşen
//   §3 Sevk Kapısı — sevkiyat · çuval · top · metre · kg (yön süzgeci)
//   §4 Depo hareketleri — giren/çıkan (from=NULL giriş SAYILIR)
//   §5 Sevkiyat listesi — brüt top · yük birimi · metre = Σ satır
//   §6 Siparişler — `hideCompleted` (varsayılan kapalı = bugünkü davranış; durum seçiliyse uygulanmaz)
//
// ⭐ NEGATİF SONDA (bir kezlik, 2026-12-07, commit mesajında): (a) re-cut iş emri
// karşılaştırması kapatıldı → §1 kırmızı; (b) depo yönünde `OR null` yerine düz `not` → §4
// kırmızı; (c) sipariş `completed` dalı çıkarıldı → §6 kırmızı; geri alınınca yeşil.
// Temizlik: finally bloğunda, yalnız kendi ürettiklerini siler.
// =============================================================================
import type { Request } from "express";
import { WarehouseEventType } from "@prisma/client";
import prisma from "../src/lib/prisma";
import { WorkOrderService } from "../src/services/workorder.service";
import { SackSearchService } from "../src/services/sack-search.service";
import { ShippingService } from "../src/services/shipping.service";
import { orderService as orderSvc } from "../src/routes/order.routes";
import { warehouseService } from "../src/services/warehouse.service";
import { writeWarehouseMovements } from "../src/services/helpers/warehouse-ledger.helper";
import { loadProducedBuckets } from "../src/services/helpers/roll-finalize.helper";

let pass = 0;
let fail = 0;
function check(label: string, ok: boolean, detail = ""): void {
  if (ok) {
    pass++;
    console.log(`✅ ${label}${detail ? ` — ${detail}` : ""}`);
  } else {
    fail++;
    console.error(`❌ ${label}${detail ? ` — ${detail}` : ""}`);
  }
}
const near = (a: number | null | undefined, b: number): boolean => a != null && Math.abs(a - b) < 0.001;
const asReq = (query: Record<string, string>): Request => ({ query }) as unknown as Request;

interface Page<R, S> {
  data: R[];
  pagination: { nextCursor: string | null; hasMore: boolean; totalEstimate?: number };
  summary?: S;
}

/** Bütün sayfaları boşalt; ilk sayfanın özetini ve sonraki sayfalarda özet olup olmadığını döndür. */
async function drain<R, S>(fetch: (cursor: string | null) => Promise<Page<R, S>>): Promise<{ rows: R[]; summary?: S; laterHasSummary: boolean }> {
  const rows: R[] = [];
  let cursor: string | null = null;
  let summary: S | undefined;
  let laterHasSummary = false;
  for (let i = 0; i < 500; i++) {
    const p: Page<R, S> = await fetch(cursor);
    if (i === 0) summary = p.summary;
    else if (p.summary !== undefined) laterHasSummary = true;
    rows.push(...p.data);
    if (!p.pagination.hasMore || !p.pagination.nextCursor) break;
    cursor = p.pagination.nextCursor;
  }
  return { rows, summary, laterHasSummary };
}

async function main(): Promise<void> {
  const ts = Date.now();
  const P = `TEST-LOZ-${ts}`;
  const ids = {
    items: [] as string[], stations: [] as string[], wos: [] as string[], batches: [] as string[],
    rolls: [] as string[], sacks: [] as string[], shipments: [] as string[], customers: [] as string[],
    warehouses: [] as string[], orders: [] as string[],
  };

  try {
    const item = await prisma.item.create({ data: { code: `${P}-IT`, name: `${P} KUMAS`, itemType: "FABRIC", unit: "MT" }, select: { id: true } });
    const item2 = await prisma.item.create({ data: { code: `${P}-IT2`, name: `${P} KUMAS2`, itemType: "FABRIC", unit: "MT" }, select: { id: true } });
    ids.items.push(item.id, item2.id);
    const { fireCodes } = await loadProducedBuckets(prisma);
    const fireCode = fireCodes[0] ?? null;

    // ── §1 İŞ EMİRLERİ ───────────────────────────────────────────────────────
    const st = await prisma.station.create({ data: { code: `${P}-ST`, name: `${P} ST`, type: "INTERNAL", kind: "OTHER" }, select: { id: true } });
    ids.stations.push(st.id);
    const mkWo = async (sfx: string, status: "PLANNED" | "IN_PROGRESS" | "CANCELLED", target: number | null) => {
      const wo = await prisma.workOrder.create({
        data: {
          workOrderNumber: `${P}-IE-${sfx}`, status, type: "STOCK_PRODUCTION", targetItemId: item.id, width: 300,
          targetQuantity: target, steps: { create: [{ stationId: st.id, stepSequence: 1 }] },
        },
        select: { id: true, steps: { select: { id: true } } },
      });
      ids.wos.push(wo.id);
      const b = await prisma.batch.create({ data: { batchNumber: `${P}-B-${sfx}`.slice(0, 60), workOrderId: wo.id }, select: { id: true } });
      ids.batches.push(b.id);
      return { id: wo.id, step: wo.steps[0]!.id };
    };
    type RollIn = { qty: number; status: string; step?: string; entrySource?: string; parent?: string; grade?: string | null };
    const mkRoll = async (r: RollIn): Promise<string> => {
      const x = await prisma.roll.create({
        data: {
          itemId: item.id, initialQty: r.qty, currentQty: r.qty, width: 300,
          status: r.status as never, entrySource: (r.entrySource ?? "SUPPLIER_RECEIPT") as never,
          producedInStepId: r.step ?? null, parentRollId: r.parent ?? null, qualityGrade: r.grade ?? null,
        },
        select: { id: true },
      });
      ids.rolls.push(x.id);
      return x.id;
    };
    const w1 = await mkWo("1", "IN_PROGRESS", 1000);
    const w2 = await mkWo("2", "PLANNED", null);
    const w3 = await mkWo("3", "CANCELLED", 500);
    const raw = await mkRoll({ qty: 200, status: "TAMBUR_CONSUMED" });
    await mkRoll({ qty: 100, status: "WAREHOUSE", step: w1.step }); // W1 finalize çıktısı
    const r2 = await mkRoll({ qty: 50, status: "TAMBUR_CONSUMED", step: w1.step, entrySource: "TAMBUR_SPLIT", parent: raw }); // W1 kesim
    await mkRoll({ qty: 30, status: "WAREHOUSE", step: w1.step, entrySource: "TAMBUR_SPLIT", parent: r2 }); // W1 içi re-cut → DÜŞER
    if (fireCode) await mkRoll({ qty: 20, status: "WAREHOUSE", step: w1.step, grade: fireCode }); // fire → DÜŞER
    await mkRoll({ qty: 40, status: "WAREHOUSE", step: w2.step, entrySource: "TAMBUR_SPLIT", parent: r2 }); // W2, W1'in deposundan → SAYILIR
    await mkRoll({ qty: 15, status: "IN_PRODUCTION", step: w2.step }); // nihai değil → DÜŞER
    await mkRoll({ qty: 70, status: "WAREHOUSE", step: w3.step });

    type WoRow = { id: string; producedMeters: number; targetQuantity: string | number | null };
    type WoSum = { count: number; targetMeters: number; withoutTarget: number; producedMeters: number; producedRolls: number };
    const woSvc = new WorkOrderService();
    const woPage = (q: Record<string, string>, total: boolean) => async (cursor: string | null) =>
      (await woSvc.findAll(asReq({ search: `${P}-IE`, limit: "1", cursor: cursor ?? "", ...(total && !cursor ? { withTotal: "true" } : {}), ...q }))) as unknown as Page<WoRow, WoSum>;
    // Çıkan top adedi listede sütun değil → beklenen değer fikstürden (İE başına).
    const rollsByWo: Record<string, number> = { [w1.id]: 2, [w2.id]: 1, [w3.id]: 1 };
    const woCombos: Array<[string, Record<string, string>, number, number]> = [
      ["süzgeçsiz", {}, 3, 260],
      ["durum PLANNED+IN_PROGRESS (ebeveyn ve çocuk İE aynı kümede)", { "filter[status]": "PLANNED,IN_PROGRESS" }, 2, 190],
      ["durum PLANNED (ebeveyn İE kümede değil)", { "filter[status]": "PLANNED" }, 1, 40],
      ["durum CANCELLED", { "filter[status]": "CANCELLED" }, 1, 70],
    ];
    for (const [label, q, expCount, expMeters] of woCombos) {
      const d = await drain(woPage(q, true));
      const s = d.summary;
      const sumProduced = d.rows.reduce((a, r) => a + Number(r.producedMeters ?? 0), 0);
      const sumTarget = d.rows.reduce((a, r) => a + Number(r.targetQuantity ?? 0), 0);
      const noTarget = d.rows.filter((r) => r.targetQuantity == null).length;
      const expRolls = d.rows.reduce((a, r) => a + (rollsByWo[r.id] ?? 0), 0);
      check(`§1 İE [${label}]: özet var ve sayı = liste satırı`, s?.count === d.rows.length && d.rows.length === expCount, `${s?.count}/${d.rows.length}/${expCount}`);
      check(`§1 İE [${label}]: Σ hedef = liste, hedefsiz = liste`, near(s?.targetMeters, sumTarget) && s?.withoutTarget === noTarget, `${s?.targetMeters}/${sumTarget} · ${s?.withoutTarget}/${noTarget}`);
      check(`§1 İE [${label}]: çıkan metre = Σ satır çıkanı = ${expMeters}`, near(s?.producedMeters, sumProduced) && near(sumProduced, expMeters), `${s?.producedMeters}/${sumProduced}`);
      check(`§1 İE [${label}]: çıkan top = ${expRolls}`, s?.producedRolls === expRolls, `${s?.producedRolls}`);
      check(`§1 İE [${label}]: sonraki sayfada özet yok`, !d.laterHasSummary);
    }
    const noTotal = await woPage({}, false)(null);
    check("§1 İE: withTotal yokken summary YOK (eski istemci)", noTotal.summary === undefined && noTotal.pagination.totalEstimate === undefined);

    // ── §2 ÇUVALLAR ──────────────────────────────────────────────────────────
    const cust = await prisma.customer.create({ data: { code: `${P}-C`, name: `${P} MUSTERI` }, select: { id: true } });
    ids.customers.push(cust.id);
    const mkSack = async (n: number, data: Record<string, unknown>) => {
      const s = await prisma.sack.create({ data: { sackNo: `${P}-SK${n}`, customerId: cust.id, ...data }, select: { id: true } });
      ids.sacks.push(s.id);
      return s.id;
    };
    const sk1 = await mkSack(1, { weightKg: 25.5, weighedAt: new Date() });
    const sk2 = await mkSack(2, {});
    await mkSack(3, { weightKg: 4 }); // boş ama tartılı
    const sackRoll = async (sackId: string, qty: number, status: string, itemId = item.id) => {
      const r = await prisma.roll.create({ data: { itemId, initialQty: qty, currentQty: qty, width: 150, status: status as never, entrySource: "SUPPLIER_RECEIPT", sackId }, select: { id: true } });
      ids.rolls.push(r.id);
    };
    await sackRoll(sk1, 10, "WAREHOUSE");
    await sackRoll(sk1, 12.5, "WAREHOUSE", item2.id);
    await sackRoll(sk2, 7, "WAREHOUSE");
    await sackRoll(sk2, 99, "TAMBUR_CONSUMED"); // hayalet — sayılmaz
    type SackRow = { rollCount: number; totalQty: number; weightKg: number | null; matchRollCount: number | null; matchQty: number | null };
    type SackSum = { sackCount: number; rollCount: number; totalQty: number; totalKg: number; unweighedCount: number; matchRollCount: number | null; matchQty: number | null };
    const sackSvc = new SackSearchService();
    const sackCombos: Array<[string, Parameters<SackSearchService["searchSacks"]>[0], number]> = [
      ["süzgeçsiz", {}, 3],
      ["tartılmamış", { weighed: false }, 1],
      ["içerik: kumaş 2", { itemId: item2.id }, 1],
    ];
    for (const [label, q, expCount] of sackCombos) {
      const d = await drain<SackRow, SackSum>(async (cursor) =>
        (await sackSvc.searchSacks({ customerId: cust.id, search: P, limit: 1, cursor: cursor ?? undefined, withTotal: !cursor, ...q })) as unknown as Page<SackRow, SackSum>);
      const s = d.summary;
      const sum = (f: (r: SackRow) => number) => d.rows.reduce((a, r) => a + f(r), 0);
      check(`§2 Çuval [${label}]: çuval sayısı = liste`, s?.sackCount === d.rows.length && d.rows.length === expCount, `${s?.sackCount}/${d.rows.length}/${expCount}`);
      check(`§2 Çuval [${label}]: top + metre = Σ satır (hayalet hariç)`, s?.rollCount === sum((r) => r.rollCount) && near(s?.totalQty, sum((r) => r.totalQty)), `${s?.rollCount}/${s?.totalQty}`);
      check(`§2 Çuval [${label}]: kg + tartılmamış = Σ satır`, near(s?.totalKg, sum((r) => r.weightKg ?? 0)) && s?.unweighedCount === d.rows.filter((r) => r.weightKg == null).length, `${s?.totalKg}/${s?.unweighedCount}`);
      const hasContent = Boolean(q.itemId);
      check(
        `§2 Çuval [${label}]: eşleşen kısım ${hasContent ? "= Σ satır" : "yok (null)"}`,
        hasContent
          ? s?.matchRollCount === sum((r) => r.matchRollCount ?? 0) && near(s?.matchQty, sum((r) => r.matchQty ?? 0)) && s?.matchRollCount === 1
          : s?.matchRollCount === null && s?.matchQty === null,
        `${s?.matchRollCount}/${s?.matchQty}`,
      );
    }
    const all = await drain<SackRow, SackSum>(async (c) => (await sackSvc.searchSacks({ customerId: cust.id, search: P, limit: 1, cursor: c ?? undefined, withTotal: !c })) as unknown as Page<SackRow, SackSum>);
    check("§2 Çuval: somut değerler (3 top · 29,5 m · 29,5 kg · 1 tartısız)", all.summary?.rollCount === 3 && near(all.summary?.totalQty, 29.5) && near(all.summary?.totalKg, 29.5) && all.summary?.unweighedCount === 1, JSON.stringify(all.summary));
    const sNo = await sackSvc.searchSacks({ customerId: cust.id, search: P, limit: 5 });
    check("§2 Çuval: withTotal yokken summary YOK", sNo.summary === undefined);

    // ── §3 SEVK KAPISI ───────────────────────────────────────────────────────
    const mkShip = async (n: number, destination: "DOMESTIC" | "EXPORT") => {
      const s = await prisma.shipment.create({ data: { shipmentNo: `${P}-SV${n}`, customerId: cust.id, status: "PLANNED", destination }, select: { id: true } });
      ids.shipments.push(s.id);
      return s.id;
    };
    const sh1 = await mkShip(1, "DOMESTIC");
    const sh2 = await mkShip(2, "EXPORT");
    const shSack = async (n: number, shipmentId: string, kg: number | null, qtys: number[]) => {
      const sid = await mkSack(10 + n, { shipmentId, weightKg: kg });
      for (const q of qtys) {
        const r = await prisma.roll.create({ data: { itemId: item.id, initialQty: q, currentQty: q, width: 150, status: "WAREHOUSE", entrySource: "SUPPLIER_RECEIPT", sackId: sid, shipmentId }, select: { id: true } });
        ids.rolls.push(r.id);
      }
    };
    await shSack(1, sh1, 30, [10, 20]);
    await shSack(2, sh1, null, [5]);
    await shSack(3, sh2, 12, [8, 8, 8]);
    type BoardRow = { sackCount: number; rollCount: number; totalQty: number; totalKg: number };
    type BoardSum = { shipmentCount: number; sackCount: number; rollCount: number; totalQty: number; totalKg: number };
    const shipSvc = new ShippingService();
    for (const [label, dest, expShip, expQty] of [["Tümü", undefined, 2, 59], ["Yurtdışı", "EXPORT", 1, 24]] as const) {
      const d = await drain<BoardRow, BoardSum>(async (c) =>
        (await shipSvc.listSackStoreBoard({ search: `${P}-SV`, destination: dest, limit: 1, cursor: c ?? undefined, withTotal: true })) as unknown as Page<BoardRow, BoardSum>);
      const s = d.summary;
      const sum = (f: (r: BoardRow) => number) => d.rows.reduce((a, r) => a + f(r), 0);
      check(`§3 Sevk Kapısı [${label}]: sevkiyat sayısı = liste = ${expShip}`, s?.shipmentCount === d.rows.length && d.rows.length === expShip, `${s?.shipmentCount}/${d.rows.length}`);
      check(
        `§3 Sevk Kapısı [${label}]: çuval · top · metre · kg = Σ kart`,
        s?.sackCount === sum((r) => r.sackCount) && s?.rollCount === sum((r) => r.rollCount) && near(s?.totalQty, sum((r) => r.totalQty)) && near(s?.totalKg, sum((r) => r.totalKg)) && near(s?.totalQty, expQty),
        JSON.stringify(s),
      );
      check(`§3 Sevk Kapısı [${label}]: sonraki sayfada özet yok`, !d.laterHasSummary);
    }
    const bNo = await shipSvc.listSackStoreBoard({ search: `${P}-SV`, limit: 5 });
    check("§3 Sevk Kapısı: withTotal yokken summary YOK", bNo.summary === undefined);

    // ── §5 SEVKİYAT LİSTESİ (aynı sevkiyatlar; BRÜT sözleşme satır `_count`uyla) ──
    type ShipRow = { totalMeters?: number; totalKg?: number; _count: { rolls: number; sacks: number } };
    type ShipSum = { shipmentCount: number; totalMeters: number; totalKg: number; rollCount: number; sackCount: number };
    for (const [label, q] of [["süzgeçsiz", {}], ["yurtdışı", { "filter[destination]": "EXPORT" }]] as const) {
      const d = await drain<ShipRow, ShipSum>(async (c) =>
        (await shipSvc.listShipments(asReq({ search: `${P}-SV`, limit: "1", cursor: c ?? "", ...(c ? {} : { withSummary: "true" }), ...q }))) as unknown as Page<ShipRow, ShipSum>);
      const s = d.summary;
      const sum = (f: (r: ShipRow) => number) => d.rows.reduce((a, r) => a + f(r), 0);
      check(`§5 Sevkiyat [${label}]: sevkiyat sayısı = liste`, s?.shipmentCount === d.rows.length && d.rows.length > 0, `${s?.shipmentCount}/${d.rows.length}`);
      check(
        `§5 Sevkiyat [${label}]: brüt top · yük birimi · metre = Σ satır`,
        s?.rollCount === sum((r) => r._count.rolls) && s?.sackCount === sum((r) => r._count.sacks) && near(s?.totalMeters, sum((r) => r.totalMeters ?? 0)),
        JSON.stringify(s),
      );
    }

    // ── §4 DEPO HAREKETLERİ ──────────────────────────────────────────────────
    const whA = await prisma.warehouse.create({ data: { code: `${P}-WA`, name: `${P} Depo A` }, select: { id: true } });
    const whB = await prisma.warehouse.create({ data: { code: `${P}-WB`, name: `${P} Depo B` }, select: { id: true } });
    ids.warehouses.push(whA.id, whB.id);
    const mr = await prisma.roll.create({ data: { itemId: item.id, initialQty: 100, currentQty: 100 }, select: { id: true } });
    ids.rolls.push(mr.id);
    await prisma.$transaction(async (tx) => {
      await writeWarehouseMovements(tx, [
        { rollId: mr.id, eventType: WarehouseEventType.ENTRY, qty: 100, toWarehouseId: whA.id }, // A giren (from=NULL)
        { rollId: mr.id, eventType: WarehouseEventType.TRANSFER, qty: 30, fromWarehouseId: whA.id, toWarehouseId: whB.id }, // A çıkan
        { rollId: mr.id, eventType: WarehouseEventType.TRANSFER, qty: 20, fromWarehouseId: whB.id, toWarehouseId: whA.id }, // A giren
        { rollId: mr.id, eventType: WarehouseEventType.SHIPMENT, qty: 10, fromWarehouseId: whA.id }, // A çıkan
        { rollId: mr.id, eventType: WarehouseEventType.ENTRY, qty: 7, toWarehouseId: whB.id }, // A'ya dokunmaz
      ], { onUnwritable: "throw" });
    });
    type MvRow = { qty: string | number; direction: "IN" | "OUT" | null };
    type MvSum = { count: number; totalQty: number; in: { count: number; qty: number } | null; out: { count: number; qty: number } | null };
    const mvPage = (q: { eventType?: WarehouseEventType; warehouseId?: string }) => async (cursor: string | null) => {
      const r = await warehouseService.listMovements({ rollId: mr.id, limit: 1, cursor: cursor ?? undefined, withTotal: true, ...q });
      return { data: r.data as MvRow[], pagination: { nextCursor: r.nextCursor, hasMore: Boolean(r.nextCursor) }, summary: r.summary } as Page<MvRow, MvSum>;
    };
    for (const [label, q, expIn, expOut] of [
      ["depo A, tüm olaylar", { warehouseId: whA.id }, 120, 40],
      ["depo A, yalnız transfer", { warehouseId: whA.id, eventType: WarehouseEventType.TRANSFER }, 20, 30],
      ["depo B", { warehouseId: whB.id }, 37, 20],
    ] as const) {
      const d = await drain(mvPage(q));
      const s = d.summary;
      const by = (dir: "IN" | "OUT") => d.rows.filter((r) => r.direction === dir);
      const qty = (rs: MvRow[]) => rs.reduce((a, r) => a + Number(r.qty), 0);
      check(`§4 Depo [${label}]: hareket sayısı + metre = liste`, s?.count === d.rows.length && near(s?.totalQty, qty(d.rows)), `${s?.count}/${d.rows.length}`);
      check(`§4 Depo [${label}]: giren = satır direction=IN = ${expIn} m`, s?.in?.count === by("IN").length && near(s?.in?.qty, qty(by("IN"))) && near(s?.in?.qty, expIn), JSON.stringify(s?.in));
      check(`§4 Depo [${label}]: çıkan = satır direction=OUT = ${expOut} m`, s?.out?.count === by("OUT").length && near(s?.out?.qty, qty(by("OUT"))) && near(s?.out?.qty, expOut), JSON.stringify(s?.out));
      check(`§4 Depo [${label}]: sonraki sayfada özet yok`, !d.laterHasSummary);
    }
    const mAll = await drain(mvPage({}));
    check("§4 Depo: depo verilmezse yön kovası yok (null), toplam = liste", mAll.summary?.in === null && mAll.summary?.out === null && mAll.summary?.count === mAll.rows.length && mAll.rows.length === 5);
    const mNo = await warehouseService.listMovements({ rollId: mr.id, limit: 5, warehouseId: whA.id });
    check("§4 Depo: withTotal yokken summary YOK", mNo.summary === undefined);

    // ── §6 SİPARİŞLER — tamamlananları gizle ─────────────────────────────────
    for (const [n, status] of [[1, "PENDING"], [2, "COMPLETED"], [3, "CANCELLED"]] as const) {
      const o = await prisma.order.create({ data: { orderNumber: `${P}-SP${n}`, customerId: cust.id, status }, select: { id: true } });
      ids.orders.push(o.id);
    }
    type OrderRow = { status: string };
    const orderCombos: Array<[string, Record<string, string>, string[]]> = [
      ["varsayılan (bayrak yok = bugünkü davranış)", {}, ["CANCELLED", "COMPLETED", "PENDING"]],
      ["iptaller gizli", { "filter[hideCancelled]": "true" }, ["COMPLETED", "PENDING"]],
      ["iptaller + tamamlananlar gizli", { "filter[hideCancelled]": "true", "filter[hideCompleted]": "true" }, ["PENDING"]],
      ["durum COMPLETED seçili + hideCompleted (durum kazanır)", { "filter[hideCompleted]": "true", "filter[status]": "COMPLETED" }, ["COMPLETED"]],
    ];
    for (const [label, q, exp] of orderCombos) {
      const base = { "filter[customerId]": cust.id, ...q };
      const d = await drain<OrderRow, unknown>(async (c) =>
        (await orderSvc.findAll(asReq({ ...base, limit: "1", cursor: c ?? "" }))) as unknown as Page<OrderRow, unknown>);
      const got = d.rows.map((r) => r.status).sort();
      check(`§6 Sipariş [${label}]: liste = ${exp.join(",")}`, JSON.stringify(got) === JSON.stringify(exp), got.join(","));
      const stats = await orderSvc.getOrderStats(asReq(base));
      check(`§6 Sipariş [${label}]: istatistik şeridi sayısı = liste`, stats.data?.totalCount === d.rows.length, `${stats.data?.totalCount}/${d.rows.length}`);
    }
  } finally {
    await prisma.order.deleteMany({ where: { id: { in: ids.orders } } }).catch(() => {});
    await prisma.warehouseMovement.deleteMany({ where: { rollId: { in: ids.rolls } } }).catch(() => {});
    await prisma.systemLog.deleteMany({ where: { recordId: { in: [...ids.wos, ...ids.rolls] } } }).catch(() => {});
    await prisma.roll.updateMany({ where: { id: { in: ids.rolls } }, data: { parentRollId: null } });
    await prisma.roll.deleteMany({ where: { id: { in: ids.rolls } } });
    await prisma.sack.deleteMany({ where: { id: { in: ids.sacks } } });
    await prisma.shipment.deleteMany({ where: { id: { in: ids.shipments } } });
    await prisma.batch.deleteMany({ where: { id: { in: ids.batches } } });
    await prisma.travelerCard.deleteMany({ where: { workOrderId: { in: ids.wos } } });
    await prisma.workOrderStep.deleteMany({ where: { workOrderId: { in: ids.wos } } });
    await prisma.workOrder.deleteMany({ where: { id: { in: ids.wos } } });
    await prisma.station.deleteMany({ where: { id: { in: ids.stations } } });
    await prisma.warehouse.deleteMany({ where: { id: { in: ids.warehouses } } });
    await prisma.customer.deleteMany({ where: { id: { in: ids.customers } } });
    await prisma.item.deleteMany({ where: { id: { in: ids.items } } });
  }

  console.log(`\n=== Sonuç: ${pass} geçti, ${fail} başarısız ===`);
  await prisma.$disconnect();
  process.exitCode = fail > 0 ? 1 : 0;
}

main().catch(async (err) => {
  console.error("Beklenmeyen hata:", err);
  await prisma.$disconnect();
  process.exitCode = 1;
});

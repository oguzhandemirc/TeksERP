// =============================================================================
// OPERASYON MERKEZİ — KALEM DETAYI (2026-12-11)
// =============================================================================
// Liste satırının AYNISI (`toRow`) + bağlı belgelerin TAM listesi (ana iş emri, levent, dokuma, terbiye) +
// kalemin sevkiyatları (`getOrderShipments` kalem kapsamı: etkin SackAllocation → çuval → sevkiyat, BRÜT) +
// serbest depo havuzu (`getSpecAvailability`, sipariş formuyla aynı motor; kalemler arasında PAYLAŞILIR).
// İzinsiz / modülü kapalı bölüm anahtar olarak YOK (liste ile aynı `opsVisibility`).
// =============================================================================
import { OrderStatus, WarpBeamStatus } from "@prisma/client";
import prisma from "../lib/prisma";
import { AppError } from "../utils/app-error";
import { ACTIVE_LINE, isMeasuredLine } from "./helpers/order-line-scope.helper";
import { readDeadlineApproachDays } from "./helpers/order-line-risk.helper";
import { derivePlanStatus } from "./helpers/production-plan.helper";
import { PLAN_ROW_SELECT, planChildren } from "./helpers/unified-work-order-rows.helper";
import { getOrderShipments } from "./order/detail";
import { getSpecAvailability } from "./order/coverage";
import { computeInProdBySpec } from "./order/available";
import type { OrderServiceThis } from "./order/shared";
import { loadSections, OPS_LINE_SELECT, opsVisibility, primaryDocsOf, toRow, type OpsPermissions, type OpsRow } from "./operations-center.service";

export interface OpsDocRef { id: string; no: string; status: string }
export interface OpsShipmentRef { id: string; no: string; kind: "SHIPMENT" | "DIRECT"; status: string; date: string | null; metre: number }
export interface OpsDetail {
  line: OpsRow;
  belgeler: { anaIsEmirleri?: OpsDocRef[]; leventler?: OpsDocRef[]; dokuma?: OpsDocRef[]; terbiye?: OpsDocRef[] };
  sevkiyatlar?: OpsShipmentRef[];
  serbestDepo?: { metre: number; not: string };
}

const POOL_NOTE = "Serbest depo malı bu kaleme ayrılmış değildir; aynı kumaş/renk/eni isteyen kalemler arasında paylaşılır.";

/** Ana iş emirleri — durum SAKLANMAZ, alt belgelerden türetilir (`derivePlanStatus`, tek sorgu). */
async function plansOf(planIds: string[]): Promise<OpsDocRef[]> {
  if (planIds.length === 0) return [];
  const plans = await prisma.productionPlan.findMany({ where: { id: { in: planIds } }, select: PLAN_ROW_SELECT, orderBy: [{ createdAt: "asc" }, { id: "asc" }] });
  return plans.map((p) => ({ id: p.id, no: p.planNumber, status: derivePlanStatus(p.cancelledAt, planChildren(p).map((c) => c.statusGroup)) }));
}

/** Serbest depo metresi — sipariş formunun "Depoda" ipucuyla aynı motor (yalnız `computeInProdBySpec` bağımlılığı). */
async function freeWarehouseOf(itemId: string, colorId: string | null, width: number | null): Promise<number> {
  const self = { computeInProdBySpec } as unknown as OrderServiceThis;
  return (await getSpecAvailability.call(self, { itemId, colorId, width })).data.freeWarehouse;
}

export async function getOperationsCenterLine(lineId: string, perms: OpsPermissions, now: Date = new Date()): Promise<{ success: true; data: OpsDetail }> {
  const line = await prisma.orderLine.findFirst({
    where: { id: lineId, ...ACTIVE_LINE, order: { status: { not: OrderStatus.CANCELLED } } },
    select: OPS_LINE_SELECT,
  });
  if (!line) throw AppError.notFound("Sipariş kalemi bulunamadı", { code: "OPS_LINE_NOT_FOUND" });
  const vis = await opsVisibility(perms);
  const approachDays = await readDeadlineApproachDays(prisma);
  const sections = await loadSections([line], vis);
  const { wos, dks } = primaryDocsOf(line);

  const belgeler: OpsDetail["belgeler"] = {};
  const planIds = new Set<string>(wos.flatMap((w) => (vis.terbiye && w.planId ? [w.planId] : [])));
  if (vis.dokuma) {
    for (const d of dks) if (d.planId) planIds.add(d.planId);
    belgeler.dokuma = dks.map((d) => ({ id: d.id, no: d.weavingOrderNumber, status: d.status }));
  }
  if (vis.devere) {
    const beams = dks.length === 0 ? [] : await prisma.warpBeam.findMany({
      where: { weavingOrderId: { in: dks.map((d) => d.id) }, status: { not: WarpBeamStatus.CANCELLED } },
      select: { id: true, beamNo: true, status: true }, orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    });
    belgeler.leventler = beams.map((b) => ({ id: b.id, no: b.beamNo, status: b.status }));
  }
  if (vis.terbiye) belgeler.terbiye = wos.map((w) => ({ id: w.id, no: w.workOrderNumber, status: w.status }));
  // Ana iş emri yalnız görebildiği alt belgeden tanınır (görünmeyen alt belge plan üzerinden sızmaz).
  if (vis.dokuma || vis.terbiye) belgeler.anaIsEmirleri = await plansOf([...planIds]);

  const shipments = (await getOrderShipments(line.order.id, line.id)).data.shipments;
  const out: OpsDetail = {
    line: toRow(line, sections, vis, { now, approachDays }),
    belgeler,
    sevkiyatlar: shipments.map((s) => ({ id: s.shipmentId, no: s.shipmentNo, kind: s.kind, status: s.status, date: s.date, metre: s.qty })),
  };
  if (isMeasuredLine(line)) {
    out.serbestDepo = { metre: await freeWarehouseOf(line.item.id, line.color?.id ?? null, line.width === null ? null : Number(line.width)), not: POOL_NOTE };
  }
  return { success: true, data: out };
}

// =============================================================================
// test_operasyon_merkezi_risk — Operasyon Merkezi tek kaynak helper'ları (saf + AST, DB'siz; 2026-12-11)
// =============================================================================
//   §1 risk ↔ üretim rengi: KIRMIZI→GECIKTI · BEYAZ→BEKLIYOR · YEŞİL→ZAMANINDA · SARI→RISKLI (termin `gun` penceresinde
//      ya da plan bitişi terminden sonra) / değilse ZAMANINDA
//   §2 `deriveProductionState` saf türevi (hazırlık dışarıdan): dört renk
//   §3 rota %: tamamlanan ÷ atlanmamış; adımsız/hepsi atlanmış null
//   §4 gösterilen belge: IN_PROGRESS önce, sonra en yeni
//   §5 takvim günü termini + plan gecikmesi `order-deadline.helper`da
//   §6 AST: ikinci risk tanımı yok (risk dizisi / "RISKLI" döndüren fonksiyon yalnız helper'da); zincir raporu ve
//      Operasyon Merkezi belge seçimini elle sıralamaz (`IN_PROGRESS` karşılaştırmalı sort yok); takvim günü
//      yüklemi (`% … === 0` gece yarısı kontrolü) yalnız `order-deadline.helper`da
// NEGATİF SONDALAR (ölçüldü 2026-12-11, geri alındı): `orderLineRisk`te `planLate` dalı silinince §1d ❌ ·
//   zincir raporunda `pickPrimaryDoc` yerine yerel `.sort((a,b)=> a.status==="IN_PROGRESS"…)` yazılınca §6b ❌.
// Çalıştır: npx tsx scripts/test_operasyon_merkezi_risk.ts
// =============================================================================
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import ts from "typescript";
import { OrderStatus, Prisma, StepStatus } from "@prisma/client";
import { orderLineRisk } from "../src/services/helpers/order-line-risk.helper";
import { deriveProductionState } from "../src/services/helpers/order-line-production-state.helper";
import { routeProgressPct } from "../src/services/helpers/work-order-route-progress.helper";
import { pickPrimaryDoc } from "../src/services/helpers/primary-linked-doc.helper";
import { deadlineDayPassed, lateDaysByFactoryDay } from "../src/services/helpers/order-deadline.helper";
import { factoryDayStart, factoryYmd } from "../src/constants/time";

let pass = 0, fail = 0;
function check(label: string, ok: boolean, extra = ""): void {
  if (ok) pass++; else fail++;
  console.log(`${ok ? "✅" : "❌"} ${label}${extra ? " — " + extra : ""}`);
}

const DAY = 86_400_000;
const ROOT = path.join(__dirname, "..");
const RISK_HELPER = "src/services/helpers/order-line-risk.helper.ts";
const DEADLINE_HELPER = "src/services/helpers/order-deadline.helper.ts";
const PICK_USERS = ["src/services/reports/production-chain.report.service.ts", "src/services/operations-center.service.ts"];

function riskCases(): void {
  const now = Date.now();
  const far = new Date(now + 20 * DAY);
  const near = new Date(now + 1 * DAY);
  const r = (state: "WHITE" | "YELLOW" | "GREEN" | "RED", deadline: Date | null, planEnd: Date | null) => orderLineRisk({ state, deadline, planEnd }, now, 3);
  check("§1a KIRMIZI → GECIKTI", r("RED", far, null) === "GECIKTI");
  check("§1b BEYAZ → BEKLIYOR (termin yakın olsa da)", r("WHITE", near, null) === "BEKLIYOR");
  check("§1c YEŞİL → ZAMANINDA (plan bitişi geç olsa da)", r("GREEN", near, new Date(now + 30 * DAY)) === "ZAMANINDA");
  check("§1d ⭐ SARI + plan bitişi terminden sonra → RISKLI", r("YELLOW", far, new Date(far.getTime() + DAY)) === "RISKLI");
  check("§1e ⭐ SARI + termin `gun` penceresinde → RISKLI", r("YELLOW", near, null) === "RISKLI");
  check("§1f SARI + uzak termin + plan önce → ZAMANINDA", r("YELLOW", far, new Date(now + 2 * DAY)) === "ZAMANINDA");
  check("§1g SARI + terminsiz → ZAMANINDA", r("YELLOW", null, new Date(now + 99 * DAY)) === "ZAMANINDA");
  check("§1h pencere eşiği bildirim `gun`ünden: aynı termin gun=0'da ZAMANINDA", orderLineRisk({ state: "YELLOW", deadline: near, planEnd: null }, now, 0) === "ZAMANINDA");
}

function stateCases(): void {
  const now = new Date();
  const d = (v: number) => new Prisma.Decimal(v);
  const base = { quantity: d(100), shippedQty: d(0), order: { status: OrderStatus.APPROVED, deadline: new Date(now.getTime() + 5 * DAY) }, workOrderLinks: [] as Array<{ workOrderId: string }>, weavingOrderLinks: [] as unknown[] };
  const ready = new Map([["w1", { state: "READY" as const }], ["w2", { state: "PARTIAL" as const }]]);
  check("§2a bağ yok → WHITE", deriveProductionState(base, ready, now) === "WHITE");
  check("§2b hazır olmayan bağ → YELLOW", deriveProductionState({ ...base, workOrderLinks: [{ workOrderId: "w2" }] }, ready, now) === "YELLOW");
  check("§2c her bağ READY → GREEN", deriveProductionState({ ...base, workOrderLinks: [{ workOrderId: "w1" }] }, ready, now) === "GREEN");
  check("§2d termin dün ∧ hazır değil → RED", deriveProductionState({ ...base, order: { status: OrderStatus.APPROVED, deadline: new Date(now.getTime() - 2 * DAY) }, workOrderLinks: [{ workOrderId: "w2" }] }, ready, now) === "RED");
  check("§2e tamamı sevk → GREEN", deriveProductionState({ ...base, shippedQty: d(100) }, ready, now) === "GREEN");
}

function routeAndPick(): void {
  const st = (s: StepStatus) => ({ status: s });
  check("§3a 1 bitti · 1 atlandı · 1 aktif · 1 bekliyor → %33,3", routeProgressPct([st(StepStatus.COMPLETED), st(StepStatus.SKIPPED), st(StepStatus.ACTIVE), st(StepStatus.PENDING)]) === 33.3);
  check("§3b adımsız / hepsi atlanmış → null", routeProgressPct([]) === null && routeProgressPct([st(StepStatus.SKIPPED)]) === null);
  check("§3c hepsi bitti → 100", routeProgressPct([st(StepStatus.COMPLETED), st(StepStatus.SKIPPED)]) === 100);
  const t = (ms: number) => new Date(1_700_000_000_000 + ms);
  const docs = [{ id: "b", status: "PLANNED", createdAt: t(3) }, { id: "a", status: "IN_PROGRESS", createdAt: t(1) }, { id: "c", status: "PLANNED", createdAt: t(2) }];
  check("§4a IN_PROGRESS en eski olsa da önce", pickPrimaryDoc(docs)?.id === "a");
  check("§4b IN_PROGRESS yoksa en yeni", pickPrimaryDoc(docs.filter((x) => x.id !== "a"))?.id === "b");
  check("§4c boş → null", pickPrimaryDoc([]) === null);
}

function deadlineCases(): void {
  const now = new Date();
  const today = new Date(`${factoryYmd(now)}T00:00:00.000Z`);
  check("§5a takvim termini bugün → geçmedi, dün → geçti", !deadlineDayPassed(today, now) && deadlineDayPassed(new Date(today.getTime() - DAY), now));
  check("§5b plan bitişi 3 gün önce → 3; bugün → null", lateDaysByFactoryDay(new Date(factoryDayStart().getTime() - 3 * DAY + 3_600_000)) === 3 && lateDaysByFactoryDay(new Date()) === null);
}

function walk(dir: string, out: string[]): void {
  for (const n of readdirSync(dir)) {
    const p = path.join(dir, n);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.ts$/.test(n) && !/\.d\.ts$/.test(n)) out.push(p);
  }
}

function astCases(): void {
  const files: string[] = [];
  walk(path.join(ROOT, "src"), files);
  const riskDefs: string[] = [];
  const dayDefs: string[] = [];
  let scanned = 0;
  for (const f of files) {
    const rel = path.relative(ROOT, f);
    const text = readFileSync(f, "utf8");
    if (rel !== RISK_HELPER && text.includes("RISKLI")) {
      scanned++;
      const sf = ts.createSourceFile(f, text, ts.ScriptTarget.Latest, true);
      const visit = (n: ts.Node): void => {
        if (ts.isArrayLiteralExpression(n)) {
          const lits = n.elements.filter(ts.isStringLiteral).map((e) => e.text);
          if (lits.includes("RISKLI") && lits.includes("GECIKTI")) riskDefs.push(`${rel}: risk dizisi`);
        }
        if (ts.isReturnStatement(n) && n.expression && ts.isStringLiteral(n.expression) && n.expression.text === "RISKLI") riskDefs.push(`${rel}: "RISKLI" döndüren yüklem`);
        ts.forEachChild(n, visit);
      };
      visit(sf);
    }
    if (rel !== DEADLINE_HELPER && /deadline[^\n]*%\s*(86_?400_?000|DAY_MS)\s*===\s*0/.test(text)) dayDefs.push(rel);
  }
  check("§6a ⭐ ikinci risk tanımı yok (yalnız order-line-risk.helper)", riskDefs.length === 0 && scanned > 0, riskDefs.join(" · ") || `${scanned} dosya tarandı`);
  const localSort = PICK_USERS.filter((rel) => {
    const text = readFileSync(path.join(ROOT, rel), "utf8");
    return !text.includes("pickPrimaryDoc(") || /\.sort\([^)]*\)[^\n]*IN_PROGRESS|IN_PROGRESS[^\n]*\.sort\(/.test(text) || /\.sort\(\(a, b\) => \(a\.status === /.test(text);
  });
  check("§6b ⭐ zincir raporu + Operasyon Merkezi belgeyi `pickPrimaryDoc` ile seçer (yerel sort yok)", localSort.length === 0, localSort.join(" · "));
  check("§6c takvim günü termini yalnız order-deadline.helper'da", dayDefs.length === 0, dayDefs.join(" · "));
}

function main(): void {
  console.log("=== OPERASYON MERKEZİ — RİSK / TEK KAYNAK ===\n");
  riskCases();
  stateCases();
  routeAndPick();
  deadlineCases();
  astCases();
  console.log(`\n=== Sonuç: ${pass} geçti, ${fail} başarısız ===`);
  process.exitCode = fail > 0 ? 1 : 0;
}

main();

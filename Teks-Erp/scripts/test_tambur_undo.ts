// =============================================================================
// Test: TAMBUR GERİ AL — 2026-08-09 yeniden yazımı
// Çalıştır: npx tsx scripts/test_tambur_undo.ts
// =============================================================================
// SAHA VAKASI (IE0808260001, 2026-08-08): operatör BİR topa "Geri Al" dedi,
// **14 top birden iptal oldu**, 520,5 m kaynağa geri yazıldı, tamamlanmış iş
// emri diriltildi. Kaynak top o günden beri `initialQty=500` iken
// `currentQty=520,5` taşıyor. (2026-08-22 düzeltmesi: canlıda BÖYLE İKİ satır var
// — 2026-08-08 ve 08-11; ikisi de sapma defteri gelmeden önce, §11'de tarif edilen
// yoldan doğdu. Eski satırlar bilerek düzeltilmedi, `test_consistency §13` görünür
// tutar; kod tarafı §11 ile kapandı.)
//
// Bu bekçi dört kök nedeni de kilitler:
//   §1 MOD SORULUYOR — `options[]` iki seçeneği de döner, `defaultMode` EN DAR
//   §2 ESKİ İSTEMCİ (mod göndermeyen) tek parça iptaline düşer — 14 top DEĞİL
//   §3 Finalize SONRASI tekil iptal ÇALIŞIR ve metraj SAPMA olarak yazılır
//      (bu yol 2026-08-09'a kadar HİÇ YOKTU — asıl eksik oydu)
//   §4 FULL yetki + sebep kapıları (günlük operatör iş emrini yeniden yazamaz)
//   §5 METRAJ İNVARİANTI — aşımlı kesimde bile `currentQty <= initialQty`
//      (saha vakasının BİREBİR yeniden üretimi)
//   §6 DEPO KESİMİ ÇIKMAZI kapandı (9 kaynağın 6'sı bu durumdaydı)
//   §7 Sapma defteri TERSLENİR (hayalet fire kalmaz)
//   §11 ÜRETİM AKIŞINDA tekil geri alma da AŞIMI KORUR (canlı ↔ arşiv aynası)
//       ⚠️ 2026-11-29 ÇEVRİLDİ: geri alma aşım keşfini de tersler (initialQty çekilmez)
//   §12 1834 m yazım hatası (Adnan canlı olayı 2026-11-27) — SINGLE kalanı kesim öncesine döndürür
//   §13 Arşiv dalları (SINGLE_RESTORE · kayıt düzeltmesi · ardından FULL) aşımı tersler
//
// NEGATİF SONDALAR (2026-11-29, elle bozulup koşuldu, geri alındı):
//   S1 `netRestoreOf` aşımı düşmedi (net = uzunluk) → §11/§12/§13 12 satır kırmızı (önizleme=1834, kalan 1690,4).
//   S2 `computeRestoredQty` aşımı düşmedi → §5 kırmızı (130/130); `test_stock_ledger_tambur_undo` §17 kırmızı.
//
// Fixture kendi verisini üretir (ortam verisine bağımlı DEĞİL), finally'de siler.
// =============================================================================
import {
  Prisma,
  RollEntrySource,
  RollStatus,
  RollVarianceKind,
  StationKind,
  StationType,
  StepStatus,
} from "@prisma/client";
import prisma, { pool } from "../src/lib/prisma";
import { TamburService } from "../src/services/tambur.service";
import { TamburUndoService, UNDO_FULL_PERMISSION } from "../src/services/tambur-undo.service";

let pass = 0;
let fail = 0;
function check(label: string, ok: boolean, extra = ""): void {
  if (ok) {
    pass++;
    console.log(`✅ ${label}${extra ? " — " + extra : ""}`);
  } else {
    fail++;
    console.log(`❌ ${label}${extra ? " — " + extra : ""}`);
  }
}

const tambur = new TamburService();
const undo = new TamburUndoService();
// Fixture kalite kodu tek yerde (test_quality_code_literal tavanı).
const FIXTURE_GRADE = "1.KALITE";

/** §11 fixture'ı (üretim akışı) — finally'de temizlenir. */
let s11StepId = "";
let s11WoId = "";
let s11StationId = "";

interface Preview {
  mode: string;
  defaultMode: string;
  parentArchived: boolean;
  canApply: boolean;
  blockReason: string | null;
  restoredQty: number;
  children: Array<{ id: string; barcode: string | null }>;
  options: Array<{ mode: string; canApply: boolean; affectedCount: number; restoredQty: number; requiresReason: boolean; blockReason: string | null }>;
}

const pv = async (rollId: string, opts?: Parameters<typeof undo.getUndoPreview>[1]): Promise<Preview> =>
  ((await undo.getUndoPreview(rollId, opts)).data as unknown) as Preview;

function errStatus(e: unknown): number {
  return (e as { statusCode?: number })?.statusCode ?? 0;
}

async function main(): Promise<void> {
  const ts = Date.now();
  const rollIds: string[] = [];
  let itemId = "";
  const ADMIN = [UNDO_FULL_PERMISSION];

  /** Depo topu + N kesim üretir. `overCut` son kesimde aşım yaptırır. */
  const buildCutSession = async (
    tag: string,
    initial: number,
    cuts: number[],
  ): Promise<{ parentId: string; childIds: string[] }> => {
    const parent = await prisma.roll.create({
      data: {
        barcode: `TEST-UNDO-${tag}-${ts}`,
        itemId,
        status: RollStatus.WAREHOUSE,
        initialQty: initial,
        currentQty: initial,
        qualityGrade: FIXTURE_GRADE,
        entrySource: "MANUAL_ENTRY",
      },
      select: { id: true },
    });
    rollIds.push(parent.id);
    const childIds: string[] = [];
    for (const len of cuts) {
      const res = await tambur.cutWarehouseRoll(
        parent.id,
        { cutLength: len, qualityGrade: FIXTURE_GRADE },
        undefined,
      );
      const childId = (res.data as { childRoll: { id: string } }).childRoll.id;
      childIds.push(childId);
      rollIds.push(childId);
    }
    return { parentId: parent.id, childIds };
  };

  try {
    const item = await prisma.item.create({
      data: { code: `TEST-UNDO-${ts}`, name: `TEST Geri Al ${ts}`, itemType: "FABRIC" },
      select: { id: true },
    });
    itemId = item.id;

    // ── §1 MOD SORULUYOR ────────────────────────────────────────────────────
    console.log("\n── §1 Mod artık SORULUYOR (sistemden türetilmiyor) ──");

    const s1 = await buildCutSession("S1", 100, [30, 30]);
    await tambur.finalizeWarehouseCut(
      s1.parentId,
      { remainingAction: "discard", varianceReasonCode: "OLCUM_HATASI" },
      undefined,
      null,
    );

    const p1 = await pv(s1.childIds[0]!);
    check(
      "kapanmış kaynağın çocuğunda ÜÇ seçenek de sunuluyor (2026-08-12: +SINGLE_RESTORE)",
      p1.options.length === 3 &&
        p1.options.some((o) => o.mode === "SINGLE") &&
        p1.options.some((o) => o.mode === "SINGLE_RESTORE") &&
        p1.options.some((o) => o.mode === "FULL"),
      `options=[${p1.options.map((o) => o.mode).join(",")}]`,
    );
    check(
      "canlandırma seçeneği İLK sırada (sahadaki asıl ihtiyaç)",
      p1.options[0]?.mode === "SINGLE_RESTORE",
      `ilk=${p1.options[0]?.mode}`,
    );
    check(
      "varsayılan mod EN DAR olan (SINGLE)",
      p1.defaultMode === "SINGLE",
      `defaultMode=${p1.defaultMode}`,
      );
    check("kaynak arşivde işareti geliyor", p1.parentArchived === true);
    check(
      "FULL seçeneği SEBEP istiyor",
      p1.options.find((o) => o.mode === "FULL")?.requiresReason === true,
    );
    check(
      "SINGLE seçeneği sebep İSTEMİYOR",
      p1.options.find((o) => o.mode === "SINGLE")?.requiresReason === false,
    );
    check(
      "FULL seçeneği kapsamı SOMUT söylüyor (2 top)",
      p1.options.find((o) => o.mode === "FULL")?.affectedCount === 2,
      `affected=${p1.options.find((o) => o.mode === "FULL")?.affectedCount}`,
    );
    check(
      "SINGLE seçeneği kapsamı 1 top",
      p1.options.find((o) => o.mode === "SINGLE")?.affectedCount === 1,
    );

    // ── §2 ESKİ İSTEMCİ tek parçaya düşer ───────────────────────────────────
    console.log("\n── §2 Eski istemci (mod göndermeyen) ──");

    await undo.applyUndo(s1.childIds[0]!, undefined, { permissions: ADMIN });
    const afterS1 = await prisma.roll.findMany({
      where: { id: { in: s1.childIds } },
      select: { id: true, status: true },
    });
    const cancelledCount = afterS1.filter((r) => r.status === RollStatus.CANCELLED).length;
    check(
      "⭐ mod GÖNDERİLMEYİNCE yalnız 1 top iptal (14 DEĞİL)",
      cancelledCount === 1,
      `${cancelledCount} top iptal — saha vakasının doğrudan testi`,
    );
    const s1Parent = await prisma.roll.findUnique({
      where: { id: s1.parentId },
      select: { status: true },
    });
    check(
      "kaynak top ARŞİVDE KALDI (tek top için diriltilmedi)",
      s1Parent?.status === RollStatus.TAMBUR_CONSUMED,
      String(s1Parent?.status),
    );

    // ── §3 Arşiv dalında metraj SAPMA olarak yazılır ─────────────────────────
    console.log("\n── §3 Finalize sonrası tekil iptal (2026-08-09'da açıldı) ──");

    const vr = await prisma.rollVariance.findMany({
      where: { rollId: s1.childIds[0]!, source: "TAMBUR_UNDO_SINGLE" },
      select: { kind: true, qty: true },
    });
    check("iptal edilen top için sapma satırı yazıldı", vr.length === 1);
    check(
      "türü KAYIT DÜZELTMESİ (fire DEĞİL)",
      vr[0]?.kind === RollVarianceKind.RECORD_CORRECTION,
    );
    check("metraj doğru", Number(vr[0]?.qty) === 30, `${vr[0]?.qty} m`);

    // ── §4 FULL kapıları ────────────────────────────────────────────────────
    console.log("\n── §4 FULL: yetki + sebep kapıları ──");

    const s4 = await buildCutSession("S4", 100, [40]);
    await tambur.finalizeWarehouseCut(
      s4.parentId,
      { remainingAction: "keep_1kalite" },
      undefined,
      null,
    );

    let st = 0;
    try {
      await undo.applyUndo(s4.parentId, undefined, {
        mode: "FULL",
        reason: "yanlış top okutuldu",
        permissions: ["mobile:tambur"],
      });
    } catch (e) {
      st = errStatus(e);
    }
    check(
      "yetkisiz kullanıcı TÜMDEN geri alamaz (403)",
      st === 403,
      `status=${st}`,
    );

    st = 0;
    try {
      await undo.applyUndo(s4.parentId, undefined, { mode: "FULL", permissions: ADMIN });
    } catch (e) {
      st = errStatus(e);
    }
    check("sebepsiz TÜMDEN geri alma reddedilir (403)", st === 403, `status=${st}`);

    // ── §5 METRAJ İNVARİANTI (saha vakasının yeniden üretimi) ───────────────
    console.log("\n── §5 ⭐ Aşımlı kesimde metraj invariantı ──");

    // 100 m kayıtlı top; 40 + 40 kesildi (kalan 20), sonra 50 m kesildi (AŞIM).
    // Çıkan toplam = 130 m > kayıtlı 100 m. Eski kod bunu kaynağa yazıp
    // `currentQty(130) > initialQty(0)` üretiyordu.
    const s5 = await buildCutSession("S5", 100, [40, 40, 50]);
    const beforeClose = await prisma.roll.findUnique({
      where: { id: s5.parentId },
      select: { currentQty: true, initialQty: true },
    });
    check(
      "aşımlı kesim kaynağı tamamen tüketti",
      Number(beforeClose?.currentQty) === 0,
      `cur=${beforeClose?.currentQty} init=${beforeClose?.initialQty}`,
    );
    const overRows = await prisma.rollVariance.findMany({
      where: { rollId: s5.parentId, kind: RollVarianceKind.OVERAGE },
      select: { qty: true },
    });
    check(
      "AŞIM deftere yazıldı (2026-08-09 öncesi hiç yazılmıyordu)",
      overRows.length === 1 && Number(overRows[0]?.qty) === 30,
      `${overRows.map((r) => r.qty).join(",")} m`,
    );

    await tambur.finalizeWarehouseCut(s5.parentId, { remainingAction: "discard" }, undefined, null);
    await undo.applyUndo(s5.parentId, undefined, {
      mode: "FULL",
      reason: "test — aşımlı oturum geri alınıyor",
      permissions: ADMIN,
    });

    const s5After = await prisma.roll.findUnique({
      where: { id: s5.parentId },
      select: { currentQty: true, initialQty: true, status: true, preTamburCloseQty: true },
    });
    check(
      "⭐ currentQty > initialQty OLUŞMADI (saha vakasının hasarı)",
      Number(s5After?.currentQty) <= Number(s5After?.initialQty),
      `cur=${s5After?.currentQty} init=${s5After?.initialQty}`,
    );
    // ⚠️ ÇEVRİLDİ 2026-11-29: FULL kesimlerin TAM tersidir — aşım keşfi de terslenir,
    // kaynak kayıtlı girişine (100) döner; eski beklenti 130 (keşif canlı) idi.
    check(
      "⭐ geri konan metraj kesim ÖNCESİ girişe eşit (100 m — aşım payı terslendi)",
      Number(s5After?.currentQty) === 100 && Number(s5After?.initialQty) === 100,
      `cur=${s5After?.currentQty} init=${s5After?.initialQty}`,
    );
    check(
      "kapanış-öncesi kayıt TÜKETİLDİ (bayat değer kalmadı)",
      s5After?.preTamburCloseQty === null,
    );

    // ── §6 DEPO KESİMİ ÇIKMAZI ──────────────────────────────────────────────
    console.log("\n── §6 Depo kesimi çıkmazı kapandı ──");

    check(
      "⭐ depo kesimi kapanışı artık TÜMDEN geri alınabiliyor",
      s5After?.status === RollStatus.WAREHOUSE,
      `kaynak ${s5After?.status} — eskiden "kalıcı işlem izi yok" ile reddediliyordu`,
    );
    const s5Children = await prisma.roll.findMany({
      where: { parentRollId: s5.parentId },
      select: { status: true },
    });
    check(
      "tüm parçalar iptal edildi",
      s5Children.length === 3 && s5Children.every((c) => c.status === RollStatus.CANCELLED),
      `${s5Children.filter((c) => c.status === RollStatus.CANCELLED).length}/${s5Children.length}`,
    );

    // ── §7 Sapma defteri TERSLENİR ──────────────────────────────────────────
    console.log("\n── §7 Sapma defteri terslenir (hayalet fire kalmaz) ──");

    // NOT: §5 oturumu aşım yüzünden kalansız kapandı (kalan 0 → sapma satırı
    // YAZILMAZ, doğru davranış). Tersleme için kalanı ATILAN ayrı bir oturum
    // gerekiyor — aynı zamanda "atılan kalan geri konan metraja EKLENİR"
    // kuralının da tek testi bu.
    const s7 = await buildCutSession("S7", 100, [30]);
    await tambur.finalizeWarehouseCut(
      s7.parentId,
      { remainingAction: "discard", varianceReasonCode: "OLCUM_HATASI" },
      undefined,
      null,
    );
    const s7Before = await prisma.rollVariance.findMany({
      where: { rollId: s7.parentId, source: "TAMBUR_WAREHOUSE_FINALIZE" },
      select: { qty: true, reversedAt: true },
    });
    check(
      "kapanış sapması yazıldı (atılan 70 m)",
      s7Before.length === 1 && Number(s7Before[0]?.qty) === 70,
      `${s7Before.map((v) => v.qty).join(",")} m`,
    );
    check("tersleme ÖNCESİ işaret yok", s7Before[0]?.reversedAt === null);

    await undo.applyUndo(s7.parentId, undefined, {
      mode: "FULL",
      reason: "test — kalanı atılmış oturum geri alınıyor",
      permissions: ADMIN,
    });

    const s7After = await prisma.roll.findUnique({
      where: { id: s7.parentId },
      select: { currentQty: true, initialQty: true },
    });
    check(
      "⭐ ATILAN kalan geri konan metraja EKLENDİ (30 kesim + 70 atılan = 100)",
      Number(s7After?.currentQty) === 100,
      `cur=${s7After?.currentQty} — düz Σ(çocuklar) kullanılsaydı 30 çıkardı`,
    );
    // ⚠️ initialQty 70'ten 100'e ÇIKAR ve bu doğrudur: `cutWarehouseRoll` her
    // kesimde initialQty'yi de düşürür (100 → 70), geri alma onu geri ekler.
    // "Değişmedi" diye okuma — orijinal değerine DÖNER.
    check(
      "initialQty kesim öncesi değerine DÖNDÜ (70 → 100)",
      Number(s7After?.initialQty) === 100,
      `init=${s7After?.initialQty}`,
    );

    const s7Vars = await prisma.rollVariance.findMany({
      where: { rollId: s7.parentId },
      select: { kind: true, source: true, reversedAt: true, qty: true },
    });
    const closeVar = s7Vars.find((v) => v.source === "TAMBUR_WAREHOUSE_FINALIZE");
    check(
      "kapanışın sapma satırı TERSLENDİ (silinmedi)",
      closeVar != null && closeVar.reversedAt !== null,
      closeVar ? "reversedAt dolu" : "satır yok",
    );
    check(
      "satır SİLİNMEDİ (append-only defter)",
      s7Vars.filter((v) => v.source === "TAMBUR_WAREHOUSE_FINALIZE").length === 1,
    );

    const s5Vars = await prisma.rollVariance.findMany({
      where: { rollId: s5.parentId },
      select: { kind: true, source: true, reversedAt: true },
    });
    const cutOverage = s5Vars.find(
      (v) => v.source === "TAMBUR_OVERCUT" && v.kind === RollVarianceKind.OVERAGE,
    );
    check(
      "⭐ kesim AŞIMI da terslendi (silinmedi) — FULL kesimleri geçersiz kılar, keşfi de",
      cutOverage != null && cutOverage.reversedAt !== null,
      cutOverage ? (cutOverage.reversedAt ? "reversedAt dolu" : "canlı kaldı") : "satır yok",
    );

    // ── §8 ÖNİZLEME = UYGULAMA (2026-08-09 kod incelemesi) ──────────────────
    // Bu bölüm bir KÖR NOKTAYI kapatıyor: §1-§7 hep UYGULAMA sonucunu ölçüyor,
    // hiçbiri "diyalogda yazan sayı ile olan şey aynı mı" diye sormuyordu.
    // İncelemede ölçülen üç ayrışma da tam oradan geçmişti:
    //   (a) önizleme 200 m derken uygulama 500 m geri koyuyordu
    //       (`preTamburCloseQty` "kapanıştaki currentQty"dir = parçalı kesimde
    //        KALAN; toplam sanılmıştı),
    //   (b) yetkisiz kullanıcıya önizleme `canApply:true` diyordu, uç 403,
    //   (c) uygulanamayan mod açıkça istendiğinde SESSİZCE diğerine düşülüyordu.
    // Üçü de aynı sınıf: **operatöre söylenen ≠ yapılan** — yani bu dosyanın var
    // olma sebebi olan saha vakasının küçük kopyaları.
    console.log("\n── §8 ⭐ Önizleme ile uygulama AYNI şeyi söylüyor ──");

    const s8 = await buildCutSession("S8", 500, [100, 100, 100]);
    await tambur.finalizeWarehouseCut(
      s8.parentId,
      { remainingAction: "discard", varianceReasonCode: "OLCUM_HATASI" },
      undefined,
      null,
    );
    const s8Stored = await prisma.roll.findUnique({
      where: { id: s8.parentId },
      select: { preTamburCloseQty: true },
    });
    // Zemin: kolon gerçekten KALAN'ı taşıyor olmalı (200), yoksa aşağıdaki
    // kontrol "yanlış sebeple yeşil" kalır — kolon toplamı taşısaydı hatalı
    // formül de doğru sayıyı üretirdi ve test hiçbir şey kanıtlamazdı.
    check(
      "zemin: preTamburCloseQty KALAN'ı taşıyor (200), toplamı değil",
      Number(s8Stored?.preTamburCloseQty) === 200,
      `kolon=${s8Stored?.preTamburCloseQty} — 500 olsaydı bu bölüm körleşirdi`,
    );

    const s8Pv = await pv(s8.parentId, { mode: "FULL", permissions: ADMIN });
    const s8PvFull = s8Pv.options.find((o) => o.mode === "FULL");
    const s8Applied = (
      await undo.applyUndo(s8.parentId, undefined, {
        mode: "FULL",
        reason: "test — önizleme/uygulama mutabakatı",
        permissions: ADMIN,
      })
    ).data as { restoredQty: number };
    const s8Row = await prisma.roll.findUnique({
      where: { id: s8.parentId },
      select: { currentQty: true },
    });
    check(
      "⭐ önizlemedeki metraj UYGULANANLA aynı",
      s8PvFull?.restoredQty === s8Applied.restoredQty,
      `önizleme=${s8PvFull?.restoredQty} · uygulama=${s8Applied.restoredQty}`,
    );
    check(
      "⭐ ve ikisi de DB'ye yazılanla aynı (300 kesim + 200 atılan = 500)",
      s8PvFull?.restoredQty === 500 && Number(s8Row?.currentQty) === 500,
      `önizleme=${s8PvFull?.restoredQty} · kaynak=${s8Row?.currentQty}`,
    );

    // (b) Yetki önizlemeye DE yansır — "görünür ama basınca 403" olmaz.
    const s8b = await buildCutSession("S8B", 200, [50]);
    await tambur.finalizeWarehouseCut(
      s8b.parentId,
      { remainingAction: "discard", varianceReasonCode: "OLCUM_HATASI" },
      undefined,
      null,
    );
    const s8bPv = await pv(s8b.parentId, { mode: "FULL", permissions: ["mobile:tambur"] });
    const s8bFull = s8bPv.options.find((o) => o.mode === "FULL");
    check(
      "⭐ yetkisiz kullanıcının ÖNİZLEMESİ de FULL'ü engelli gösterir",
      s8bFull?.canApply === false && (s8bFull?.blockReason ?? "").includes("yetkiniz yok"),
      `canApply=${s8bFull?.canApply} block=${s8bFull?.blockReason ?? "-"}`,
    );
    // Yetkili aynı topta engelsiz görmeli — yoksa yukarıdaki kontrol "her zaman
    // engelli" diye de yeşil kalırdı (körlük zemini).
    const s8bAdminPv = await pv(s8b.parentId, { mode: "FULL", permissions: ADMIN });
    check(
      "zemin: YETKİLİ kullanıcı aynı topta engelsiz görür",
      s8bAdminPv.options.find((o) => o.mode === "FULL")?.canApply === true,
    );
    // Sebep kapısı önizlemede KOŞMAZ (aynı diyalogda doldurulacak alan) ama
    // uygulamada koşar — ikisinin ayrı olması bilinçli.
    let s8bSt = 0;
    try {
      await undo.applyUndo(s8b.parentId, undefined, { mode: "FULL", permissions: ADMIN });
    } catch (e) {
      s8bSt = errStatus(e);
    }
    check(
      "sebep kapısı önizlemede yok ama UYGULAMADA var (403)",
      s8bSt === 403,
      `status=${s8bSt}`,
    );

    // (c) Uygulanamayan mod açıkça istenirse SESSİZCE düşülmez.
    const s8c = await buildCutSession("S8C", 100, [40]);
    let s8cSt = 0;
    try {
      // Kaynak YAŞIYOR (finalize edilmedi) → FULL mümkün değil.
      await undo.applyUndo(s8c.childIds[0]!, undefined, {
        mode: "FULL",
        reason: "test — uygulanamaz mod",
        permissions: ADMIN,
      });
    } catch (e) {
      s8cSt = errStatus(e);
    }
    const s8cChild = await prisma.roll.findUnique({
      where: { id: s8c.childIds[0]! },
      select: { status: true },
    });
    check(
      "⭐ uygulanamayan mod SESSİZCE diğerine düşmez (409)",
      s8cSt === 409,
      `status=${s8cSt}`,
    );
    check(
      "⭐ ve hiçbir şey YAPILMADI (sessiz tek-parça iptali olmadı)",
      s8cChild?.status !== RollStatus.CANCELLED,
      `çocuk=${s8cChild?.status}`,
    );

    // ── §9 TEKİL CANLANDIRMA (SINGLE_RESTORE, 2026-08-12) ────────────────────
    // Saha ihtiyacı: "iş emri bitmiş, tek topun kaydı yanlış, kumaş elimde —
    // yalnız onu geri alayım". Eskiden tek yol FULL'dü ve o kardeşleri de
    // iptal ediyordu; SINGLE ise metrajı sapmaya yazıp kaybediyordu.
    console.log("\n── §9 ⭐ Tekil canlandırma — kardeşlere dokunmadan metraj döner ──");

    const s9 = await buildCutSession("S9", 100, [30, 30]);
    await tambur.finalizeWarehouseCut(
      s9.parentId,
      { remainingAction: "discard", varianceReasonCode: "OLCUM_HATASI" },
      undefined,
      null,
    );

    const s9Pv = await pv(s9.childIds[0]!, { mode: "SINGLE_RESTORE" });
    const s9Opt = s9Pv.options.find((o) => o.mode === "SINGLE_RESTORE");
    check(
      "canlandırma seçeneği: 1 top · 30 m · sebep İSTEMEZ",
      s9Opt?.affectedCount === 1 && s9Opt?.restoredQty === 30 && s9Opt?.requiresReason === false,
      `affected=${s9Opt?.affectedCount} restored=${s9Opt?.restoredQty} reason=${s9Opt?.requiresReason}`,
    );

    const s9Res = (
      await undo.applyUndo(s9.childIds[0]!, undefined, { mode: "SINGLE_RESTORE" })
    ).data as { restoredQty: number };
    check("uygulama 30 m geri koydu", s9Res.restoredQty === 30, `restored=${s9Res.restoredQty}`);

    const s9Parent = await prisma.roll.findUnique({
      where: { id: s9.parentId },
      select: { status: true, currentQty: true, initialQty: true, preTamburCloseQty: true },
    });
    check(
      "⭐ kaynak dirildi ve YALNIZ bu topun metrajını taşıyor (30 m)",
      s9Parent?.status === RollStatus.WAREHOUSE && Number(s9Parent?.currentQty) === 30,
      `status=${s9Parent?.status} cur=${s9Parent?.currentQty}`,
    );
    check(
      "metraj invariantı korunur (depo dalı initialQty'yi de geri ekler)",
      Number(s9Parent?.currentQty) <= Number(s9Parent?.initialQty),
      `cur=${s9Parent?.currentQty} init=${s9Parent?.initialQty}`,
    );
    check("kapanış-öncesi kayıt tüketildi", s9Parent?.preTamburCloseQty === null);

    const s9Sibling = await prisma.roll.findUnique({
      where: { id: s9.childIds[1]! },
      select: { status: true },
    });
    check(
      "⭐ KARDEŞ TOPA DOKUNULMADI (FULL'den ayıran özellik)",
      s9Sibling?.status === RollStatus.WAREHOUSE,
      `kardeş=${s9Sibling?.status}`,
    );
    const s9Child = await prisma.roll.findUnique({
      where: { id: s9.childIds[0]! },
      select: { status: true },
    });
    check("dokunulan top iptal edildi", s9Child?.status === RollStatus.CANCELLED);

    // Kapanışın kalan-metraj kararı (atılan 40) AYAKTA kalmalı — canlandırma
    // kapanışı kısmen açar, kararlarını geçersiz kılmaz.
    const s9CloseVar = await prisma.rollVariance.findFirst({
      where: { rollId: s9.parentId, source: "TAMBUR_WAREHOUSE_FINALIZE" },
      select: { reversedAt: true },
    });
    check(
      "kapanışın sapma satırı TERSLENMEDİ (kararlar ayakta)",
      s9CloseVar != null && s9CloseVar.reversedAt === null,
    );
    // Ve metraj SAPMAYA YAZILMADI — kayıp yok, top olarak elde.
    const s9SingleVar = await prisma.rollVariance.count({
      where: { rollId: s9.childIds[0]!, source: "TAMBUR_UNDO_SINGLE" },
    });
    check("⭐ metraj sapma defterine YAZILMADI (kayıp değil, geri kondu)", s9SingleVar === 0);

    // Kaynak artık YAŞIYOR → aynı çocuk için canlandırma teklif edilmez
    // (kaldı ki çocuk zaten iptal).
    const s9Pv2 = await pv(s9.childIds[1]!);
    check(
      "kaynak dirilince kalan kardeşin önizlemesi canlandırma SUNMAZ (kaynak canlı)",
      !s9Pv2.options.some((o) => o.mode === "SINGLE_RESTORE"),
      `options=[${s9Pv2.options.map((o) => o.mode).join(",")}]`,
    );

    // ── §10 F0402 ÇIKMAZI: sıfır-çocuklu kapanışta FULL çalışır ──────────────
    // Saha vakası: tüm çocuklar TEK TEK iptal edilmiş (her biri metrajı sapmaya
    // yazdı), kapanışın "iptal edilebilir çocuğu kalmamış" → FULL de reddediyor,
    // 208 m sonsuza dek kayıp. Artık: sapma defterindeki metraj geri konur ve
    // o satırlar terslenir.
    console.log("\n── §10 ⭐ F0402: sıfır-çocuklu kapanışta tümden geri alma ──");

    const s10 = await buildCutSession("S10", 100, [30, 20]);
    await tambur.finalizeWarehouseCut(
      s10.parentId,
      { remainingAction: "discard", varianceReasonCode: "OLCUM_HATASI" },
      undefined,
      null,
    );
    // İki çocuğu da TEK TEK iptal et (arşiv dalı → sapma yazar).
    await undo.applyUndo(s10.childIds[0]!, undefined, { mode: "SINGLE" });
    await undo.applyUndo(s10.childIds[1]!, undefined, { mode: "SINGLE" });

    const s10Pv = await pv(s10.parentId, { mode: "FULL", permissions: ADMIN });
    const s10Full = s10Pv.options.find((o) => o.mode === "FULL");
    check(
      "⭐ sıfır-çocuklu kapanışta FULL artık UYGULANABİLİR",
      s10Full?.canApply === true,
      `canApply=${s10Full?.canApply} block=${s10Full?.blockReason ?? "-"}`,
    );
    check(
      "⭐ geri konacak metraj tekil iptallerin kaybını da sayar (30+20 kesim + 50 atılan = 100)",
      s10Full?.restoredQty === 100,
      `restored=${s10Full?.restoredQty} — tekil kayıplar sayılmasaydı 50 çıkardı`,
    );

    const s10Res = (
      await undo.applyUndo(s10.parentId, undefined, {
        mode: "FULL",
        reason: "test — F0402 çıkmazı",
        permissions: ADMIN,
      })
    ).data as { restoredQty: number; reversedVariances: number };
    const s10Parent = await prisma.roll.findUnique({
      where: { id: s10.parentId },
      select: { status: true, currentQty: true, initialQty: true },
    });
    check(
      "⭐ kaynak 100 m ile dirildi (kayıp metraj kurtarıldı)",
      s10Parent?.status === RollStatus.WAREHOUSE && Number(s10Parent?.currentQty) === 100,
      `status=${s10Parent?.status} cur=${s10Parent?.currentQty}`,
    );
    check(
      "metraj invariantı korunur",
      Number(s10Parent?.currentQty) <= Number(s10Parent?.initialQty),
      `cur=${s10Parent?.currentQty} init=${s10Parent?.initialQty}`,
    );
    // Tekil iptallerin sapma satırları TERSLENDİ — senkron sözleşmesi: geri
    // sayılan her satır terslenir, yoksa dönem raporu metrajı İKİ KEZ görür.
    const s10ChildVars = await prisma.rollVariance.findMany({
      where: { rollId: { in: s10.childIds }, source: "TAMBUR_UNDO_SINGLE" },
      select: { reversedAt: true },
    });
    check(
      "⭐ tekil iptallerin sapma satırları TERSLENDİ (çift sayım yok)",
      s10ChildVars.length === 2 && s10ChildVars.every((v) => v.reversedAt !== null),
      `${s10ChildVars.filter((v) => v.reversedAt !== null).length}/${s10ChildVars.length} terslendi`,
    );
    check(
      "satırlar SİLİNMEDİ (append-only defter)",
      s10ChildVars.length === 2,
    );

    // ── §11 ÜRETİM AKIŞINDA tekil geri alma da AŞIMI KORUR ──────────────────
    // 2026-08-22, ÖLÇÜLDÜ. §5 aşım invariantını yalnız FULL + DEPO kesiminde
    // (`cutWarehouseRoll`) ölçüyordu. ÜRETİM akışında (`cutOpenFabric`) tekil
    // geri almanın kendi dalı vardı ve orada koruma YOKTU: 100 m'lik topa
    // 40+40+40 kesilir (aşım bayrağı varsayılan AÇIK), `currentQty` 0'a tıkanır;
    // parçalar tek tek geri alınınca ÜÇÜNCÜSÜNDE `currentQty (120) > initialQty
    // (100)` oluşuyor ve deftere HİÇ satır düşmüyordu. Canlıda tam bu şekilde
    // doğmuş 2 satır var (2026-08-08 / 08-11). Arşiv ikizindeki yorum iki yolun
    // "birebir ayna" olduğunu söylüyordu; ayna burada kırıktı.
    console.log("\n── §11 ⭐ Üretim akışında tekil geri alma aşımı korur ──");
    let station = await prisma.station.findFirst({
      where: { kind: StationKind.TAMBUR, isActive: true },
      select: { id: true },
    });
    if (!station) {
      station = await prisma.station.create({
        data: {
          code: `TEST-UNDO-T-${ts}`,
          name: "TEST Tambur",
          type: StationType.INTERNAL,
          kind: StationKind.TAMBUR,
        },
        select: { id: true },
      });
      s11StationId = station.id;
    }
    const s11Wo = await prisma.workOrder.create({
      data: { workOrderNumber: `TEST-UNDO-WO-${ts}`, status: "IN_PROGRESS" },
      select: { id: true },
    });
    s11WoId = s11Wo.id;
    const s11Step = await prisma.workOrderStep.create({
      data: {
        workOrderId: s11Wo.id,
        stationId: station.id,
        stepSequence: 1,
        status: StepStatus.ACTIVE,
      },
      select: { id: true },
    });
    s11StepId = s11Step.id;
    const s11Parent = await prisma.roll.create({
      data: {
        barcode: null, // açık kumaş
        itemId,
        width: 150,
        initialQty: 100,
        currentQty: 100,
        status: RollStatus.IN_PRODUCTION,
        qualityGrade: FIXTURE_GRADE,
        entrySource: RollEntrySource.SUBCONTRACTOR_RETURN,
        currentStepId: s11Step.id,
      },
      select: { id: true },
    });
    rollIds.push(s11Parent.id);
    const s11Kids: string[] = [];
    for (const len of [40, 40, 40]) {
      const r = await tambur.cutOpenFabric(s11Parent.id, {
        lengthMeters: len,
        status: "WAREHOUSE",
      });
      const kid = (r.data as { childRoll: { id: string } }).childRoll.id;
      s11Kids.push(kid);
      rollIds.push(kid);
    }
    const s11Cut = await prisma.roll.findUnique({
      where: { id: s11Parent.id },
      select: { initialQty: true, currentQty: true },
    });
    check(
      "aşımlı üretim kesimi kaynağı tamamen tüketti (100 m'den 120 m çıktı)",
      Number(s11Cut?.currentQty) === 0 && Number(s11Cut?.initialQty) === 100,
      `cur=${s11Cut?.currentQty} init=${s11Cut?.initialQty}`,
    );
    for (const kid of s11Kids) {
      await undo.applyUndo(kid, undefined, { mode: "SINGLE", permissions: ADMIN });
    }
    const s11After = await prisma.roll.findUnique({
      where: { id: s11Parent.id },
      select: { initialQty: true, currentQty: true },
    });
    check(
      "⭐ currentQty > initialQty OLUŞMADI (canlı dalın aşım koruması)",
      Number(s11After?.currentQty) <= Number(s11After?.initialQty),
      `cur=${s11After?.currentQty} init=${s11After?.initialQty}`,
    );
    // ⚠️ ÇEVRİLDİ 2026-11-29 (hüküm ② a → b): geri alma kesimin TAM tersidir — aşımlı
    // kesimin keşfi de terslenir, `initialQty` yukarı çekilmez. Eski ayak "100 → 120,
    // keşif canlı" bekliyordu; o kural yazım hatasını kalıcı "fazla kumaş"a çeviriyordu.
    check(
      "⭐ initialQty YUKARI ÇEKİLMEDİ ve kaynak tam girişine döndü (100/100)",
      Number(s11After?.initialQty) === 100 && Number(s11After?.currentQty) === 100,
      `init=${s11After?.initialQty} cur=${s11After?.currentQty}`,
    );
    const s11Overages = await prisma.rollVariance.findMany({
      where: { rollId: s11Parent.id, kind: RollVarianceKind.OVERAGE, reversedAt: null },
      select: { qty: true, source: true },
    });
    check(
      "⭐ canlı OVERAGE(ebeveyn) KALMADI — bump sapması da yazılmadı",
      s11Overages.length === 0,
      s11Overages.map((v) => `${v.source}:${v.qty}`).join(",") || "satır yok",
    );
    const s11OvercutRows = await prisma.rollVariance.findMany({
      where: { rollId: s11Parent.id, source: "TAMBUR_OVERCUT" },
      select: { reversedAt: true, sourceRollId: true },
    });
    check(
      "⭐ aşımlı kesimin TAMBUR_OVERCUT keşfi TERSLENDİ (silinmedi), sourceRollId = 3. çocuk",
      s11OvercutRows.length === 1 &&
        s11OvercutRows[0]?.reversedAt !== null &&
        s11OvercutRows[0]?.sourceRollId === s11Kids[2],
      s11OvercutRows.map((v) => `${v.sourceRollId === s11Kids[2] ? "3.çocuk" : "?"}:${v.reversedAt ? "ters" : "canlı"}`).join(",") || "satır yok",
    );

    // ── §12 ⭐ 1834 m YAZIM HATASI (Adnan canlı olayı 2026-11-27) ──
    // Açık kumaş initial 477, kalan 143,7; operatör 183,4 yerine 1834 girdi → aşım dalı:
    // currentQty 0, TAMBUR_OVERCUT 1690,3. Eski kod geri almada 1834 koyup initialQty'yi
    // çekiyor, keşfi canlı bırakıyordu (1690 m hayalet). Doğrusu: kalan 143,7'ye döner.
    console.log("\n── §12 ⭐ 1834 m: aşımlı kesimin tekil geri alması aşımı da tersler ──");
    const s12Parent = await prisma.roll.create({
      data: {
        barcode: null,
        itemId,
        width: 150,
        initialQty: 477,
        currentQty: 477,
        status: RollStatus.IN_PRODUCTION,
        qualityGrade: FIXTURE_GRADE,
        entrySource: RollEntrySource.SUBCONTRACTOR_RETURN,
        currentStepId: s11Step.id,
      },
      select: { id: true },
    });
    rollIds.push(s12Parent.id);
    const s12First = await tambur.cutOpenFabric(s12Parent.id, { lengthMeters: 333.3, status: "WAREHOUSE" });
    rollIds.push((s12First.data as { childRoll: { id: string } }).childRoll.id);
    const s12Typo = await tambur.cutOpenFabric(s12Parent.id, { lengthMeters: 1834, status: "WAREHOUSE" });
    const s12TypoId = (s12Typo.data as { childRoll: { id: string } }).childRoll.id;
    rollIds.push(s12TypoId);
    const s12Cut = await prisma.roll.findUniqueOrThrow({
      where: { id: s12Parent.id },
      select: { initialQty: true, currentQty: true },
    });
    const s12Discovery = await prisma.rollVariance.findFirst({
      where: { rollId: s12Parent.id, source: "TAMBUR_OVERCUT", sourceRollId: s12TypoId },
      select: { id: true, qty: true },
    });
    check(
      "zemin: aşımlı kesim kalanı 0'a çekti ve keşif 1690,3 yazıldı (olayın birebir kopyası)",
      Number(s12Cut.currentQty) === 0 && Number(s12Cut.initialQty) === 477 && Number(s12Discovery?.qty) === 1690.3,
      `cur=${s12Cut.currentQty} init=${s12Cut.initialQty} keşif=${s12Discovery?.qty}`,
    );
    const s12Pv = await pv(s12TypoId, { mode: "SINGLE" });
    const s12PvSingle = s12Pv.options.find((o) => o.mode === "SINGLE");
    check(
      "⭐ önizleme kesim ÖNCESİ kalanı söylüyor (143,7 m — 1834 DEĞİL)",
      s12PvSingle?.restoredQty === 143.7 && s12Pv.restoredQty === 143.7,
      `önizleme=${s12PvSingle?.restoredQty}`,
    );
    const s12Res = (await undo.applyUndo(s12TypoId, undefined, { mode: "SINGLE" })).data as { restoredQty: number };
    const s12After = await prisma.roll.findUniqueOrThrow({
      where: { id: s12Parent.id },
      select: { initialQty: true, currentQty: true, status: true },
    });
    check(
      "⭐ ebeveyn kalanı kesim ÖNCESİNE döndü (143,7) — 1834 değil",
      Number(s12After.currentQty) === 143.7 && s12After.status === RollStatus.IN_PRODUCTION,
      `cur=${s12After.currentQty} status=${s12After.status}`,
    );
    check("⭐ initialQty YUKARI ÇEKİLMEDİ (477 kaldı)", Number(s12After.initialQty) === 477, `init=${s12After.initialQty}`);
    check(
      "⭐ önizleme = uygulama = DB (143,7)",
      s12Res.restoredQty === 143.7 && s12PvSingle?.restoredQty === s12Res.restoredQty,
      `uygulama=${s12Res.restoredQty}`,
    );
    const s12Vars = await prisma.rollVariance.findMany({
      where: { rollId: s12Parent.id, kind: RollVarianceKind.OVERAGE },
      select: { id: true, reversedAt: true, source: true },
    });
    check(
      "⭐ o kesimin TAMBUR_OVERCUT keşfi reversedAt ile damgalandı (silinmedi), başka OVERAGE doğmadı",
      s12Vars.length === 1 && s12Vars[0]?.id === s12Discovery?.id && s12Vars[0]?.reversedAt !== null,
      s12Vars.map((v) => `${v.source}:${v.reversedAt ? "ters" : "canlı"}`).join(",") || "satır yok",
    );
    // Düzeltilmiş kesim yeniden yapılabilir ve aşım yoksa yeni keşif doğmaz.
    const s12Fix = await tambur.cutOpenFabric(s12Parent.id, { lengthMeters: 143.6, status: "WAREHOUSE" });
    rollIds.push((s12Fix.data as { childRoll: { id: string } }).childRoll.id);
    const s12Re = await prisma.roll.findUniqueOrThrow({ where: { id: s12Parent.id }, select: { currentQty: true } });
    check("doğru kesim (143,6) sonrası gerçek kalan 0,1 m", Number(s12Re.currentQty) === 0.1, `cur=${s12Re.currentQty}`);

    // ── §13 ⭐ ARŞİV DALLARI: SINGLE_RESTORE ve SINGLE (kayıt düzeltmesi) aşımı tersler ──
    console.log("\n── §13 ⭐ Arşivdeki kaynakta aşımlı parçanın geri alması ──");
    // (a) SINGLE_RESTORE: 100 m → 60 kes (kalan 40) → 100 kes (aşım 60) → kapat → aşımlı parçayı canlandır.
    const s13a = await buildCutSession("S13A", 100, [60, 100]);
    await tambur.finalizeWarehouseCut(s13a.parentId, { remainingAction: "discard" }, undefined, null);
    const s13aPv = await pv(s13a.childIds[1]!, { mode: "SINGLE_RESTORE" });
    await undo.applyUndo(s13a.childIds[1]!, undefined, { mode: "SINGLE_RESTORE" });
    const s13aParent = await prisma.roll.findUniqueOrThrow({
      where: { id: s13a.parentId },
      select: { currentQty: true, initialQty: true, status: true },
    });
    const s13aOver = await prisma.rollVariance.findMany({
      where: { rollId: s13a.parentId, kind: RollVarianceKind.OVERAGE },
      select: { reversedAt: true, sourceRollId: true },
    });
    check(
      "⭐ SINGLE_RESTORE: kaynak kesim ÖNCESİ kalanla (40) dirildi, initialQty 100 kaldı",
      Number(s13aParent.currentQty) === 40 && Number(s13aParent.initialQty) === 100 && s13aParent.status === RollStatus.WAREHOUSE,
      `cur=${s13aParent.currentQty} init=${s13aParent.initialQty} status=${s13aParent.status}`,
    );
    const s13aPvQty = s13aPv.options.find((o) => o.mode === "SINGLE_RESTORE")?.restoredQty;
    check("SINGLE_RESTORE önizlemesi aynı sayıyı söyledi (40)", s13aPvQty === 40, `önizleme=${s13aPvQty}`);
    check(
      "⭐ SINGLE_RESTORE: aşımlı parçanın keşfi terslendi, canlı OVERAGE kalmadı",
      s13aOver.length === 1 && s13aOver[0]?.reversedAt !== null && s13aOver[0]?.sourceRollId === s13a.childIds[1],
      s13aOver.map((v) => (v.reversedAt ? "ters" : "canlı")).join(",") || "satır yok",
    );
    // (b) SINGLE (arşiv, kayıt düzeltmesi): kayıt düzeltmesi yalnız kesim ÖNCESİ kalan kadar.
    const s13b = await buildCutSession("S13B", 100, [60, 100]);
    await tambur.finalizeWarehouseCut(s13b.parentId, { remainingAction: "discard" }, undefined, null);
    await undo.applyUndo(s13b.childIds[1]!, undefined, { mode: "SINGLE" });
    const s13bCorr = await prisma.rollVariance.findMany({
      where: { rollId: s13b.childIds[1]!, source: "TAMBUR_UNDO_SINGLE" },
      select: { qty: true },
    });
    const s13bOver = await prisma.rollVariance.findMany({
      where: { rollId: s13b.parentId, kind: RollVarianceKind.OVERAGE },
      select: { reversedAt: true },
    });
    check(
      "⭐ arşiv-SINGLE: kayıt düzeltmesi 40 (100 değil) ve aşım keşfi terslendi",
      s13bCorr.length === 1 && Number(s13bCorr[0]?.qty) === 40 && s13bOver.length === 1 && s13bOver[0]?.reversedAt !== null,
      `düzeltme=${s13bCorr.map((v) => v.qty).join(",")} keşif=${s13bOver.map((v) => (v.reversedAt ? "ters" : "canlı")).join(",")}`,
    );
    // Arşiv-SINGLE sonrası FULL: kaynak 100 ile dirilir (60 canlı + 40 düzeltme), bump yok.
    await undo.applyUndo(s13b.parentId, undefined, { mode: "FULL", reason: "test — §13b FULL", permissions: ADMIN });
    const s13bParent = await prisma.roll.findUniqueOrThrow({
      where: { id: s13b.parentId },
      select: { currentQty: true, initialQty: true },
    });
    check(
      "arşiv-SINGLE → FULL: kaynak 100/100 (aşım iki kez sayılmadı)",
      Number(s13bParent.currentQty) === 100 && Number(s13bParent.initialQty) === 100,
      `cur=${s13bParent.currentQty} init=${s13bParent.initialQty}`,
    );
  } finally {
    if (rollIds.length) {
      const all = await prisma.roll.findMany({
        where: { OR: [{ id: { in: rollIds } }, { parentRollId: { in: rollIds } }] },
        select: { id: true },
      });
      const ids = all.map((r) => r.id);
      // Defter satırı sapma satırına `onDelete: Restrict` ile bağlı (sapma =
      // SEBEP, hareket = onun depo etkisi): kesim/kapanış artık varyansa bağlı
      // satır yazdığı için hareketler sapmadan ÖNCE silinmeli.
      await prisma.warehouseMovement.deleteMany({ where: { rollId: { in: ids } } });
      await prisma.rollVariance.deleteMany({ where: { rollId: { in: ids } } });
      await prisma.rollOperation.deleteMany({ where: { rollId: { in: ids } } });
      await prisma.rollMovement.deleteMany({ where: { rollId: { in: ids } } });
      await prisma.roll.deleteMany({ where: { parentRollId: { in: ids } } });
      await prisma.roll.deleteMany({ where: { id: { in: ids } } });
    }
    if (s11StepId) await prisma.workOrderStep.deleteMany({ where: { id: s11StepId } });
    if (s11WoId) {
      await prisma.travelerCard.deleteMany({ where: { workOrderId: s11WoId } });
      await prisma.workOrder.deleteMany({ where: { id: s11WoId } });
    }
    if (s11StationId) await prisma.station.deleteMany({ where: { id: s11StationId } });
    if (itemId) await prisma.item.deleteMany({ where: { id: itemId } });
    console.log(`\n=== Sonuç: ${pass} geçti, ${fail} başarısız ===`);
    await prisma.$disconnect();
    await pool.end();
  }
}

main().then(
  () => { process.exitCode = fail > 0 ? 1 : 0; },
  (e) => {
    console.error(e);
    process.exitCode = 1;
  },
);

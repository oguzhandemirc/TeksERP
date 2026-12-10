// =============================================================================
// GERİYE DOLDURMA — Roll.exitQualityGrade + Roll.exitWidth (2026-12-07; Adnan kurulumundan taşındı)
// Çalıştır: npx tsx scripts/backfill_roll_exit_quality.ts                                 (DRY-RUN)
//           npx tsx scripts/backfill_roll_exit_quality.ts --apply --onay=<N> --hedef=<db>  (YAZAR)
//   Pakette: node dist/tools/backfill_roll_exit_quality.cjs … (aynı argümanlar)
// KAPI: `--apply` iki teyit ister — `--onay=<N>` (N = kuru koşumdaki TOPLAM, birebir) ve
// `--hedef=<db-adı>` (DATABASE_URL'den çözülen adla birebir); biri tutmazsa yazma YOK.
// Hedef üretim adı taşıyorsa (`YAZILMASI_YASAK_DB`) yazım çekirdeği ayrıca `BEKCI_PROD_ONAY=1` ister.
// `--liste`: kuru koşumda örnek yerine etkilenecek HER kaydı basar.
// =============================================================================
// Migration `20261207130958_roll_exit_quality_width` iki kolonu BOŞ ekler; yeni kod onları
// yalnız BUNDAN SONRA çıkan toplarda doldurur. Bu betik eski çıkan topları doldurur ki top
// ayrıntısındaki "çıkışta" kalite/en eski toplarda da görünsün. Koşmazsa hiçbir şey bozulmaz:
// gösterim kolon boşken satırı basmaz.
//
// KAYNAK + KAPSAM + YAZIM: `scripts/lib/roll-exit-backfill.ts` başlığı.
// ⚠️ KAYNAK ② (künye yok → topun BUGÜNKÜ kalitesi/eni) çıkıştan sonra düzeltilmiş açık iş emri
// topunda düzeltilmiş değeri dondurur — gerçek çıkış değerinin izi yoktur (audit karar kaynağı değil).
//
// ⚠️ DRY-RUN VARSAYILAN (kök CLAUDE.md). Kurulumda KOŞMAZ — yayın günü elle adımı:
// kuru → çıktı saklanır → kullanıcı onayı → --apply → ikinci kuru koşum TOPLAM 0.
// İdempotent: yalnız kolonu boş satırlara yazar; tekrar koşmak güvenlidir.
// =============================================================================
import prisma, { pool } from "../src/lib/prisma";
import { izDustuUyarisi, onarimIziYaz } from "./lib/onarim-izi";
import { hedefDbAdi } from "./lib/hedef-db-kapisi";
import { kosumKomutu } from "./lib/kosum-komutu";
import { exitBackfillWhere, runExitBackfill, type ExitFill } from "./lib/roll-exit-backfill";

const argv = process.argv.slice(2);
const APPLY = argv.includes("--apply");
const LISTE = argv.includes("--liste");
const ONAY = Number((argv.find((a) => a.startsWith("--onay=")) ?? "").split("=")[1] ?? NaN);
const HEDEF = (argv.find((a) => a.startsWith("--hedef=")) ?? "").split("=")[1] ?? "";
const AD = "backfill_roll_exit_quality";

function satir(f: ExitFill): string {
  const kalite = f.exitQualityGrade === "" ? "(kalitesiz=1.K)" : f.exitQualityGrade;
  const kaynak = f.source === "KUNYE" ? "kapanış künyesi" : "topun bugünkü değeri";
  return `  ${(f.barcode ?? "(barkodsuz)").padEnd(18)} kalite=${kalite}  en=${f.exitWidth ?? "—"}  [${kaynak}]`;
}

async function main(): Promise<void> {
  const db = hedefDbAdi();
  console.log(`HEDEF VERİTABANI: ${db}`);
  console.log(APPLY ? "▶ UYGULAMA MODU (yazacak)" : "▶ KURU ANLATIM (hiçbir şey yazılmaz)");
  const t0 = Date.now();
  const total = await prisma.roll.count({ where: exitBackfillWhere() });
  console.log(`Aday (üretimden çıkmış, çıkış kolonu boş top): ${total}`);

  if (!APPLY) {
    const res = await runExitBackfill(prisma, { apply: false, sampleSize: LISTE ? Number.MAX_SAFE_INTEGER : 50 });
    console.log(`\n=== Etkilenecek kayıtlar ${LISTE ? "(tamamı)" : "(ilk 50)"} ===`);
    for (const f of res.samples) console.log(satir(f));
    if (!LISTE && res.planned > res.samples.length) console.log(`  … ve ${res.planned - res.samples.length} kayıt daha (hepsi için --liste)`);
    console.log(`\n  TOPLAM: ${res.planned}  (künyeden ${res.bySource.KUNYE} · topun bugünkü değerinden ${res.bySource.TOP})  · ${Date.now() - t0} ms`);
    console.log(`\n  → Uygulamak için (kullanıcı onayıyla, HEDEF adı birebir; onay = TOPLAM):\n    ${kosumKomutu(AD)} --apply --onay=${res.planned} --hedef=${db}\n`);
    return;
  }
  if (!HEDEF || HEDEF !== db) { console.error(`❌ --hedef=${HEDEF || "(yok)"} ≠ çözülen veritabanı "${db}". Yazma YOK.`); process.exitCode = 1; return; }
  if (!Number.isFinite(ONAY) || ONAY !== total) { console.error(`❌ ONAY UYUŞMUYOR: aday ${total}, --onay=${ONAY}. Yazma YOK (önce kuru koşum).`); process.exitCode = 1; return; }

  const res = await runExitBackfill(prisma, { apply: true, sampleSize: 0, onBatch: (n) => console.log(`  … ${n}/${total}`) });
  const ms = Date.now() - t0;
  console.log(`\n  ✅ ${res.written} top yazıldı (${res.planned - res.written} atlandı — arada dolmuş) · künyeden ${res.bySource.KUNYE} · bugünkü değerden ${res.bySource.TOP} · ${ms} ms`);
  console.log(`  Doğrulama: aynı komutu argümansız koşun — TOPLAM 0 olmalı.\n`);

  const SCRIPT = `scripts/${AD}.ts`;
  const izYazildi = await onarimIziYaz({
    script: SCRIPT,
    action: "ROLL_EXIT_QUALITY_BACKFILL",
    tableName: "ROLL",
    hamSql: true,
    olcum: { guncellenen: res.written, planlanan: res.planned, atlanan: res.planned - res.written, kaynak: res.bySource, sureMs: ms },
  });
  if (!izYazildi) {
    console.error(izDustuUyarisi(SCRIPT, true));
    process.exitCode = 1;
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
    await pool.end();
  });

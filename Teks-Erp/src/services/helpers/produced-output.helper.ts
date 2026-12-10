// =============================================================================
// İŞ EMRİ ÜRETİM ÇIKTISI KÜMESİ — TEK KAYNAK
// =============================================================================
// Liste ÇIKAN metriği, detay "Üretilen Nihai Toplar" ve kapanış künyesi AYNI
// kümeyi sorar; künye bu tanımı dondurur, canlı başlık bugün okur — ikisi
// ancak aynı yüklemden doğarsa "kapanışta ↔ bugün" farkı gerçek farktır.
// =============================================================================
import { Prisma, RollEntrySource, RollStatus } from "@prisma/client";

/** (b) dalının nihai-ürün statüleri — çıkış kolonu geri doldurma betiği de bunu okur. */
export const PRODUCED_FINAL_STATUSES: readonly RollStatus[] = [
  RollStatus.WAREHOUSE,
  RollStatus.A1_STOCK,
  RollStatus.SCRAP,
  RollStatus.SHIPPED,
  RollStatus.AT_KARTELA,
  RollStatus.KARTELA_CONSUMED,
];

/** b) dalı — çocuğa bölünmeden nihai statüye ulaşmış SPLIT-olmayan çıktı. */
const FINALIZED_OUTPUT_BRANCH: Prisma.RollWhereInput = {
  entrySource: { not: RollEntrySource.TAMBUR_SPLIT },
  status: { in: [...PRODUCED_FINAL_STATUSES] },
};

/**
 * a) dışlamasının PRISMA İKİZİ — parent'a uygulanır: "aynı WO'nun Tambur
 * kesiminden doğmuş parent". Bellek ikizi `isSameWoSplitParent`; ikisini
 * `test_produced_output_resolve` kilitler.
 */
function sameWoSplitParentWhere(stepIds: string[]): Prisma.RollWhereInput {
  return { entrySource: RollEntrySource.TAMBUR_SPLIT, producedInStepId: { in: stepIds } };
}

/**
 * WO ÜRETİM ÇIKTISI küme tanımı — liste (withProductionMeters) ve detay
 * (producedRolls) AYNI kümeyi kullanır (drift = iki ekranda farklı sayı).
 *
 * 2026-07-27 düzeltmesi: eski tanım `parent.entrySource=SUBCONTRACTOR_RETURN`
 * şartıyla YALNIZ fason-dönüşü açık kumaştan kesilen çocukları sayıyordu —
 * fasonsuz rota (stok top → KK1→KK2→Tambur) ve Tambur'suz biten rota
 * ("her rotanın son adımı final üretir": Kurşun/fason finalize) ÇIKAN=0
 * görünüyordu. Yeni küme iki daldan oluşur:
 *   a) Tambur birinci-nesil çocukları (entrySource=TAMBUR_SPLIT, bu WO'nun
 *      adımında doğmuş). AYNI WO içi re-cut torunları çift sayım nedeniyle
 *      hariç; ama BAŞKA WO'nun deposundan tüketilen TAMBUR_SPLIT parent'ın
 *      çocukları meşru çıktıdır (parent.producedInStepId kapsam şartı).
 *      Snapshot: sonradan TAMBUR_CONSUMED/CANCELLED olan çocuk listede kalır
 *      (detay rozet basar).
 *   b) Çocuğa bölünmeden nihai-ürün statüsüne ulaşan finalize çıktıları —
 *      rota Kurşun/QC2 veya fasonla bitti. Ara-tüketilenler
 *      (TAMBUR_CONSUMED/SUBCONTRACTOR_CONSUMED) ve canlı üretim bu dala giremez.
 *
 * Bildirimsel TANIM ve bekçi referansıdır; servisler `resolveProducedOutputWhere`
 * ile sorar (parent JOIN'i hacimde tam tarama planına düşüyordu, 2026-11-07).
 */
export function producedOutputWhere(stepIds: string[]): Prisma.RollWhereInput {
  return {
    producedInStepId: { in: stepIds },
    OR: [
      { entrySource: RollEntrySource.TAMBUR_SPLIT, NOT: { parent: sameWoSplitParentWhere(stepIds) } },
      FINALIZED_OUTPUT_BRANCH,
    ],
  };
}

/**
 * a) dışlamasının BELLEK İKİZİ. `producedInStepId` NULL olan SPLIT parent da
 * dışlar: SQL `NOT (… AND NULL IN (…))` NULL'a düşüp satırı eler; bayt-eşitlik
 * için aynen korunur.
 */
export function isSameWoSplitParent(
  parent: { entrySource: RollEntrySource; producedInStepId: string | null },
  stepSet: ReadonlySet<string>,
): boolean {
  return (
    parent.entrySource === RollEntrySource.TAMBUR_SPLIT &&
    (parent.producedInStepId === null || stepSet.has(parent.producedInStepId))
  );
}

type RollReader = { roll: Pick<Prisma.TransactionClient["roll"], "findMany"> };

/**
 * Üretim çıktısı kümesini `{ id: { in } }` olarak ÇÖZER — tüketicilerin TEK girişi.
 * `producedOutputWhere` doğrudan sorguda parent'ı LEFT JOIN'ler; liste hacminde
 * planlayıcı `rolls`u baştan sona tarayıp hash'liyordu (tablo boyuyla doğrusal).
 * Burada adaylar `producedInStepId` index'inden, parent'lar PK'dan okunur.
 */
export async function resolveProducedOutputWhere(
  db: RollReader,
  stepIds: string[],
): Promise<Prisma.RollWhereInput> {
  return resolveProducedOutputByWorkOrder(db, [stepIds]);
}

/**
 * Birden çok iş emrinin çıktı kümelerinin BİRLEŞİMİ — her grup BİR iş emrinin adımlarıdır.
 * a) dışlaması çocuğun KENDİ iş emri grubuna göre yapılır: liste sayfasındaki bütün adımlar
 * tek kümeye verilirse ebeveyni aynı sayfadaki BAŞKA iş emrinde doğmuş re-cut çocuğu düşer
 * ve iş emrinin çıkanı sayfa boyuna göre değişir (Adnan 2026-12-04). Tek grup = tanımın kendisi.
 */
export async function resolveProducedOutputByWorkOrder(
  db: RollReader,
  stepGroups: readonly (readonly string[])[],
): Promise<Prisma.RollWhereInput> {
  const groupOfStep = new Map<string, ReadonlySet<string>>();
  for (const g of stepGroups) {
    const set = new Set(g);
    for (const s of g) groupOfStep.set(s, set);
  }
  const stepIds = [...groupOfStep.keys()];
  if (stepIds.length === 0) return { id: { in: [] } };
  const candidates = await db.roll.findMany({
    where: {
      producedInStepId: { in: stepIds },
      OR: [{ entrySource: RollEntrySource.TAMBUR_SPLIT }, FINALIZED_OUTPUT_BRANCH],
    },
    select: { id: true, entrySource: true, parentRollId: true, producedInStepId: true },
  });
  const parentIds = [
    ...new Set(
      candidates
        .filter((c) => c.entrySource === RollEntrySource.TAMBUR_SPLIT && c.parentRollId !== null)
        .map((c) => c.parentRollId as string),
    ),
  ];
  const parents =
    parentIds.length === 0
      ? []
      : await db.roll.findMany({
          where: { id: { in: parentIds } },
          select: { id: true, entrySource: true, producedInStepId: true },
        });
  const parentById = new Map(parents.map((p) => [p.id, p]));
  const ids = candidates
    .filter((c) => {
      if (c.entrySource !== RollEntrySource.TAMBUR_SPLIT || c.parentRollId === null) return true;
      const parent = parentById.get(c.parentRollId);
      const ownGroup = c.producedInStepId ? groupOfStep.get(c.producedInStepId) : undefined;
      return !(parent && ownGroup && isSameWoSplitParent(parent, ownGroup));
    })
    .map((c) => c.id);
  return { id: { in: ids } };
}

/**
 * "Fire DEĞİL" süzgeci. Postgres `NOT IN` NULL-hostile: null kalite sağlam üretim sayılır;
 * katalogda fire kodu yoksa süzgeç HİÇ yazılmaz (`notIn: []` üretme).
 */
export function notFireGradeWhere(fireCodes: readonly string[]): Prisma.RollWhereInput[] {
  return fireCodes.length ? [{ OR: [{ qualityGrade: null }, { qualityGrade: { notIn: [...fireCodes] } }] }] : [];
}

type SummaryReader = { roll: Pick<Prisma.TransactionClient["roll"], "aggregate" | "findMany"> };

/**
 * Süzülmüş iş emri KÜMESİNİN fire hariç çıkan metresi + top adedi (liste altı özeti) —
 * iş emri BAŞINA kümenin toplamı: a) dışlaması çocuğun KENDİ iş emrine göre yapılır
 * (`isSameWoSplitParent` ile aynı karar: ebeveyn adımsızsa ya da aynı iş emrinde doğduysa düşer).
 * Kapsam kimlik listesi değil iş emri where'inin İLİŞKİ süzgeci: süzgeçsiz listede binlerce
 * adım/top kimliği parametre sınırına takılmasın. Bekçi: test_list_summary §1.
 */
export async function summarizeProducedOutput(
  db: SummaryReader,
  woWhere: Prisma.WorkOrderWhereInput,
  fireCodes: readonly string[],
): Promise<{ meters: Prisma.Decimal; rolls: number }> {
  const inScope: Prisma.RollWhereInput = { producedInStep: { is: { workOrder: { is: woWhere } } } };
  const sound = notFireGradeWhere(fireCodes);
  const [base, splitOfSplit] = await Promise.all([
    // Kesin sayılanlar: b) dalı + ebeveyni SPLIT olmayan a) çocukları.
    db.roll.aggregate({
      where: {
        AND: [
          inScope,
          ...sound,
          {
            OR: [
              FINALIZED_OUTPUT_BRANCH,
              { entrySource: RollEntrySource.TAMBUR_SPLIT, parentRollId: null },
              { entrySource: RollEntrySource.TAMBUR_SPLIT, parent: { is: { entrySource: { not: RollEntrySource.TAMBUR_SPLIT } } } },
            ],
          },
        ],
      },
      _sum: { initialQty: true },
      _count: { _all: true },
    }),
    // Ebeveyni de SPLIT olan çocuklar (re-cut; küçük küme): karar iş emri karşılaştırmasıyla.
    db.roll.findMany({
      where: {
        AND: [inScope, ...sound, { entrySource: RollEntrySource.TAMBUR_SPLIT, parent: { is: { entrySource: RollEntrySource.TAMBUR_SPLIT } } }],
      },
      select: {
        initialQty: true,
        producedInStep: { select: { workOrderId: true } },
        parent: { select: { producedInStepId: true, producedInStep: { select: { workOrderId: true } } } },
      },
    }),
  ]);
  let meters = base._sum.initialQty ?? new Prisma.Decimal(0);
  let rolls = base._count._all;
  for (const r of splitOfSplit) {
    const parentWo = r.parent?.producedInStepId ? r.parent.producedInStep?.workOrderId : null;
    if (!parentWo || parentWo === r.producedInStep?.workOrderId) continue;
    meters = meters.plus(r.initialQty);
    rolls += 1;
  }
  return { meters, rolls };
}

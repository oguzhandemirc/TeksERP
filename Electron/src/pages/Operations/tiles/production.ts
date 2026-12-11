// Üretim karoları (menü kökü Üretim, `/production`; sıra = hub sırası). Fason karolarının ikisi `warehouse.ts`te.
import { Factory, FilePlus2, Gauge, ListTree, History, Ruler, Share2, SwatchBook, Spool, AlertOctagon, MonitorPlay, Siren, Layers, CalendarClock, Calculator, Truck, Cylinder, Scale, PackageCheck, Award, Hourglass } from "lucide-react";
import { isKursunPlanningVisible, isMeterDeviationsVisible, isWorkOrdersVisible } from "../production-regime";
import { isWeavingOrdersVisible } from "../WeavingOrders/weaving-regime";
import { isMachineStopsVisible, machineStopsTitle } from "../MachineStops/stop-regime";
import { isWeavingFloorVisible } from "../WeavingFloor/floor-regime";
import { isLoomAlarmsVisible } from "../LoomAlarms/alarm-regime";
import { isBeamForecastVisible, isDenierReportVisible, isWarpBeamsVisible, isWarperScorecardVisible } from "../WarpBeams/warp-beam-regime";
import { IS_EMRI_UST, TERIM, TERIM_AD } from "@/lib/terim";
import { flagOffHint, flagSettingTrail } from "@/lib/flag-setting-path";
import { isBeamBodiesVisible } from "@/pages/BeamBodies/beam-body-regime";
import type { OperationsTile } from "../tile-config";

export const productionTiles: OperationsTile[] = [
  {
    // Tek iş emri (D4, 2026-12-11): devere · dokuma · terbiye ve Ana iş emirleri tek listede. İzin route ile birebir
    // (okuma üçlüsünden biri); modül kapısı İş Emirleri ile aynı yüklem (dokuma/devere üretime bağımlı).
    key: "is-emirleri",
    title: IS_EMRI_UST.genel.cogul,
    get description() { return `Devere, ${TERIM.dokumaIsEmri.cogulKucuk} ve ${TERIM.terbiyeIsEmri.cogulKucuk} tek listede; ${IS_EMRI_UST.ana.cumleBasi.ilgi} aşamaları satırında (${IS_EMRI_UST.genel.tekilKucuk}, ${IS_EMRI_UST.ana.tekilKucuk}, zincir)`; },
    icon: ListTree,
    to: "/is-emirleri",
    group: "production",
    permissionAny: ["workorder:read", "weavingorder:read", "warpbeam:read"],
    visibleWhen: isWorkOrdersVisible,
    offHint: flagOffHint("productionEnabled"),
  },
  {
    // Tek giriş "İş emri oluştur" (D5): Nereden → Nereye; tek aşama bugünkü uçlara, zincir Ana iş emrine. Ayrı
    // Terbiye/Dokuma oluştur karoları buraya toplandı (adresleri yaşar; bu sayfadan ve kendi listelerinden açılır).
    key: "is-emri-olustur",
    title: `${IS_EMRI_UST.genel.cumleBasi.yalin} oluştur`,
    description: "Devere, dokuma ya da terbiye — ya da dokumadan tambura zincir — tek sayfadan",
    icon: FilePlus2,
    to: "/is-emirleri/yeni",
    group: "production",
    permissionAny: ["workorder:write", "weavingorder:write", "warpbeam:write"],
    visibleWhen: isWorkOrdersVisible,
    offHint: flagOffHint("productionEnabled"),
  },
  {
    key: "work-orders",
    get title() { return TERIM.terbiyeIsEmri.cogul; },
    description: "Üretim partileri ve rota ilerleyişi",
    icon: Factory,
    to: "/operations/work-orders",
    // Tek İş Emirleri listesinde sekme olarak bulunur; menü/bölüm karosu yok, palet kalır (2026-12-12 kullanıcı kararı).
    paletteOnly: true,
    group: "production",
    permission: "workorder:read",
    // ÜRETİM MODÜLÜ (2026-09-03): backend `workorder.routes` zaten
    // `requireProductionEnabled` taşıyordu; karo bayraksızdı → modül kapalı bir
    // kurulumda kart görünür, tıklayınca 403. Yüklem SAF modülden DOĞRUDAN
    // geçirilir (sarmalayan ok fonksiyonu YAZILMAZ — palet kimlik testi).
    visibleWhen: isWorkOrdersVisible,
    offHint: flagOffHint("productionEnabled"),
  },
  {
    key: "work-order-events",
    get title() { return `${TERIM.terbiyeIsEmri.tekil} Hareketleri`; },
    get description() { return `${TERIM.terbiyeIsEmri.cumleBasi.yalin} no ya da top barkoduyla bütün hareketler`; },
    icon: History,
    to: "/operations/work-order-events",
    group: "production",
    permission: "workorder:read",
    // İş emirleriyle aynı modül kapısı — üretim kapalı kurulumda karo çizilmez.
    visibleWhen: isWorkOrdersVisible,
    offHint: flagOffHint("productionEnabled"),
  },
  {
    // DOKUMA İŞİ (2026-09-13, ekran dilimi): backend `weaving-order.routes`
    // `requireDokumaEnabled` taşır; karo aynı bayrağa bağlı — referans profilde
    // KAPALI, karo çizilmez. Yüklem SAF modülden DOĞRUDAN geçirilir (palet
    // kimlik testi `toBe`).
    key: "weaving-orders",
    title: TERIM.dokumaIsEmri.cogul,
    description: "Ne dokunacak, ne kadar, kimde — dokuma iş emri planlama; koşum ve top indirme tabletten",
    icon: Spool,
    to: "/operations/weaving-orders",
    // Tek İş Emirleri listesinde sekme olarak bulunur; menü/bölüm karosu yok, palet kalır (2026-12-12 kullanıcı kararı).
    paletteOnly: true,
    group: "production",
    permission: "weavingorder:read",
    visibleWhen: isWeavingOrdersVisible,
    offHint: flagOffHint("dokumaEnabled"),
  },
  {
    // TEZGÂH YÜKÜ (SY-3 L2): salt okuma; backend `/api/weaving-orders/loom-load` `requireDokumaEnabled` +
    // `weavingorder:read` — karo dokuma işleriyle aynı yüklem ve izin (route `ProtectedRoute` ile birebir).
    key: "loom-load",
    title: "Tezgâh Yükü",
    description: "Hangi tezgâh ne zamana kadar dolu: iş sırası, kalan metre, tahmini süre, boşalma zamanı",
    icon: CalendarClock,
    to: "/operations/loom-load",
    group: "production",
    permission: "weavingorder:read",
    visibleWhen: isWeavingOrdersVisible,
    offHint: flagOffHint("dokumaEnabled"),
  },
  {
    // TEZGAH / MAKİNE DURUŞLARI (2026-09-14 Faz 1b; D4-A3 rejim): backend `requireMachineStopRegime`
    // (dokuma ∨ üretim ∧ `uretim.makineDurusTakibi`); karo aynı rejim alanına bağlı. İki izinden BİRİ açar
    // (route `requireAnyPermission` ile birebir); eylemler ekran içinde izinle. Dokumasız rejimde ad "Makine Duruşları".
    key: "machine-stops",
    title: "Tezgah Duruşları",
    titleWhen: machineStopsTitle,
    description: "Sebep bekleyen duruşlar, sebep atama ve yeniden sınıflandırma, elle duruş girişi",
    icon: AlertOctagon,
    to: "/operations/machine-stops",
    group: "production",
    permissionAny: ["loom:manual-entry", "loom:classify"],
    visibleWhen: isMachineStopsVisible,
    offHint: `${flagOffHint("dokumaEnabled")} · ya da ${flagSettingTrail("machineStopTrackingEnabled")}`,
  },
  {
    // TEZGAH SALONU (canlı ekran): backend `/api/loom-floor` `requireTezgahEnabled` +
    // `loom:live-view`; karo aynı bayrak ve izinle (route `ProtectedRoute` ile birebir).
    key: "weaving-floor",
    title: "Tezgah Salonu",
    description: "Holdeki tezgahlar canlı: çalışan, duran, hedef süreyi aşan duruşlar; tam ekran / TV kipi",
    icon: MonitorPlay,
    to: "/operations/weaving-floor",
    group: "production",
    permission: "loom:live-view",
    visibleWhen: isWeavingFloorVisible,
    offHint: flagOffHint("tezgahEnabled"),
  },
  {
    // TEZGAH ALARMLARI: backend `/api/loom-alarms` `requireTezgahEnabled` + alarm bayrağı +
    // `loom:alarm-view`; karo modül bayrağı ve izinle (route `ProtectedRoute` ile birebir).
    key: "loom-alarms", title: TERIM_AD.tezgahAlarmlari, icon: Siren, to: "/operations/loom-alarms", group: "production",
    description: "Hedef süreyi aşan duruşlar: üstlen, sustur, not düş; aktif ve geçmiş alarmlar",
    permission: "loom:alarm-view", visibleWhen: isLoomAlarmsVisible, offHint: flagOffHint("tezgahEnabled"),
  },
  {
    // FASON DEVERE SİPARİŞLERİ (D6a): `/api/warping-orders` `requireDevereEnabled` + `warping-order:read`; karo aynı
    // bayrak ve izinle (route `ProtectedRoute` ile birebir). Devere ETKİN değeri iplik zincirini zaten taşır.
    key: "fason-devere",
    title: "Fason Devere Siparişleri",
    description: "Devereciye çözgü işi ver, iplik planı ve sevki; levent kabulü, kusurlu levent reddi, devere faturası (devere, fason çözgü, devereci, iplik sevki, irsaliye, ret, fatura)",
    icon: Truck,
    to: "/operations/fason-devere",
    group: "production",
    permission: "warping-order:read",
    visibleWhen: isWarpBeamsVisible,
    offHint: flagOffHint("devereEnabled"),
  },
  {
    // DEVERE DÖNÜŞ KABULLERİ (devere ek E2): `/api/warping-receive-docs` `requireDevereEnabled` + `warping-order:read`;
    // karo Fason Devere Siparişleri ile AYNI bayrak ve izin (route `ProtectedRoute` ile birebir).
    key: "devere-donus",
    title: "Devere Dönüş Kabulleri",
    description: "Devereciden dönen leventleri tek irsaliyeyle kabul et — birden çok sipariş tek belgede; irsaliye no ile ara (devere dönüşü, levent kabulü, irsaliye, kabul belgesi, gövde okut)",
    icon: PackageCheck,
    to: "/operations/devere-donus",
    group: "production",
    permission: "warping-order:read",
    visibleWhen: isWarpBeamsVisible,
    offHint: flagOffHint("devereEnabled"),
  },
  {
    // ÇÖZGÜ HESABI (fason devere D3): `/api/warp-plan` `requireDevereEnabled` + `warpspec:read`; karo aynı
    // bayrak ve izinle (route `ProtectedRoute` ile birebir). Yüklem Leventler karosuyla AYNI nesne (devere).
    key: "cozgu-hesabi",
    title: "Çözgü Hesabı",
    description: "Kaç levent için kaç kg iplik gider; eldeki iplik kaç metre çözgüye yeter; dokunacak kumaşa devere önerisi (devere, çözgü, iplik ihtiyacı, çözgü ihtiyacı)",
    icon: Calculator,
    to: "/operations/cozgu-hesabi",
    group: "production",
    permission: "warpspec:read",
    visibleWhen: isWarpBeamsVisible,
    offHint: flagOffHint("devereEnabled"),
  },
  {
    // LEVENT GÖVDELERİ (devere ek B4) — Tanımlar karosuyla AYNI yol/izin/yüklem; burada Devere / Çözgü grubuna düşer.
    key: "beam-bodies",
    title: "Levent Gövdeleri",
    description: "Boş gövde nerede, kimin, dolu mu boş mu; QR etiket, sahibine iade (levent gövdesi, boş levent, gövde iade)",
    icon: Cylinder,
    to: "/definitions/beam-bodies",
    group: "production",
    permission: "beam-body:read",
    visibleWhen: isBeamBodiesVisible,
    offHint: flagOffHint("devereBeamBodyMode"),
  },
  {
    // LEVENTLER (2026-09-14, devere Faz 1b): backend `warp-beam.routes` `requireDevereEnabled`
    // taşır; karo aynı bayrağa bağlı (ETKİN değer: devere → iplik → ticaret). Referans
    // profilde KAPALI, karo çizilmez. Yüklem SAF (palet kimlik testi `toBe`).
    key: "warp-beams",
    title: "Leventler",
    description: "Levent planla, sar (iplik brüt çıkar, dip ayrı döner), hazır levent stoğu (levent, sarım, QR etiket, tezgaha takma)",
    icon: Layers,
    to: "/operations/warp-beams",
    // Tek İş Emirleri listesinde sekme olarak bulunur; menü/bölüm karosu yok, palet kalır (2026-12-12 kullanıcı kararı).
    paletteOnly: true,
    group: "production",
    permission: "warpbeam:read",
    visibleWhen: isWarpBeamsVisible,
    offHint: flagOffHint("devereEnabled"),
  },
  {
    // FASONDAKİ İPLİK (devere D6c): `yarn-at-subcontractor` `requireDevereEnabled` + `requireIplikEnabled` +
    // `warping-order:read`; karo aynı izin, yüklem Leventler ile AYNI nesne (devere ETKİN değeri iplik zincirini taşır).
    key: "fasondaki-iplik",
    title: "Fasondaki İplik",
    description: "Hangi fasoncuda hangi iplikten kaç kg var (devere, fasonda iplik, devreden, iplik bakiyesi)",
    icon: Spool,
    to: "/operations/fasondaki-iplik",
    group: "production",
    permission: "warping-order:read",
    visibleWhen: isWarpBeamsVisible,
    offHint: flagOffHint("devereEnabled"),
  },
  {
    // LEVENT BİTİŞ TAHMİNİ: rapor yaprağı Devere grubunda da durur (karne/denye ile aynı üst yol "Üretim").
    key: "levent-bitis-tahmini",
    title: "Levent Bitiş Tahmini",
    description: "Tezgahtaki leventler ne zaman biter, devereye en geç ne zaman verilmeli (kalan metre, günlük hız, yedek levent)",
    icon: Hourglass,
    to: "/reports/dokuma/levent-bitis-tahmini",
    group: "production",
    permission: "report:production",
    visibleWhen: isBeamForecastVisible,
  },
  {
    // DENYE SAPMASI (devere F2): v2 rapor yaprağı; izin uç/route ile birebir (`warpspec:read`). Rapor kapalıyken
    // soluk karo anlamsız (sebep bayrak değil) — offHint yok, gizlenir.
    key: "denye-sapma",
    title: "Denye Sapması",
    description: "Tartılan devere leventleri iplik kartı denyesiyle uyuşuyor mu; öneriyi onayla karta uygula (denye, tartı, nominal kg, iplik kartı)",
    icon: Scale,
    to: "/reports/dokuma/denye-sapma",
    group: "production",
    permission: "warpspec:read",
    visibleWhen: isDenierReportVisible,
  },
  {
    // DEVERECİ KARNESİ (devere-levent S2): v2 rapor yaprağı; izin uç/route ile birebir (`report:production`).
    key: "devereci-karnesi",
    title: "Devereci Karnesi",
    description: "Devereci zamanında getiriyor mu: teslim süresi, fire, ret oranı, denye sapması, çözgü kaynaklı kumaş hatası",
    icon: Award,
    to: "/reports/dokuma/devereci-karnesi",
    group: "production",
    permission: "report:production",
    visibleWhen: isWarperScorecardVisible,
  },
  {
    key: "kartela",
    title: "Kartela Takibi",
    description: "Kartela fason sevkleri ve dönen kartelalar",
    icon: SwatchBook,
    to: "/operations/kartela",
    group: "production",
    permission: "kartela:read",
  },
  {
    // Eski "Kurşun Sırası" + "Kurşun Dağıtım" tek ekranda birleşti (2026-08-05).
    // İkisi de AYNI iş emirlerini gösteriyordu; bayrak yeni açıldığında ikisi
    // birden menüde çıkıyor ve planlamacı aynı işi iki listede arıyordu.
    key: "kursun-dagitim",
    title: TERIM_AD.kursunPlanlama,
    description: "Kurşun sırasını düzenle; dağıtım açıkken fiziksel makinelere dağıt",
    icon: Share2,
    to: "/operations/kursun-dagitim",
    group: "production",
    // Route ile hizalı: kaliteci sırayı yönetir, dağıtımcı makineye verir —
    // ikisi de aynı ekranı kullanır.
    permissionAny: ["quality:write", "workorder:distribute"],
    // ⚠️ İKİ FARKLI BAYRAK, KARIŞTIRMA: ekran hâlâ
    // `production.kursunBypassEnabled`ten BAĞIMSIZ (o bayrak yalnız ekranın
    // İÇİNDEKİ dağıtım kontrollerini açar/kapatır). Buradaki kapı MODÜL
    // anahtarı `production.enabled` — backend ikizi `kursun-bypass.routes`
    // üzerindeki `requireProductionEnabled` (2026-09-03).
    visibleWhen: isKursunPlanningVisible,
    offHint: flagOffHint("productionEnabled"),
  },
  {
    // H4 (2026-10-29): kurşun çıkış metresi sapmaları + ofis onayı. Okuma ve onay aynı izin.
    key: "kursun-sapmalar",
    title: "Metre Sapmaları",
    description: "Kurşun çıkış metresi girişten eşik üstü saptığında: liste, özet, ofis onayı",
    icon: Ruler,
    to: "/operations/kursun-sapmalar",
    group: "production",
    permission: "kursun:meter-approve",
    visibleWhen: isMeterDeviationsVisible,
    offHint: flagOffHint("productionEnabled"),
  },
  {
    // F10 (2026-11-08): firmalar arası açık fason sevkleri, termin/gecikme. İzin route ve backend ile birebir; fason
    // modül bayrağı henüz yok (`planlanan:fason`) ⇒ karo bayraksız.
    key: "fason-kokpiti",
    title: "Fason Kokpiti",
    description: "Fasondaki açık sevkler: termin, gecikme, fasonda kalan metre",
    icon: Gauge,
    to: "/operations/fason-kokpiti",
    group: "production",
    permissionAny: ["subcontractor:read", "workorder:read"],
  },
];

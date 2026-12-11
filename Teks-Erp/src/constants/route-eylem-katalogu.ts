// =============================================================================
// UÇ → İŞ EYLEMİ KATALOĞU (izlenebilirlik B2, 2026-10-25)
// -----------------------------------------------------------------------------
// İşlem görünümünün başlık cümlesi: "Ahmet sevkiyatı onayladı" / reddedilen istekte
// "Ahmet sevkiyatı onaylamaya çalıştı — reddedildi: <neden> (<kod>)". Anahtar biçimi
// `request_traces.routeKey` ile AYNI: "<YÖNTEM> <normalizeKeyPath(mount + route.path)>".
// Katalogda olmayan uç kök kaydın anlatısına düşer (fail-open); kapsama cırcırı B4'te.
// =============================================================================

import { IS_EMRI_UST, TERIM } from "./terim";
export interface UcEylemi {
  /** Başarılı istekte geçmiş zaman: "sevkiyatı onayladı". */
  fiil: string;
  /** Reddedilen istekte: "sevkiyatı onaylamaya çalıştı". */
  deneme: string;
}

const e = (fiil: string, deneme: string): UcEylemi => ({ fiil, deneme });

export const ROUTE_EYLEM_KATALOGU: Readonly<Record<string, UcEylemi>> = {
  // ── Etkili Destek (2026-11-20) — talepler merkezde durur, burada yalnız ayak izi
  "POST /api/etkili-destek/talepler": e("destek talebi açtı", "destek talebi açmaya çalıştı"),
  "POST /api/etkili-destek/talepler/:id/mesajlar": e("destek talebine yanıt yazdı", "destek talebine yanıt yazmaya çalıştı"),
  "POST /api/etkili-destek/talepler/:id/kapat": e("destek talebini kapattı", "destek talebini kapatmaya çalıştı"),
  "POST /api/etkili-destek/talepler/:id/okundu": e("destek talebini okundu işaretledi", "destek talebini okundu işaretlemeye çalıştı"),
  // ── Özel dokuma iş emri şablonları (İE ayrımı 2026-11-23)
  "POST /api/weaving-order-templates": e("özel dokuma şablonu tanımladı", "özel dokuma şablonu tanımlamaya çalıştı"),
  "PATCH /api/weaving-order-templates/:id": e("bir özel dokuma şablonunu düzenledi", "bir özel dokuma şablonunu düzenlemeye çalıştı"),
  "DELETE /api/weaving-order-templates/:id": e("bir özel dokuma şablonunu kaldırdı", "bir özel dokuma şablonunu kaldırmaya çalıştı"),
  // ── K7/K8 Seyitoğlu (2026-11-25) — kumaş/lif türü listeleri + iplik lif bileşimi
  "POST /api/fabric-types": e("kumaş türü ekledi", "kumaş türü eklemeye çalıştı"),
  "PATCH /api/fabric-types/:id": e("bir kumaş türünü düzenledi", "bir kumaş türünü düzenlemeye çalıştı"),
  "POST /api/fiber-types": e("lif türü ekledi", "lif türü eklemeye çalıştı"),
  "PATCH /api/fiber-types/:id": e("bir lif türünü düzenledi", "bir lif türünü düzenlemeye çalıştı"),
  "PUT /api/items/:id/fibers": e("ipliğin lif bileşimini değiştirdi", "ipliğin lif bileşimini değiştirmeye çalıştı"),
  // ── Devere F1 (2026-11-20) — denye önerisini iplik kartına uygular
  "POST /api/warp-specs/denier-deviation/apply": e("denye önerisini iplik kartına uyguladı", "denye önerisini iplik kartına uygulamaya çalıştı"),
  // ── Fason devere D1 (2026-11-17) — hesap ucu, yazmaz
  "POST /api/warp-plan/calculate": e("çözgü hesabı yaptı", "çözgü hesabı yapmaya çalıştı"),
  "POST /api/warp-plan/ends-suggest": e("çözgü tel önerisi aldı", "çözgü tel önerisi almaya çalıştı"),
  // ── Bildirim tercih profilleri (2026-11-15)
  "POST /api/bildirim/tercihler/profiller": e("bildirim seçimini profil olarak kaydetti", "bildirim seçimini profil olarak kaydetmeye çalıştı"),
  "PATCH /api/bildirim/tercihler/profiller/:id": e("kişisel bildirim profilini güncelledi", "kişisel bildirim profilini güncellemeye çalıştı"),
  "DELETE /api/bildirim/tercihler/profiller/:id": e("kişisel bildirim profilini sildi", "kişisel bildirim profilini silmeye çalıştı"),
  "POST /api/bildirim/tercihler/profil-uygula": e("bildirim profilini uyguladı", "bildirim profilini uygulamaya çalıştı"),
  // ── Kişi kartı → Bildirimler (2026-11-19) — yönetici kişi adına tercih yazar
  "PUT /api/bildirim/kullanicilar/:id/tercihler": e("bir kişinin bildirim tercihini değiştirdi", "bir kişinin bildirim tercihini değiştirmeye çalıştı"),
  // ── Patron raporu istek üzerine (V5a, 2026-11-13)
  "POST /api/patron/v1/raporlar": e("patron uygulamasından rapor oluşturdu", "patron uygulamasından rapor oluşturmaya çalıştı"),
  "DELETE /api/patron/v1/raporlar/:id": e("oluşturduğu bir raporu sildi", "oluşturduğu bir raporu silmeye çalıştı"),
  "POST /api/bildirim/cihaz": e("patron telefonunu anlık bildirim için kaydetti", "patron telefonunu anlık bildirim için kaydetmeye çalıştı"),
  "DELETE /api/bildirim/cihaz": e("patron telefonunun anlık bildirim kaydını kaldırdı", "patron telefonunun anlık bildirim kaydını kaldırmaya çalıştı"),
  // ── Tarayıcı girişi bot koruması (V1c, 2026-11-13)
  "PUT /api/admin/turnstile": e("tarayıcı girişi bot korumasını değiştirdi", "tarayıcı girişi bot korumasını değiştirmeye çalıştı"),
  // ── Patron bulutu fabrika seddi (G1, 2026-11-13)
  "PUT /api/patron-bulut/ayarlar": e("yönetim bulutu ayarlarını değiştirdi", "yönetim bulutu ayarlarını değiştirmeye çalıştı"),
  // ── Satır işareti + not (2026-11-13)
  "POST /api/row-marks/lookup": e("satır işaretlerini okudu", "satır işaretlerini okumaya çalıştı"),
  "PUT /api/row-marks": e("bir satıra işaret/not koydu", "bir satıra işaret/not koymaya çalıştı"),
  // ── Top etiketi elle düzenleme (2026-11-10)
  "PUT /api/labels/rolls/:id/overrides": e("topun etiketini elle düzenledi", "topun etiketini elle düzenlemeye çalıştı"),
  "POST /api/labels/rolls/:id/preview": e("etiket taslağını önizledi", "etiket taslağını önizlemeye çalıştı"),
  // ── Etiket şablonu seçimi + etiket setleri (2026-11-11)
  "PUT /api/labels/rolls/:id/template": e("topun etiket şablonunu değiştirdi", "topun etiket şablonunu değiştirmeye çalıştı"),
  "POST /api/tambur/label-preview": e("tambur etiketini önizledi", "tambur etiketini önizlemeye çalıştı"),
  "PUT /api/label-templates/global-options": e("genel etiket setini değiştirdi", "genel etiket setini değiştirmeye çalıştı"),
  "PUT /api/customers/:customerId/label-template-options": e("müşterinin etiket setini değiştirdi", "müşterinin etiket setini değiştirmeye çalıştı"),
  // ── El terminaliyle sevk (A6)
  "POST /api/shipping/shipments/handheld": e("el terminaliyle sevkiyat açtı", "el terminaliyle sevkiyat açmaya çalıştı"),
  "POST /api/shipping/shipments/:id/scan": e("el terminaliyle sevkiyata top okuttu", "el terminaliyle sevkiyata top okutmaya çalıştı"),
  "POST /api/shipping/shipments/:id/sacks": e("el terminaliyle sevkiyatta çuval açtı", "el terminaliyle sevkiyatta çuval açmaya çalıştı"),
  "PUT /api/shipping/shipments/:id/sacks/:sackId/weight": e("el terminaliyle çuvalı tarttı", "el terminaliyle çuvalı tartmaya çalıştı"),
  "POST /api/shipping/shipments/:id/handheld-dispatch": e("el terminaliyle sevkiyatı onayladı", "el terminaliyle sevkiyatı onaylamaya çalıştı"),
  // ── Kurşun: kontrolü bitmiş topu yeniden açma · gelen irsaliye künye düzeltmesi
  "POST /api/kursun-qc/reopen-roll": e("kurşun kontrolü bitmiş bir topu yeniden açtı", "kurşun kontrolü bitmiş bir topu yeniden açmaya çalıştı"),
  "PATCH /api/gelen-belge/irsaliyeler/:id/kunye": e("gelen irsaliyenin künyesini düzeltti", "gelen irsaliyenin künyesini düzeltmeye çalıştı"),
  // ── Etiket alıcısı kataloğu (tambur emanet, 2026-11-10)
  "POST /api/customers/:id/consignees/ensure": e("bir etiket alıcısı ekledi", "bir etiket alıcısı eklemeye çalıştı"),
  "PATCH /api/customer-consignees/:id": e("bir etiket alıcısını yeniden adlandırdı", "bir etiket alıcısını yeniden adlandırmaya çalıştı"),
  "POST /api/customer-consignees/:id/deactivate": e("bir etiket alıcısını pasife aldı", "bir etiket alıcısını pasife almaya çalıştı"),
  "POST /api/customer-consignees/:id/activate": e("bir etiket alıcısını aktifleştirdi", "bir etiket alıcısını aktifleştirmeye çalıştı"),
  "PUT /api/customer-consignees/:id/label-template": e("bir etiket alıcısının şablonunu değiştirdi", "bir etiket alıcısının şablonunu değiştirmeye çalıştı"),
  "POST /api/customer-consignees/:id/merge": e("iki etiket alıcısını birleştirdi", "iki etiket alıcısını birleştirmeye çalıştı"),
  // ── Emanet çıkış belgesi (genel fason F5, 2026-11-08)
  "POST /api/warping-orders/preview": e("fason devere siparişi önizlemesi aldı", "fason devere siparişi önizlemesi almaya çalıştı"),
  "POST /api/warping-orders": e("fason devere siparişi oluşturdu", "fason devere siparişi oluşturmaya çalıştı"),
  "PATCH /api/warping-orders/:id": e("bir fason devere siparişini düzenledi", "bir fason devere siparişini düzenlemeye çalıştı"),
  "POST /api/warping-orders/:id/cancel": e("bir fason devere siparişini iptal etti", "bir fason devere siparişini iptal etmeye çalıştı"),
  "POST /api/warping-orders/:id/dispatch": e("devereciye iplik sevk etti", "devereciye iplik sevk etmeye çalıştı"),
  "POST /api/warping-orders/:id/dispatches/:dispatchId/cancel": e("bir devere iplik sevkini iptal etti", "bir devere iplik sevkini iptal etmeye çalıştı"),
  "POST /api/warping-orders/:id/yarn-returns/preview": e("devere iplik iadesi önizlemesi aldı", "devere iplik iadesi önizlemesi almaya çalıştı"),
  "POST /api/warping-orders/:id/yarn-returns": e("devereciden iplik iadesi aldı (varsa fire ile)", "devereciden iplik iadesi almaya çalıştı"),
  "POST /api/warping-orders/:id/yarn-returns/:movementId/cancel": e("bir devere iplik iadesini iptal etti", "bir devere iplik iadesini iptal etmeye çalıştı"),
  "POST /api/warping-orders/:id/yarn-transfers/preview": e("devere iplik aktarma önizlemesi aldı", "devere iplik aktarma önizlemesi almaya çalıştı"),
  "POST /api/warping-orders/:id/yarn-transfers": e("deverecideki ipliği başka devere siparişine aktardı", "deverecideki ipliği başka devere siparişine aktarmaya çalıştı"),
  "POST /api/warping-orders/:id/yarn-transfers/:batchId/cancel": e("bir devere iplik aktarmasını iptal etti", "bir devere iplik aktarmasını iptal etmeye çalıştı"),
  "POST /api/warping-orders/:id/receive/preview": e("devereden dönen levent kabulü önizlemesi aldı", "devereden dönen levent kabulü önizlemesi almaya çalıştı"),
  "POST /api/warping-orders/:id/receive": e("devereden dönen leventleri kabul etti", "devereden dönen leventleri kabul etmeye çalıştı"),
  "POST /api/warping-orders/:id/receipts/:receiptKey/cancel": e("bir devere levent kabulünü geri aldı", "bir devere levent kabulünü geri almaya çalıştı"),
  "POST /api/warping-orders/:id/settle/preview": e("devere siparişi kapanış önizlemesi aldı", "devere siparişi kapanış önizlemesi almaya çalıştı"),
  "POST /api/warping-orders/:id/settle": e("devere siparişini kapattı (iade / fire / deverecide kalır)", "devere siparişini kapatmaya çalıştı"),
  "POST /api/warping-orders/:id/reopen": e("kapanmış devere siparişini yeniden açtı", "kapanmış devere siparişini yeniden açmaya çalıştı"),
  "POST /api/beam-bodies": e("levent gövdesi kaydetti", "levent gövdesi kaydetmeye çalıştı"),
  "PATCH /api/beam-bodies/:id": e("bir levent gövdesini düzenledi", "bir levent gövdesini düzenlemeye çalıştı"),
  "POST /api/beam-bodies/:id/cancel-registration": e("bir levent gövdesi kaydını iptal etti", "bir levent gövdesi kaydını iptal etmeye çalıştı"),
  "POST /api/beam-bodies/:id/transition-preview": e("levent gövdesi hareket önizlemesi aldı", "levent gövdesi hareket önizlemesi almaya çalıştı"),
  "POST /api/beam-bodies/count-preview": e("levent gövdesi sayımını karşılaştırdı", "levent gövdesi sayımını karşılaştırmaya çalıştı"),
  "POST /api/beam-bodies/:id/transition": e("bir levent gövdesini hareket ettirdi (gönder/dön/bakım/hurda)", "bir levent gövdesini hareket ettirmeye çalıştı"),
  "POST /api/beam-bodies/:id/events/:eventId/undo": e("bir levent gövdesi hareketini geri aldı", "bir levent gövdesi hareketini geri almaya çalıştı"),
  "POST /api/beam-bodies/statement/print": e("devereci gövde mutabakatını basıma hazırladı", "devereci gövde mutabakatını basıma hazırlamaya çalıştı"),
  "POST /api/beam-body-returns": e("levent gövdelerini sahibine iade etti", "levent gövdelerini sahibine iade etmeye çalıştı"),
  "POST /api/beam-body-returns/:id/cancel": e("bir gövde iade belgesini iptal etti", "bir gövde iade belgesini iptal etmeye çalıştı"),
  "POST /api/warping-receive-docs/preview": e("devere dönüş kabul belgesi önizlemesi aldı", "devere dönüş kabul belgesi önizlemesi almaya çalıştı"),
  "POST /api/warping-receive-docs/:id/cancel": e("bir devere dönüş kabul belgesini geri aldı", "bir devere dönüş kabul belgesini geri almaya çalıştı"),
  "POST /api/warping-receive-docs": e("devereden dönen leventleri kabul belgesiyle aldı", "devereden dönen leventleri kabul belgesiyle almaya çalıştı"),
  "POST /api/warping-beam-rejections/preview": e("kusurlu levent ret önizlemesi aldı", "kusurlu levent ret önizlemesi almaya çalıştı"),
  "POST /api/warping-beam-rejections": e("kusurlu leventleri devereciye geri gönderdi (ret belgesi)", "kusurlu leventleri devereciye geri göndermeye çalıştı"),
  "POST /api/warping-beam-rejections/:id/photos": e("bir ret belgesine fotoğraf ekledi", "bir ret belgesine fotoğraf eklemeye çalıştı"),
  "POST /api/warping-beam-rejections/:id/cancel": e("bir kusurlu levent ret belgesini iptal etti", "bir kusurlu levent ret belgesini iptal etmeye çalıştı"),
  "POST /api/labels/beam-bodies/:id/print-event": e("levent gövdesi etiketi bastı", "levent gövdesi etiketi basmaya çalıştı"),
  "POST /api/consignment-dispatches/preview": e("emanet çıkış önizlemesi aldı", "emanet çıkış önizlemesi almaya çalıştı"),
  "POST /api/consignment-dispatches": e("emanet levent/ipliği sahibine çıkardı", "emanet levent/ipliği sahibine çıkarmaya çalıştı"),
  "POST /api/consignment-dispatches/:id/cancel": e("bir emanet çıkış belgesini iptal etti", "bir emanet çıkış belgesini iptal etmeye çalıştı"),
  // ── Hizmet kartı (service_items ayrımı, 2026-11-07)
  "POST /api/service-items": e("bir hizmet kartı açtı", "bir hizmet kartı açmaya çalıştı"),
  "PATCH /api/service-items/:id": e("bir hizmet kartını düzenledi", "bir hizmet kartını düzenlemeye çalıştı"),
  "DELETE /api/service-items/:id": e("bir hizmet kartını pasife aldı", "bir hizmet kartını pasife almaya çalıştı"),
  "POST /api/service-items/:id/lifecycle": e("bir hizmet kartının durumunu değiştirdi", "bir hizmet kartının durumunu değiştirmeye çalıştı"),
  "PUT /api/service-items/:id/processes": e("bir hizmet kartının süreç türü eşlemesini değiştirdi", "bir hizmet kartının süreç türü eşlemesini değiştirmeye çalıştı"),
  // ── Hizmet fiyat tablosu (2026-11-06)
  "POST /api/service-prices": e("bir hizmet kademe fiyatı kaydetti", "bir hizmet kademe fiyatı kaydetmeye çalıştı"),
  "POST /api/service-prices/:id/revoke": e("bir hizmet fiyatını kaldırdı", "bir hizmet fiyatını kaldırmaya çalıştı"),
  // ── Cihaz birleştirme (D4)
  "POST /api/admin/devices/merge/preview": e("cihaz birleştirme önizlemesi aldı", "cihaz birleştirme önizlemesi almaya çalıştı"),
  "POST /api/admin/devices/merge": e("cihaz kopyalarını birleştirdi", "cihaz kopyalarını birleştirmeye çalıştı"),
  "POST /api/admin/devices/merge/:sourceId/undo": e("cihaz birleştirmesini geri aldı", "cihaz birleştirmesini geri almaya çalıştı"),
  "POST /api/admin/devices/pending/reject": e("bekleyen cihaz duyurularını reddetti", "bekleyen cihaz duyurularını reddetmeye çalıştı"),
  "POST /api/admin/devices/proof-reset": e("cihazları yeniden bağlamak için kanıtı sıfırladı", "cihaz kanıtını sıfırlamaya çalıştı"),
  // ── Kimlik: web girişi 2FA kullanıcı tercihi
  "POST /api/admin/login-lockouts/:id/release": e("bir giriş kilidini kaldırdı", "bir giriş kilidini kaldırmaya çalıştı"),
  "POST /api/admin/open-sessions/:id/revoke": e("bir açık oturumu sonlandırdı", "bir açık oturumu sonlandırmaya çalıştı"),
  "PUT /api/auth/web-totp": e("internetten giriş 2FA tercihini değiştirdi", "internetten giriş 2FA tercihini değiştirmeye çalıştı"),
  "POST /api/auth/trusted-devices/:id/revoke": e("hatırlanan bir cihazını kaldırdı", "hatırlanan bir cihazını kaldırmaya çalıştı"),
  "POST /api/auth/trusted-devices/revoke-all": e("hatırlanan bütün cihazlarını kaldırdı", "hatırlanan bütün cihazlarını kaldırmaya çalıştı"),
  "POST /api/admin/users/:id/trusted-devices/:deviceId/revoke": e("kullanıcının hatırlanan bir cihazını kaldırdı", "kullanıcının hatırlanan bir cihazını kaldırmaya çalıştı"),
  "POST /api/admin/users/:id/trusted-devices/revoke-all": e("kullanıcının hatırlanan bütün cihazlarını kaldırdı", "kullanıcının hatırlanan bütün cihazlarını kaldırmaya çalıştı"),
  // ── Menü düzeni (K19)
  "PUT /api/menu-layout": e("menü düzenini değiştirdi", "menü düzenini değiştirmeye çalıştı"),
  // ── Belge tasarımcısı
  "POST /api/document-templates/sistem-onizleme/:docType": e("sistem belge tasarımını önizledi", "sistem belge tasarımını önizlemeye çalıştı"),
  // ── Desen kartı + ürün yapısı (Seyitoğlu SY-A2)
  "POST /api/weave-designs": e("desen kartı oluşturdu", "desen kartı oluşturmaya çalıştı"),
  "PATCH /api/weave-designs/:id": e("desen kartını düzenledi", "desen kartını düzenlemeye çalıştı"),
  "DELETE /api/weave-designs/:id": e("desen kartını pasife aldı", "desen kartını pasife almaya çalıştı"),
  "POST /api/weave-designs/:id/activate": e("desen kartını yeniden aktif etti", "desen kartını aktif etmeye çalıştı"),
  "POST /api/drawing-in-plans": e("tahar planı oluşturdu", "tahar planı oluşturmaya çalıştı"),
  "PATCH /api/drawing-in-plans/:id": e("tahar planını düzenledi", "tahar planını düzenlemeye çalıştı"),
  "DELETE /api/drawing-in-plans/:id": e("tahar planını pasife aldı", "tahar planını pasife almaya çalıştı"),
  "POST /api/drawing-in-plans/:id/activate": e("tahar planını yeniden aktif etti", "tahar planını aktif etmeye çalıştı"),
  "PUT /api/drawing-in-plans/machines/:machineId": e("tezgâhın takılı taharını düzeltti", "tezgâhın takılı taharını düzeltmeye çalıştı"),
  "PUT /api/weave-designs/:id/image": e("desen kartına görsel yükledi", "desen kartına görsel yüklemeye çalıştı"),
  "DELETE /api/weave-designs/:id/image": e("desen kartının görselini kaldırdı", "desen kartının görselini kaldırmaya çalıştı"),
  "PUT /api/item-construction/:itemId/warp-layers": e("ürünün çözgü katmanlarını değiştirdi", "ürünün çözgü katmanlarını değiştirmeye çalıştı"),
  "PUT /api/item-construction/recipes/:recipeId/weft-yarns": e("varyantın atkı ipliği değişimlerini değiştirdi", "varyantın atkı ipliği değişimlerini değiştirmeye çalıştı"),
  "POST /api/weft-specs/calc": e("atkı hesabı yaptı", "atkı hesabı yapmaya çalıştı"),
  "POST /api/weft-specs/attach-to-item": e("kumaşa atkı kartı açıp bağladı", "kumaşa atkı kartı bağlamaya çalıştı"),
  "POST /api/weft-specs/:id/fork": e("ortak atkı kartının bu desene özel kopyasını aldı", "atkı kartının özel kopyasını almaya çalıştı"),
  // ── Sipariş
  "POST /api/orders": e("sipariş oluşturdu", "sipariş oluşturmaya çalıştı"),
  "PATCH /api/orders/:id": e("siparişi düzenledi", "siparişi düzenlemeye çalıştı"),
  "DELETE /api/orders/:id": e("siparişi sildi", "siparişi silmeye çalıştı"),
  "POST /api/orders/:id/production-proposal/preview": e("siparişin üretim önerisine baktı", "siparişin üretim önerisine bakmaya çalıştı"),
  get "POST /api/orders/:id/production-proposal/apply"() { return e(`siparişten dokuma/${TERIM.terbiyeIsEmri.cogulCekimKucuk.belirtme} oluşturdu`, `siparişten dokuma/${TERIM.terbiyeIsEmri.cogulCekimKucuk.belirtme} oluşturmaya çalıştı`); },
  // ── Finans: dönem sonu hizmet faturası (H8)
  "POST /api/finance/invoices/service-period-draft": e("dönem sonu hizmet faturası taslağı oluşturdu", "dönem sonu hizmet faturası taslağı oluşturmaya çalıştı"),
  "POST /api/finance/invoices/from-subcontractor-receipt/:receiptId": e("fason kabulünden alış faturası taslağı oluşturdu", "fason kabulünden alış faturası taslağı oluşturmaya çalıştı"),
  "POST /api/finance/invoices/draft-from-warping": e("devere siparişlerinden devereci faturası taslağı oluşturdu", "devere siparişlerinden devereci faturası taslağı oluşturmaya çalıştı"),
  // ── Ana iş emri (2026-12-11)
  "POST /api/production-plans/preview": e(`${IS_EMRI_UST.ana.tekilKucuk} önizledi`, `${IS_EMRI_UST.ana.tekilKucuk} önizlemeye çalıştı`),
  "POST /api/production-plans": e(`${IS_EMRI_UST.ana.tekilKucuk} açtı`, `${IS_EMRI_UST.ana.tekilKucuk} açmaya çalıştı`),
  "POST /api/production-plans/:id/cancel/preview": e(`${IS_EMRI_UST.ana.cekimKucuk.ilgi} iptalini önizledi`, `${IS_EMRI_UST.ana.cekimKucuk.ilgi} iptalini önizlemeye çalıştı`),
  "POST /api/production-plans/:id/cancel": e(`${IS_EMRI_UST.ana.cekimKucuk.belirtme} iptal etti`, `${IS_EMRI_UST.ana.cekimKucuk.belirtme} iptal etmeye çalıştı`),
  // ── Terbiye iş emri
  get "POST /api/work-orders"() { return e(`${TERIM.terbiyeIsEmri.tekilKucuk} açtı`, `${TERIM.terbiyeIsEmri.tekilKucuk} açmaya çalıştı`); },
  get "PATCH /api/work-orders/:id"() { return e(`${TERIM.terbiyeIsEmri.cekimKucuk.belirtme} düzenledi`, `${TERIM.terbiyeIsEmri.cekimKucuk.belirtme} düzenlemeye çalıştı`); },
  get "PUT /api/feature-flags/work-order-default-item"() { return e(`${TERIM.terbiyeIsEmri.tekilKucuk} varsayılan stok kartını değiştirdi`, `${TERIM.terbiyeIsEmri.tekilKucuk} varsayılan stok kartını değiştirmeye çalıştı`); },
  "PUT /api/feature-flags/emanet-default-warehouse": e("emanet varsayılan deposunu değiştirdi", "emanet varsayılan deposunu değiştirmeye çalıştı"),
  get "PUT /api/work-orders/:id"() { return e(`${TERIM.terbiyeIsEmri.cekimKucuk.belirtme} düzenledi`, `${TERIM.terbiyeIsEmri.cekimKucuk.belirtme} düzenlemeye çalıştı`); },
  get "POST /api/work-orders/:id/complete"() { return e(`${TERIM.terbiyeIsEmri.cekimKucuk.belirtme} tamamladı`, `${TERIM.terbiyeIsEmri.cekimKucuk.belirtme} tamamlamaya çalıştı`); },
  get "POST /api/work-orders/:id/cancel"() { return e(`${TERIM.terbiyeIsEmri.cekimKucuk.belirtme} iptal etti`, `${TERIM.terbiyeIsEmri.cekimKucuk.belirtme} iptal etmeye çalıştı`); },
  get "POST /api/work-orders/:id/finish"() { return e(`${TERIM.terbiyeIsEmri.cekimKucuk.belirtme} bitirdi`, `${TERIM.terbiyeIsEmri.cekimKucuk.belirtme} bitirmeye çalıştı`); },
  get "PATCH /api/work-orders/:id/steps/:stepId/planned-machine"() { return e(`${TERIM.terbiyeIsEmri.tekilKucuk} adımının plan makinesini değiştirdi`, `${TERIM.terbiyeIsEmri.tekilKucuk} adımının plan makinesini değiştirmeye çalıştı`); },
  "PUT /api/station-capabilities/:stationId/kursun": e("kurşun istasyonunun gramaj/fiyat ayarını değiştirdi", "kurşun istasyonunun gramaj/fiyat ayarını değiştirmeye çalıştı"),
  get "POST /api/work-orders/:id/split"() { return e(`${TERIM.terbiyeIsEmri.cekimKucuk.belirtme} böldü`, `${TERIM.terbiyeIsEmri.cekimKucuk.belirtme} bölmeye çalıştı`); },
  "POST /api/work-orders/:id/manual-move": e("topları elle taşıdı", "topları elle taşımaya çalıştı"),
  get "PATCH /api/work-orders/:id/fold-type"() { return e(`${TERIM.terbiyeIsEmri.cekimKucuk.ilgi} kat tipini değiştirdi`, `${TERIM.terbiyeIsEmri.cekimKucuk.ilgi} kat tipini değiştirmeye çalıştı`); },
  get "PUT /api/work-orders/:id/order-links/allocations"() { return e(`${TERIM.terbiyeIsEmri.cekimKucuk.ilgi} metresini siparişlere paylaştırdı`, `${TERIM.terbiyeIsEmri.cekimKucuk.ilgi} metresini siparişlere paylaştırmaya çalıştı`); },
  get "PUT /api/work-orders/:id/note"() { return e(`${TERIM.terbiyeIsEmri.cekimKucuk.ilgi} planlama notunu güncelledi`, `${TERIM.terbiyeIsEmri.cekimKucuk.ilgi} planlama notunu güncellemeye çalıştı`); },
  get "DELETE /api/work-orders/:id"() { return e(`${TERIM.terbiyeIsEmri.cekimKucuk.belirtme} sildi`, `${TERIM.terbiyeIsEmri.cekimKucuk.belirtme} silmeye çalıştı`); },
  // ── Top
  "POST /api/rolls/initial-entry": e("top girişi yaptı", "top girişi yapmaya çalıştı"),
  "POST /api/rolls/:id/scrap": e("topu hurdaya ayırdı", "topu hurdaya ayırmaya çalıştı"),
  "POST /api/rolls/:id/customer-code": e("topa müşteri barkodu bağladı", "topa müşteri barkodu bağlamaya çalıştı"),
  "POST /api/rolls/:id/customer-code/revoke": e("topun müşteri barkodunu kaldırdı", "topun müşteri barkodunu kaldırmaya çalıştı"),
  "POST /api/rolls/shade": e("toplara ton grubu atadı", "toplara ton grubu atamaya çalıştı"),
  "POST /api/rolls/stats-groups": e("kumaş stoğu özetini indirdi", "kumaş stoğu özetini indirmeye çalıştı"),
  "PATCH /api/rolls/:id/label-texts": e("topun etiket adını/rengini/parti nosunu düzeltti", "topun etiket adını/rengini/parti nosunu düzeltmeye çalıştı"),
  "POST /api/customers/:id/barcode-series": e("müşteri barkod serisi tanımladı", "müşteri barkod serisi tanımlamaya çalıştı"),
  "PUT /api/customers/:id/barcode-series": e("müşteri barkod serisini değiştirdi", "müşteri barkod serisini değiştirmeye çalıştı"),
  "POST /api/customers/:id/barcode-series/preview": e("müşteri barkod serisini önizledi", "müşteri barkod serisini önizlemeye çalıştı"),
  "POST /api/customers/quick-create": e("belgeden müşteri kaydı açtı", "belgeden müşteri kaydı açmaya çalıştı"),
  "POST /api/finance/cari/:id/holds": e("cariye kilit koydu", "cariye kilit koymaya çalıştı"),
  "POST /api/finance/cari/holds/:holdId/release": e("cari kilidini açtı", "cari kilidini açmaya çalıştı"),
  "POST /api/finance/cari/merge": e("cari hesabı birleştirdi", "cari hesabı birleştirmeye çalıştı"),
  "POST /api/finance/cash-transactions/:id/allocations": e("masrafı makineye/işe bağladı", "masrafı bağlamaya çalıştı"),
  "POST /api/finance/expense-allocations/:id/change": e("masraf bağını değiştirdi", "masraf bağını değiştirmeye çalıştı"),
  "POST /api/finance/expense-allocations/:id/revoke": e("masraf bağını kaldırdı", "masraf bağını kaldırmaya çalıştı"),
  "PATCH /api/cost/finishing-rates/:id": e("terbiye tarifesinin bilgilerini düzenledi", "terbiye tarifesinin bilgilerini düzenlemeye çalıştı"),
  "POST /api/cost/machine-rates": e("makine saat ücreti yazdı", "makine saat ücreti yazmaya çalıştı"),
  "POST /api/cost/machine-rates/:id/change": e("makine saat ücretini değiştirdi", "makine saat ücretini değiştirmeye çalıştı"),
  "POST /api/cost/machine-rates/:id/revoke": e("makine saat ücretini kaldırdı", "makine saat ücretini kaldırmaya çalıştı"),
  "POST /api/cost/consumable-norms": e("hizmet sarf normu yazdı", "hizmet sarf normu yazmaya çalıştı"),
  "POST /api/cost/consumable-norms/:id/change": e("hizmet sarf normunu değiştirdi", "hizmet sarf normunu değiştirmeye çalıştı"),
  "POST /api/cost/consumable-norms/:id/revoke": e("hizmet sarf normunu kaldırdı", "hizmet sarf normunu kaldırmaya çalıştı"),
  "POST /api/cost/formulas/preview": e("maliyet formülünü önizledi", "maliyet formülünü önizlemeye çalıştı"),
  "POST /api/cost/formulas": e("maliyet formülü yazdı", "maliyet formülü yazmaya çalıştı"),
  "POST /api/cost/formulas/:id/change": e("maliyet formülünü değiştirdi", "maliyet formülünü değiştirmeye çalıştı"),
  "POST /api/cost/formulas/:id/revoke": e("maliyet formülünü kaldırdı", "maliyet formülünü kaldırmaya çalıştı"),
  "POST /api/cost/pick-rate-families/apply": e("desen ailesine atkı ücreti yazdı", "desen ailesine atkı ücreti yazmaya çalıştı"),
  "DELETE /api/rolls/:id": e("topu sildi", "topu silmeye çalıştı"),
  // ── Çuval / paketleme
  "POST /api/shipping/sacks": e("çuval açtı", "çuval açmaya çalıştı"),
  "POST /api/shipping/sacks/:id/scan": e("çuvala top okuttu", "çuvala top okutmaya çalıştı"),
  "POST /api/shipping/sacks/:id/weigh": e("çuvalı tarttı", "çuvalı tartmaya çalıştı"),
  "POST /api/shipping/sacks/:id/remove": e("çuvalı kaldırdı", "çuvalı kaldırmaya çalıştı"),
  "POST /api/shipping/sacks/:id/split": e("çuvalı böldü", "çuvalı bölmeye çalıştı"),
  "POST /api/shipping/sacks/:id/move-rolls": e("çuvaldaki topları taşıdı", "çuvaldaki topları taşımaya çalıştı"),
  "POST /api/shipping/rolls/:rollId/remove-from-sack": e("topu çuvaldan çıkardı", "topu çuvaldan çıkarmaya çalıştı"),
  "POST /api/shipping/rolls/:rollId/move-sack": e("topu başka çuvala taşıdı", "topu başka çuvala taşımaya çalıştı"),
  // ── Sevkiyat
  "POST /api/shipping/shipments": e("sevkiyat oluşturdu", "sevkiyat oluşturmaya çalıştı"),
  "POST /api/shipping/shipments/from-rolls": e("toplardan sevkiyat oluşturdu", "toplardan sevkiyat oluşturmaya çalıştı"),
  "POST /api/shipping/shipments/:id/add-sacks": e("sevkiyata çuval ekledi", "sevkiyata çuval eklemeye çalıştı"),
  "POST /api/shipping/shipments/:id/remove-sack": e("sevkiyattan çuval çıkardı", "sevkiyattan çuval çıkarmaya çalıştı"),
  "POST /api/shipping/shipments/:id/add-scan": e("sevkiyata okutarak yük ekledi", "sevkiyata okutarak yük eklemeye çalıştı"),
  "POST /api/shipping/shipments/:id/remove-roll": e("sevkiyattaki dökme/arabadan top çıkardı", "sevkiyattaki dökme/arabadan top çıkarmaya çalıştı"),
  "POST /api/shipping/shipments/load-preview": e("sevk önizlemesine baktı", "sevk önizlemesine bakmaya çalıştı"),
  "POST /api/shipping/shipments/:id/dispatch": e("sevkiyatı onayladı", "sevkiyatı onaylamaya çalıştı"),
  "POST /api/shipping/shipments/:id/cancel": e("sevkiyatı iptal etti", "sevkiyatı iptal etmeye çalıştı"),
  "POST /api/shipping/shipments/:id/undo-dispatch": e("sevkiyat onayını geri aldı", "sevkiyat onayını geri almaya çalıştı"),
  "POST /api/shipping/shipments/:id/invoice": e("sevkiyatı faturaladı", "sevkiyatı faturalamaya çalıştı"),
  "POST /api/shipping/shipments/:id/delivery-to": e("sevkiyatın teslim yerini değiştirdi", "sevkiyatın teslim yerini değiştirmeye çalıştı"),
  "POST /api/shipping/shipments/:id/planned-date": e("sevkiyatın planlanan sevk gününü değiştirdi", "sevkiyatın planlanan sevk gününü değiştirmeye çalıştı"),
  // ── Kurşun metre defteri (H1)
  "POST /api/kursun-qc/meter-readings": e("kurşun metre okuması kaydetti", "kurşun metre okuması kaydetmeye çalıştı"),
  "POST /api/kursun-qc/meter-readings/:id/pin-ack": e("metre sapmasını süpervizör PIN'iyle onayladı", "metre sapmasını süpervizör PIN'iyle onaylamaya çalıştı"),
  "POST /api/kursun-qc/meter-readings/:id/office-ack": e("metre sapmasını ofisten onayladı", "metre sapmasını ofisten onaylamaya çalıştı"),
  "POST /api/scan-route/by-card/:barcode": e("kartı okutup işi bu istasyona aldı (okutmayla rota)", "kartı okutup işi bu istasyona almaya çalıştı"),
  "POST /api/kursun-qc/step/:stepId/foreign-machine-take": e("başka makineye atanmış işi bu makinede aldı", "başka makineye atanmış işi bu makinede almaya çalıştı"),
  "POST /api/tambur/meter-readings/:id/correct": e("Tambur kesim metresini düzeltti", "Tambur kesim metresini düzeltmeye çalıştı"),
  get "PUT /api/labels/work-orders/:id/overrides"() { return e(`${TERIM.terbiyeIsEmri.cekimKucuk.ilgi} etiket bilgisini değiştirdi`, `${TERIM.terbiyeIsEmri.cekimKucuk.ilgi} etiket bilgisini değiştirmeye çalıştı`); },
  // ── Gelen belge taslağı (D2)
  "POST /api/gelen-belge/taramalar": e("gelen belge fotoğrafı yükledi", "gelen belge fotoğrafı yüklemeye çalıştı"),
  "POST /api/gelen-belge/taramalar/:id/oku": e("gelen belge fotoğrafını okumaya gönderdi", "gelen belge fotoğrafını okumaya göndermeye çalıştı"),
  "POST /api/gelen-belge/irsaliyeler": e("gelen belge taslağı açtı", "gelen belge taslağı açmaya çalıştı"),
  "PATCH /api/gelen-belge/irsaliyeler/:id": e("gelen belge taslağını düzenledi", "gelen belge taslağını düzenlemeye çalıştı"),
  "POST /api/gelen-belge/istasyon-okutma": e("istasyonda belge okutarak iş aradı", "istasyonda belge okutarak iş aramaya çalıştı"),
  "POST /api/gelen-belge/istasyon-okutma/:id/acilan": e("okutmada açtığı işi bildirdi", "okutmada açtığı işi bildirmeye çalıştı"),
  "PUT /api/gelen-belge/ayarlar": e("gelen belge ayarlarını değiştirdi", "gelen belge ayarlarını değiştirmeye çalıştı"),
  "DELETE /api/gelen-belge/irsaliyeler/:id": e("gelen belge taslağını sildi", "gelen belge taslağını silmeye çalıştı"),
  "POST /api/gelen-belge/irsaliyeler/toplu-sil/onizleme": e("gelen belge toplu silme önizlemesi aldı", "gelen belge toplu silme önizlemesi almaya çalıştı"),
  "POST /api/gelen-belge/irsaliyeler/toplu-sil": e("gelen belge taslaklarını toplu sildi", "gelen belge taslaklarını toplu silmeye çalıştı"),
  "POST /api/gelen-belge/irsaliyeler/:id/satirlar": e("gelen belge taslağına satır ekledi", "gelen belge taslağına satır eklemeye çalıştı"),
  "PATCH /api/gelen-belge/irsaliyeler/:id/satirlar/:lineId": e("gelen belge satırını düzeltti", "gelen belge satırını düzeltmeye çalıştı"),
  "DELETE /api/gelen-belge/irsaliyeler/:id/satirlar/:lineId": e("gelen belge satırını sildi", "gelen belge satırını silmeye çalıştı"),
  "POST /api/gelen-belge/irsaliyeler/:id/onay": e("gelen belgeyi onayladı (emanet top girişi)", "gelen belgeyi onaylamaya çalıştı"),
  get "POST /api/gelen-belge/irsaliyeler/:id/is-emri"() { return e(`gelen belgeden ${TERIM.terbiyeIsEmri.tekilKucuk} açtı`, `gelen belgeden ${TERIM.terbiyeIsEmri.tekilKucuk} açmaya çalıştı`); },
  "POST /api/gelen-belge/irsaliyeler/:id/iptal": e("onaylı gelen belgeyi iptal etti", "onaylı gelen belgeyi iptal etmeye çalıştı"),
  "PATCH /api/gelen-belge/sablonlar/:code": e("gönderen şablonunu düzenledi", "gönderen şablonunu düzenlemeye çalıştı"),
  "POST /api/gelen-belge/sablonlar/ozel": e("gelen belge tipi tanıttı (kullanıcı şablonu)", "gelen belge tipi tanıtmaya çalıştı"),
  "PUT /api/gelen-belge/sablonlar/ozel/:code": e("kullanıcı belge şablonunu güncelledi", "kullanıcı belge şablonunu güncellemeye çalıştı"),
  "PATCH /api/gelen-belge/sablonlar/ozel/:code/tanim": e("belge tipini fotoğrafsız düzenledi", "belge tipini fotoğrafsız düzenlemeye çalıştı"),
  "POST /api/gelen-belge/sablonlar/ozel/sifirla": e("belge tiplerini sıfırladı (pasife aldı)", "belge tiplerini sıfırlamaya çalıştı"),
  "POST /api/gelen-belge/sablonlar/oneri": e("belge tipi için şablon önerisi aldı", "belge tipi için şablon önerisi almaya çalıştı"),
  "PUT /api/gelen-belge/varsayilan-urunler/:customerId": e("müşterinin gelen belge varsayılan ürününü yazdı", "müşterinin gelen belge varsayılan ürününü yazmaya çalıştı"),
  "DELETE /api/gelen-belge/varsayilan-urunler/:customerId": e("müşterinin gelen belge varsayılan ürününü kaldırdı", "müşterinin gelen belge varsayılan ürününü kaldırmaya çalıştı"),
  "PATCH /api/supplier-item-codes/:id": e("tedarikçi kalem kodunu başka iplik kartına bağladı", "tedarikçi kalem kodunu başka iplik kartına bağlamaya çalıştı"),
  "DELETE /api/supplier-item-codes/:id": e("tedarikçi kalem kodu eşlemesini kaldırdı", "tedarikçi kalem kodu eşlemesini kaldırmaya çalıştı"),
};

/** Uç anahtarı: `request_traces` ile aynı biçim. */
export function ucAnahtari(method: string, routeKey: string): string {
  return `${method.toUpperCase()} ${routeKey}`;
}

export function ucEylemi(method: string, routeKey: string): UcEylemi | null {
  return ROUTE_EYLEM_KATALOGU[ucAnahtari(method, routeKey)] ?? null;
}

// ─── Hata kodu → Türkçe neden ────────────────────────────────────────────────
// `details.code` önce; yoksa durum kodu. Bilinmeyen kod → durum kodunun genel nedeni.

export const ERROR_CODE_REASONS: Readonly<Record<string, string>> = {
  PERMISSION_DENIED: "bu işlem için yetkisi yok",
  MODULE_DISABLED: "ilgili modül kapalı",
  CONFLICT: "kayıt başka biri tarafından değiştirilmiş ya da durumu uygun değil",
  VALIDATION_ERROR: "girilen bilgiler geçersiz",
  LICENSE_NOT_ACTIVE: "lisans etkin değil",
  REASON_REQUIRED: "gerekçe girilmedi",
  REASON_CODE_INVALID: "gerekçe geçersiz",
  TEMPLATE_NOT_FOUND: "şablon bulunamadı",
  get WORKORDER_DEAD() { return `${TERIM.terbiyeIsEmri.tekilKucuk} kapalı`; },
  DISPATCH_CANCELLED: "sevk iptal edilmiş",
  LOGIN_LOCKED: "hesap geçici olarak kilitli",
  CLIENT_TOKEN_REVOKED: "aynı istek daha önce geri alınmış",
  // Ana veri arşiv kapısı (master-data-archive.helper) 409'u eşzamanlılık değil, canlı referans reddidir.
  MASTER_DATA_HAS_LIVE_REFERENCES: "canlı referansı olduğu için pasife alınamadı",
  ITEM_HAS_LIVE_REFERENCES: "canlı referansı olduğu için pasife alınamadı",
};

export const STATUS_REASONS: Readonly<Record<number, string>> = {
  400: "girilen bilgiler geçersiz",
  401: "oturum geçersiz",
  403: "bu işlem için yetkisi yok",
  404: "kayıt bulunamadı",
  409: "kayıt başka biri tarafından değiştirilmiş ya da durumu uygun değil",
  413: "gönderilen veri çok büyük",
  422: "işlem kurallara uymuyor",
  423: "kayıt kilitli",
  429: "çok sık istek gönderildi",
};

/** Reddin Türkçe nedeni. */
export function redNedeni(status: number, errorCode: string | null | undefined): string {
  if (errorCode && ERROR_CODE_REASONS[errorCode]) return ERROR_CODE_REASONS[errorCode];
  if (STATUS_REASONS[status]) return STATUS_REASONS[status];
  return status >= 500 ? "sunucu hatası" : "istek reddedildi";
}

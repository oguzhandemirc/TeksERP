# İş emri · Sipariş bağı
> Kısa kural dosyası; gerekçe, ölçüm ve 2026-11-03 öncesi tam metin: `docs/kurallar/ayrinti/is-emri.md`.

Sınıf: [ÇEKİRDEK] her kurulumda aynı · [PROFİL] bu fabrikanın seçimi. İki bağ yolunun sözleşmesi farklıdır (create/replace TÜRETİR, order-links MİRAS ALMAZ); birini ötekine "düzeltme".

## Ortak (backend + panel + tablet)

### Değişmezler

- [ÇEKİRDEK] İş emri N sipariş satırına ya da hiçbirine (STOCK_PRODUCTION) bağlanır. `WorkOrder.type` bağın aynasıdır: ilk bağda STOK→ORDER, son bağ kalkınca ORDER→STOK; create/replace/quickStart gövdedeki satırdan türetir ("STOK + satır" sunucuda ORDER).
- [ÇEKİRDEK] Bağ işlemlerine (bağla/kaldır/toplara uygula) KAPALI statüler yalnız CANCELLED+SUPERSEDED (COMPLETED'a 'Sipariş Bağla' AÇIK); plan değişikliği (renk/en/uyumsuz-bağ override) `PLAN_CHANGE_FROZEN_STATUSES` ile COMPLETED'da da kapalı (409 WO_PLAN_FROZEN); iki listeyi birleştirme.
- [ÇEKİRDEK] İKİ BAĞ YOLU: create/replace/quickStart gövdedeki satırdan hedef kumaş/renk/özellik TÜRETİR (`onlyColorId`); sonradan `POST /:id/order-links` HİÇBİR ŞEY MİRAS ALMAZ — kumaş/renk uyuşmazsa 400, en farkı `warnings`; uyumsuz bağ yalnız süpervizör `order-links/override`.
- [ÇEKİRDEK] Bir iş emri tek renk / tek kumaş: aktif bağlı + yeni kalemlerde >1 kumaş ya da >1 null-olmayan renk her yolda (create · quickStart · replace · order-links · order-links/override) hedef ne olursa olsun 400 `WO_LINES_MIXED_COLOR`/`WO_LINES_MIXED_ITEM`; kapı tek helper `assertWorkOrderLinesSingleSpec`, override'da plan yazımından ÖNCE koşar; tablet çapası hook'ta yaşar (`pickedOrderLines`); eski kayıtlar `scripts/find_wo_mixed_lines.ts` (salt okunur).
- [ÇEKİRDEK] Rota şablonu hedefi ÖNERİDİR; sipariş bağlı iş emrinde şablon rengi siparişin şartını EZEMEZ — Electron `applyRouteTarget` `pickedLines.length>0` ise dokunmaz, mobil `chooseRoute` `orderLinked` ise rengi düşürmez.
- [ÇEKİRDEK] Sipariş liste/cursor/özet TEK where (`BaseService.buildListWhere`); kalem iptali SOFT, `recomputeOrderStatus` iptal kalemi `shipped` ile sayar; 'açık talep' süzgeci TEK KAYNAK `order-line-scope.helper` (`cancelledAt == null` GEVŞEK); karşılanma raporu `getCoverageForLines` KULLANMAZ.
- [ÇEKİRDEK] Sipariş YÖNÜ doğuşta donar: `Order.destination` yalnız `OrderService.create` (şube → cari, `resolveShipmentDestination`; boşsa NULL) ve sipariş AÇIKÇA başka cari/şubeye taşınınca `update` claim'inde yazılır; kart değişse/birleştirme taşısa yeniden dondurulmaz.
- [ÇEKİRDEK] `Order.destination` `ORDER_HEADER_WRITABLE` dışıdır; sipariş raporları yönü buradan okur; mevcutlar BİR KEZ `scripts/backfill_order_destination.ts` ile dolar (kuru koşum varsayılan, yalnız NULL, fabrikada `--apply --canli-onay`, KULLANICI koşar).
- [ÇEKİRDEK] Yarı mamul ARZDIR: Ürün Dengesi `malzemeAcigi` ham+yariMamul'ü BİRLİKTE düşer (ayrım gösterimde); karşılamada `netGap` DEĞİŞMEZ, `freeSemiFinished` ayrı alan (Electron `?? 0`, backend ÖNCE); `STOCK` statüdür, sekmeyi `entrySource` belirler; `RAW_STOCK` kapsamı BİLEREK geniş.
- [ÇEKİRDEK] GİRİŞ NOKTASI: `recomputeStepStatus`ta top, WO'ya girdiği adımdan (en erken hareketin `stepSequence`i) ÖNCEKİ adımlar için bekleyen DEĞİL; çözülemezse bekleyen say; §20 SQL ürün kodunun aynası — biri değişince diğeri de. Ölçen bekçi BORÇ (fikstürü etkisizleştirmeden ölçen yok).
- [ÇEKİRDEK] Depo/ham/yarı mamul top yeni iş emrine YALNIZ `quick-start` ile girer; kabul listesi `STOCK/WAREHOUSE/A1_STOCK` tek kaynak `ATTACHABLE_ROLL_STATUSES` (quickStart, Parti Ekle, belgeden plan aynısı), mobil `ATTACHABLE_STATUSES` BİREBİR.
- [ÇEKİRDEK] Açık iş emrine top YALNIZ "Parti Ekle" ile eklenir — okutulan toplar YENİ parti olur, rotanın ilk adımından başlar, mevcut partiye eklenmez; rework ayrı emirdir.
- [ÇEKİRDEK] Stok topu tek boğazdan bağlanır (`addBatchToWorkOrderTx`; `POST /:id/batches` `clientToken`lı, `quickStart` hoşgörülü): kapı allowlist `PLANNED | IN_PROGRESS`; tamamlanmışa her yoldan 409 `WO_COMPLETED_NO_ADD` (yeniden açılmaz, yeni iş emri); kumaş farklıysa 400 `ITEM_MISMATCH`.
- [ÇEKİRDEK] Parti eklemede hedef/sipariş aşımı ve rotanın veremeyeceği renk/özellik UYARIDIR; sonrası bütün adımlar yeniden hesaplanır, sevk bekleyen (hareketsiz) yeni parti bitmiş ilk adımı açık tutar.
- [ÇEKİRDEK] Refakat kartı iş emriyle DOĞAR (WO = tek kart, `TravelerCard.workOrderId @unique`, karekod = İş Emri No; parti kart üretmez); bağ ekleme/kaldırma ve sipariş iptali `markTravelerCardDirtyTx` ile kartı bayat işaretler.
- [ÇEKİRDEK] WO listesinde müşteri sipariş bağından türetilir (`orderLinks(aktif) → orderLine → order → customer`; `customerId` yok): `customers` DISTINCT, BAĞLANMA sıralı (ilk = BİRİNCİL; `sortLinksByLinkedAt` tek, aktif bağ `orderBy createdAt asc`) + `customerCount`, aynı `select`te (N+1 yok).
- [ÇEKİRDEK] Açık sipariş bağı OLMAYAN WO'nun müşterisi toplarının sahibidir (`Roll.ownerCustomerId`; gelen belge onayı belgenin sahibini topa yazar, belge cari'si ayrı kaynak değil): satır (`resolveWorkOrderCustomers`) · `filter[customerId]` (`workOrderCustomerWhere`) · arama aynı kuralı söyler; bağ varsa sahip OKUNMAZ; İE↔sahip kenarı TEK SQL parçası (`rollOwnerEdges`, `whereRollsOfWorkOrder` ikizi), süzgeç kimlik listesidir (OR'lu üç EXISTS JIT'e girer).
- [ÇEKİRDEK] Koparılmış bağ (`unlinkedAt`) sayılmaz; stok WO boş; `filter[customerId]` `readIdCondition` ile bağ üzerinden süzer (anahtar `buildWhereClause`tan ÖNCE çekilir); panel kolonu 0 tire · 1 ad · 2+ ilk ad + sayaç, export'a girer; helper `work-order-customers.helper.ts`.
- [ÇEKİRDEK] 'Şu an nerede' TEK KAYNAK `helpers/workorder-location.helper.ts`: CANLI top (`currentStepId` dolu + IN_PRODUCTION/AT_SUBCONTRACTOR, ölü hariç) → `currentStep.station`; adım statüsünden/plan imlecinden (`work-order-current-step.helper`) türetilmez. Rotasız İE'de de aynı kaynak (adımı okutma ekler, top oraya taşınır; bekçi `test_workorder_location_rotasiz`).
- [ÇEKİRDEK] Gösterge "Geciken İE" dahil her yüzey İE konumunu liste `konum`undan (`locationView`) yazar; ACTIVE adımdan ya da istasyonun pasifliğinden etiket türetme, pasif istasyonda duran İE'yi gizleme (bekçi `overdueStationLabel.test.ts`).
- [ÇEKİRDEK] Konum süzgeçleri (`filter[konumIstasyon]`, `filter[konumSinifi]`) SUNUCUDA liste where'ine girer; bellek-içi sınıflayıcı ↔ Prisma parçası boğaz-ikiz; örtüşen süzgeç değeri (`FASONDA_EN_AZ_BIR`) `sinif`e girmez, kendi bellek ikizini (`locationMatchesFilterClass`) taşır; rota adımı olamayan istasyon (KK1/Sevkiyat) seçenek olmaz.
- [ÇEKİRDEK] 'Şu an hangi fasonda' (`filter[fasonFirma]`, `GET /work-orders/where-options`) yüklemini `helpers/roll-place.helper.ts`ten al (sipariş 'Nerede?' ile ortak; plan değil açık sevkte dönmemiş top); aşama sorusu `konumIstasyon`undur, aynı soruya ikinci seçici açma.
- [ÇEKİRDEK] WO kapsamı yalnız üretim; tartı/paket/sevkiyat ayrı domain (`shipping.service.ts`), depoya/yük birimine (çuval/araba/dökme) bağlanır. Top→sipariş bağı YOK — karşılama `SackAllocation` ile sevk ANINDA, stok yalnız DISPATCH'te `SHIPPED` düşer (PLANNED tahsis sayılmaz).
- [ÇEKİRDEK] Manuel taşıma ('Konumu Düzelt'): CANCELLED/SUPERSEDED WO'da 409 (`manualMoveWoBlockReason` tek kaynak, önizlemede `woBlocked`); doğru yol `quick-start` ile yeni WO; fason adımına taşıma `AT_SUBCONTRACTOR` yapmaz, çıkış Fason Sevk'ten.
- [ÇEKİRDEK] Yıkıcı işlemde (iptal/sil/scrap) backend preview ucu; arayüz etkilenen HER kaydı (WO, top, sipariş) somut listeler, per-record seçim sunar; soyut 'X kayıt' sayısı YETMEZ.
- [ÇEKİRDEK] Satır birimi `OrderLine.unit` (MT/KG/ADET): kalem kartından KOPYALANIR (tek yazar `resolveLineUnit`, sessiz MT yok, enum dışı 400), düzenlenebilir; `fulfillmentMeasured` türevdir (`unit === MT`, istemci ikizi `lib/item-unit.ts`); elle `unit: MT` yazma (`isMeasuredLine` boğaz-ikizi).
- [ÇEKİRDEK] MT dışı satırda karşılama ÖLÇÜLMEZ: `shippedQty` yazılmaz, header Σ yalnız MT, sipariş kendiliğinden KAPANMAZ (tolerans dahil), yanıt `warnings` taşır; tahsis (`allocation.helper`) süzülmez.
- [ÇEKİRDEK] Satır toleransı `OrderLine.tolerancePct` (0..50, NULL = yok) siparişin tamamlanma toleransına TOPLANIR: fabrika `shipping.toleranceMeters` + Σ aktif metre satırı `lineToleranceMeters` (`order-status.helper`); satır ayrı kapanmaz.
- [ÇEKİRDEK] Metre Σ talep yüzeyi (üretim dengesi, stok karnesi) `MEASURED_LINE` taşır, KG/ADET görmez; "açık" yüzeyler (WO picker, linkable, available) satırı tutar ama `openQty`/`netOpenQty` null + `measured:false`; istemci "ölçülmüyor" basar, metreye DÜŞMEZ.

### Kararlar

- [ÇEKİRDEK] Rota kapsaması REDDETMEZ, UYARIR: create · replace · 'Rengi Değiştir' tek kural `collectRouteCoverageWarnings` → `ApiResponse.warnings` (NE eksik + SONUÇ); goods muafiyeti `every` (`some` YASAK); malsız muafiyet yok, hedef renk silinmez.
- [ÇEKİRDEK] Yetenek 'VAR' için üçü birden: motor + en az bir çıkış yüzeyi + izin ataması.
- [ÇEKİRDEK] Ölü etiket uyarısı yalnız DAR koşulda: etiketli top VE ilk adım fason; engel değil bilgi; genel iptal etiket-onayı KALDIRILDI, karıştırma; iki istemcide aynı koşul.
- [ÇEKİRDEK] Fason (müşteri malı) `CUSTOMER_GOODS_SERVICE` üçüncü türdür: siparişsiz, müşteri İE'nin ÜSTÜNDE ve zorunlu (servis + DB CHECK), sipariş kalemi bağlanmaz, tür sonradan değişmez; kurallar TEK kaynak `workorder-customer-goods.helper.ts`; tablet oluştur düğmeleri CİHAZ ayarıdır, fabrika ayarı yoktur.
- [ÇEKİRDEK] `WorkOrder.materialProvidedBy` (ana hammaddeyi kim verdi: CUSTOMER · US · MIXED) BU FABRİKANIN bakışıyla yazılır; NULL = bilinmiyor, tahminle doldurma; PUT'ta gönderilmeyen değeri koru, yalnız açık `null` temizler; belgeden İE ucu ve tablet formları da taşır, istemci yalnız seçilince gönderir; bekçiler `test_is_emri_malzeme_veren` · `test_gelen_belge_form_alanlari` §8 <sub>(arşiv:2026-11-08 F7b · 2026-11-26 G4)</sub>.
- [ÇEKİRDEK] Sipariş paylaştırması (`WorkOrderToOrderLine.allocatedQty`) yalnız PLANDIR: top bağı/sevk/kapsama/bulut ondan okumaz; tavan giren ham metre, top yoksa hedef (Σ aşımı 400), satır açığını aşmak uyarı; Düzenle gönderilmeyen miktarı KORUR, klon 0 taşır; kurallar `order-link-allocation.helper`, yazım + audit `workorder-allocation.service`; iş emri yaratma ve Düzenle bağı 0 doğurur, gelen miktarı aynı tx'te `applyOrderLinkAllocationsTx`ten geçirir (doğrudan `allocatedQty` yazımı yasak; Zod alanı tek: `allocatedQtyField`, ≤ 999.999.999). Planlama notu (`work_order_notes`) yalnız panelde, temizleme satırı silmez.
- [ÇEKİRDEK] Liste "Planlanan pay" sayıları ve durumu (NONE/SHORT/FULL/OVER/OPEN) yalnız sunucuda `order-allocation-summary.helper`dan üret (iptal/devredilmiş İE payı sayılmaz; İE listesinde `withAllocation` OPT-IN); teslim toleransı `siparis.deliveryTolerancePct` (0–20, varsayılan 0) yalnız durum görünümüdür, pay tavanını gevşetmez; "karşılandı" deme — karşılama sevkte. Bekçi `test_list_allocation_columns` (arşiv 2026-11-29).
- [ÇEKİRDEK] Şema uzun vadeli doğruluğa göre tasarlanır, seed satırıyla geriye uyum ARANMAZ; bu canlı veriye dokunma izni DEĞİLDİR (fabrikanın topları/siparişleri korunur).

## Backend

### Değişmezler

- [ÇEKİRDEK] WO STATÜSÜ yalnız `claimWorkOrderStatusTx` ile yazılır, her geçiş `work_order_events`e satır düşer (otomatik dahil, tetik çağırandan); tamamlanmışı açan her yol `reopenWorkOrderTx`; WO yalnız `createWorkOrderTx` ile doğar (CREATED aynı tx'te).
- [ÇEKİRDEK] `work_order_events` anını yazar verir (`ledger-stamp.helper` `workOrderEventStampTx`: DB saati ms'ye yukarı, son olay + 1 ms) — WO başına KESİN ARTAN; `@default(now())`a bırakma.
- [ÇEKİRDEK] `WORK_ORDER_TRACKED_FIELDS` yazan her yol aynı tx'te `recordWorkOrderFieldDiffTx`/`recordWorkOrderFieldChangesTx` çağırır; tip yalnız `setWorkOrderTypeTx`; numara doğuşta donar — gövdedeki `batchNumber` yalnız mevcutla aynıysa kabul, farklısı 409 `WORK_ORDER_NUMBER_FROZEN`.
- [ÇEKİRDEK] IN_PROGRESS WO'da genel Düzenle (PATCH/PUT) renk · en · sipariş bağını değiştiremez — 409 `WO_STARTED_USE_ACTION` + `details.field` (yol "Rengi Değiştir"/"Eni Değiştir"/"Sipariş Bağla"); rota adımı, kumaş, kat, özellik Düzenle'de kalır.
- [ÇEKİRDEK] Tablet düzeltmesi (renk · en · kat tipi · bağ kaldırma · kart yeniden basımı, renk önizlemesi `GET /:id/target-color/preview` yazmaz) `workorder:write` ∨ `mobile:is-emri-duzelt` ister; sebep kodu `WORK_ORDER_PLAN_CHANGE` kataloğundan (tanınmayan 400), hareket satırına düşer.
- [ÇEKİRDEK] `workorder:write` olmadan iptal yalnız hiç işlem görmemiş WO'da (PLANNED + başlamış adım / açık sevk yok) geçer, gerisi 409 `WO_CANCEL_PANEL_ONLY`.
- [ÇEKİRDEK] Tablette genel "Düzenle" YOK: "Düzelt" menüsü (Rengi Değiştir · Eni Değiştir · Kat Tipini Değiştir · Sipariş Bağla/Çöz · Kartı Yeniden Bas) tek amaçlı sebepli kartlar, yalnız `mobile:is-emri-duzelt` ∨ `workorder:write` ile; renk önizlemesi ve kısmi boya onayı kartta (409 tostu değil); Kat Tipini Değiştir (`PATCH /:id/fold-type`) yalnız katalog değeri yazar ve Tambur adımı başladıysa kilitlidir (409, kilit tx içinde yeniden ölçülür). · bekçi: `test_wo_fold_change` <sub>(arşiv:2026-11-09 Kat Tipini Değiştir bekçisi)</sub>
- [ÇEKİRDEK] Tablette iptal düğmesi yalnız hiç işlem görmemiş WO'da çizilir, gerisinde "panelden iptal edin" yazar.
- [ÇEKİRDEK] Yanlış okutulan top yalnız "Top Çıkar" ile (`POST /:id/rolls/:rollId/detach`, önizleme `GET /:id/detach-candidates`; `workorder:write` ∨ `mobile:is-emri-duzelt`): WO satır kilidi tx'in ilk ifadesi; işlem görmüş top 409 `ROLL_DETACH_PROCESSED` (yol Konumu Düzelt / Parti Düşür).
- [ÇEKİRDEK] Top çıkarınca WO'da top kalmaz ve adım başlamamışsa WO Planlandı'ya döner (`STATUS_CHANGED`, tetik `ROLL_DETACH`); Hareketler "Top çıkarıldı"yı stok defterinin ters satırından okur.
- [PROFİL] Okutmayla rota (`production.routeMode=SCAN`, varsayılan `SEQUENTIAL`): adım kararı TEK kaynak `helpers/okutmayla-rota.helper.ts` `planScanRoute` (Kurşun/KK `station-step-resolve`, Tambur `by-card`, `/api/scan-route` aynı kapıdan).
- [PROFİL] Okutmayla rota yazımı `workorder-scan-route.service` tek tx (WO satır kilidi → taze karar → ATLANDI claim → ekleme → top taşıma claim → defter `SCAN_ROUTE`/`SCAN_SKIP`), `clientToken` idempotent; atlanan adım SİLİNMEZ (`SKIPPED` + `skipReason=SCAN_SKIP`), kuyruk hareketi geri alınır.
- [PROFİL] Okutmayla rotada başka istasyonda iş sürüyorsa 409 `SCAN_ROUTE_OPEN_ELSEWHERE`, `scanNotSkippable` 409 `SCAN_ROUTE_MANDATORY_STEP`, renk veren adım 409 `SCAN_ROUTE_COLOR_STEP`; rotasız WO (`scanRouted`) yalnız SCAN iken doğar, topu adımsız bağlar.
- [ÇEKİRDEK] "Sonraki adım" (ATLANDI hariç) TEK tanım: `roll-step.helper` `nextLiveStep` / ikiz `nextLiveStepWhere` — kurşun/KK bitir, yeniden aç, önizleme ayrı yüklem yazmaz; "bitmiş say ve geç" `quality:write` | `mobile:kk2-kursun` ister, yoksa 403 `SCAN_ROUTE_CLOSE_FORBIDDEN`.
- [PROFİL] Belgeden WO açılışında rota TEK kapı `resolveFormWorkOrderRoute` (`POST /irsaliyeler/:id/is-emri`, tek + çok parti): rota yoksa SCAN'de rotasız (`scanRouted`), SIRALI'da onaydan ÖNCE 400 `GELEN_BELGE_ROUTE_REQUIRED` (onaylı ama WO'suz belge bırakma).
- [PROFİL] Onaydaki otomatik WO SCAN'de desensiz grubu da rotasız açar; rotasız açılışta rota kapsama kontrolü koşmaz (S10).
- [ÇEKİRDEK] Defter-öncesi geçmiş yalnız `scripts/backfill_workorder_events.ts` ile BİR KEZ (beyanlı audit göç istisnası): `channel=BACKFILL`, geçmiş an, künye `closeKind=BACKFILL` + "yaklaşık"; CREATED'lı WO'ya ve canlı defterin ilk satırından sonrasına yazılmaz.
- [ÇEKİRDEK] COMPLETED tx'inde kapanış künyesi (`freezeCloseSnapshotTx`) donar — küme `producedOutputWhere`, elle kapanışta dispozisyonlardan SONRA; künye güncellenmez, yeniden kapanış yeni sürüm; ekran "kapanıştaki"/"bugünkü" yan yana, künyeyi canlıdan hesaplamaz.
- [ÇEKİRDEK] Hareketler (`GET /work-orders/:id/events`) audit OKUMAZ: `work_order_events` + kendi defteri olan olaylar (bağ, hedef özellik, parti, fason sevk/kabul, Tambur kesimi, künye) KAYNAKLARINDAN dizilir, kopyalanmaz; başlık sunucuda, istemci ikinci sözlük tutmaz.
- [ÇEKİRDEK] Hareketlerde bilinmeyen grup süzgeci 400; ekran sütunları = Excel sütunları (`EVENT_COLUMNS`), Excel süzgeçteki listenin TAMAMI.
- [ÇEKİRDEK] Sipariş oluşturanı doğuşta: aktör `prepareOrderCreate`in ZORUNLU parametresi, TEK insert `withActor` ile `createdById`/`updatedById`, audit aktörü aynı alandan; her doğuş yolu (uç · hızlı · içe aktarma · gelen kutusu) bu dikişten; geçmiş NULL backfill edilmez.
- [ÇEKİRDEK] `Order.branchId` opsiyoneldir (Zod `.optional().nullable()`), zorunlu varsayan sorgu/tip yazma; bir sipariş TEK şubeye gider.
- [ÇEKİRDEK] WO kapaması YALNIZ terminal-guard'lı `completeWorkOrderIfStepsDone` (CANCELLED/SUPERSEDED asla COMPLETED olmaz — `notIn`); üretim çıktısı TEK KAYNAK `producedOutputWhere` (liste ÇIKAN = detay `producedRolls`); liste iş emri BAŞINA kümeyle okur (`resolveProducedOutputByWorkOrder`), sayı sayfa boyuna bağlı olmaz.
- [ÇEKİRDEK] Ölü stok TEK tanım: eşikten ESKİ ve spec'i SİPARİŞSİZ (kesişim); siparişsizlik SPEC düzeyinde (talebi aşan metraj), fiziksel top eşlenmez; iptal kalem talep SAYILMAZ.
- [PROFİL] İE detayı Kurşun Gramajı gelen belge önerisi `process-summary` yanıtının isteğe bağlı `deliveryNoteGramaj` alanından (ayrı uç/izin YOK; workorder:read, `entries[].processText` de; fiyat/sır taşımaz); kural `kurallar/gelen-belge.md`.
- [ÇEKİRDEK] Sipariş satırı üretim rengini (BEYAZ · SARI · YEŞİL · KIRMIZI) SAKLAMA; yalnız `services/helpers/order-line-production-state.helper.ts` `orderLineProductionState`ten toplu türet; hazırlık `ship-readiness` (`computeReadyWorks`)ten, top statüsünü yerelde okuma; istemci renk hesaplamaz.
- **[ÇEKİRDEK]** Başlamış İE'nin kurşun gramajı tabletten Düzelt → "Gramajı Değiştir" ile `PUT /:id/target-values` üzerinden değişir (`workorder:write` ∨ `mobile:is-emri-duzelt`; donmuş İE 409 `WORK_ORDER_PLAN_FROZEN`); uygulanmış topun gramajı değişmez, yanıt `warnings` sayıyla söyler, değişim İE hareket defterine FIELD_CHANGED `kursunGramaj` + sebep yazar; seçim kurşun gramaj ön-ayar düğmeleriyle (modal seçici kuralı liste seçimleri içindir). · bekçi: `test_wo_gramaj_duzelt` <sub>(arşiv:2026-11-06 tablet gramaj düzeltmesi)</sub>
- **[ÇEKİRDEK]** Tablet "Hedef değeri değiştir" (`PUT /:id/target-values`, tablet yolu = `workorder:write` yok ∨ gövde `correction: true`) yalnız İE'de OLAN kurşun dışı hedefin değerini değiştirir (ekleme/kaldırma/boş liste 403), sebep zorunlu (`WORK_ORDER_PLAN_CHANGE`), değerin adımı başladıysa 409 `TARGET_VALUE_STEP_STARTED` (adımı eşlenemeyen değer İE'nin ilk adımına bakar; kilit tx içinde yeniden ölçülür); adım eşlemesi ve kilit TEK kaynak `helpers/workorder-target-value-step.helper.ts` (İE detayı `targetValues[].edit` aynı fonksiyondan); kurşun gramajı bu kilitten muaftır. · bekçi: `test_wo_target_tablet_fix` <sub>(arşiv:2026-11-09 tablet hedef değeri düzeltmesi)</sub>
- **[PROFİL]** Rotasız Hızlı İE: `quick-start` gövdesi `scanRouted:true` yalnız SCAN'de (SIRALI 400 `SCAN_ROUTE_DISABLED`); açık kart listesi rotasız İE'yi YALNIZ `includeScanRouted=1` ile döndürür (tek where `scan-route-open-cards.helper.ts`, parametresiz yanıt bayt-aynı); seçim `/api/scan-route`ten, kapatma izni tek kaynak `scan-route-close.helper.ts`. · bekçi: `test_okutmayla_rota` §s <sub>(arşiv:2026-11-03 S15b)</sub>
- **[PROFİL]** Boş hedef kumaşı yalnız bu sırayla doldur: elle seçim > müşteri varsayılanı (`DeliveryNoteCustomerDefault`) > İE varsayılan stok kartı (`workorder.defaultTargetItemId`, tek okur/yazar `workorder-default-item.service.ts`, yazım yalnız `PUT /feature-flags/work-order-default-item`) > gelen belge fabrika varsayılanı; ayar boşken panel hedefsiz stoğa üretim bugünkü gibi 400, kullanılamaz kart 409 `WORK_ORDER_DEFAULT_ITEM_UNUSABLE` (başka karta sessiz düşme yok); düzenleme (`PUT /:id`) varsayılan uygulamaz. Bekçi `test_is_emri_varsayilan_stok` (arşiv 2026-11-06).
- **[ÇEKİRDEK]** İE hedef ürününü yalnız top doğurabilen türden (`ROLL_BEARING_ITEM_TYPES` = kumaş) kabul et: açılış ve hedef DEĞİŞİMİ `assertItemUsable(…, { workOrderTarget: true })` → 400 `WORK_ORDER_TARGET_ITEM_TYPE`; hedefi değişmeyen düzenleme opsiyonu vermez (kapı öncesi eski kayıt reddedilmez). · bekçi: `test_item_lifecycle_policy` §4 <sub>(arşiv:2026-11-26 G1 backend kapıları)</sub>
- **[ÇEKİRDEK]** Rotasız (adımsız) İE'nin Bağlı Toplar'ını (`GET /:id/rolls`) ve Gelen bloğunu (`incoming`) parti üyeliğinden çöz (`whereRollsOfWorkOrder`, `woMemberRootInput`); `inputRolls` sayımına dokunma · bekçi: `test_gelen_belge_parti_no_satir` §6 <sub>(arşiv:2026-11-10 İE detayı Gelen kartı)</sub>

### Tuzaklar

- [ÇEKİRDEK] `WorkOrderStep.status` türetilmiş, sedsiz; §20 mutabakatı yalnız `test_consistency.ts`te; §20 kırmızısı otomatik drift değil (tek topu sonradan iptal edilen COMPLETED adım PENDING'e çöker) — test süzmez, satır elle yorumlanır.

### Reçeteler

- [ÇEKİRDEK] Son bağ kaldırmada tek 400: hedef kumaşı NULL ORDER WO; sipariş iptali `UNLINK_ONLY` kalan bağ 0 ise STOK'a döndürür (CANCELLED/SUPERSEDED hariç, `targetItemId NOT NULL`); geçmiş tutarsızlık migration DEĞİL, dry-run `fix_workorder_type_from_links.ts --apply`.
- [ÇEKİRDEK] Mutabakat takvime bağlı DEĞİL: `npm test` (`run-all-tests.ts`) `test_consistency`i koşar, drift KIRMIZI; `consistency-check.sql` operatör için durur, mantık ÖNCE orada değişir; §10.2 3 aylık elle.
- [ÇEKİRDEK] Sipariş kalemi rengi genel update ile DEĞİL, dar uç `PATCH /orders/:id/lines/:lineId/color` ile (order:write + sebep + audit).

## Panel (Electron)

### Değişmezler

- [ÇEKİRDEK] `ApiResponse.warnings?: string[]` engel olmayan nottur, üç tipte de var (backend api.types.ts, Electron/mobil api.ts); istemci toast basar, akışı durdurmaz.
- [ÇEKİRDEK] Toplu belge listesi TEK KAYNAK `GET /work-orders/:id/documents`; ekran belge türü VARSAYMAZ; atlanan sessiz değil (belgesiz WO · listesi/HTML'i alınamayan · birleştirilemeyen AYRI raporlanır); saf Electron.

### Tuzaklar

- [ÇEKİRDEK] `ReworkRollsDialog` fason firma seçicisi LOAD-BEARING (firma çözülemezse backend sevki SESSİZCE atlar); firma `stepPlanning` overlay'iyle gider, buton metni aynı yüklemden (`willDispatch`); fason modülüne bağımlı uyarı.

### Kararlar

- [ÇEKİRDEK] Yeni WO TEK girişten: Üretim › Terbiye › "Terbiye İş Emri oluştur" (karo + palet; liste "Yeni" aynı) → seçici 1. satır Standart (yalnız Terbiye), 2. satır Özel = `isWorkOrderShortcut` şablonları (`shortcutOrder`); dokuma iş emrini bu seçiciye koyma (Dokuma › "Dokuma İş Emri oluştur", `dokuma.md`); özel seçenek yoksa seçici atlanır (`oie/secici-kural.ts`). <sub>(arşiv:2026-11-23 İE ayrımı)</sub>
- [ÇEKİRDEK] Kısayol rota UYGULANMIŞ Terbiye formunu açar, "Belge okut" formun üstünde (ayrı mod ekranı yok); kayıt `formApproval`a göre (WITH_WORK_ORDER → `POST /irsaliyeler/:id/is-emri`, değilse taslak + ayrı onay).
- [PROFİL] İE oluştur/düzenle sayfasına açık geri hedefi verme (geri = sekme geçmişi, yoksa kırıntı üstü); "Özel" bölümü izinliye "+ Yeni özel terbiye iş emri" kartı taşır ve kart izinliye seçiciyi gösterir (özel tanımın menüden bulunan yolu).
- [PROFİL] Kurşun adımında özellik + gramaj + makine TEK "Kurşun ayarları" kutusunda; seçim adım çipinde ve önizlemede yazar ("Hedef yok" yazılmaz).
- [ÇEKİRDEK] Masaüstü 'Üretime Al / Yeniden Üretime Al' ÜÇ sekmede (RAW_STOCK · SEMI_FINISHED · FINISHED_STOCK; fark başlık/toast, `reworkMode`).

## Tablet (mobil)

### Değişmezler

- [ÇEKİRDEK] Mobil ayna `canUnlinkOrderLine(type, linkCount, hasTargetItem=true)` → `{allowed, reason, becomesStock}`; ikinci kural kümesi DEĞİL, son söz backend (yarışta 400 toast); `hasTargetItem` bilinmiyorsa engellemez.
- [ÇEKİRDEK] Hızlı İş Emri okutma kararı SAF yüklem `scanClassify`; SIRA load-bearing: iptal → statü → çuval/sevkiyat → kumaş kilidi; `RollPickerModal.scopeTabs` sekme anahtarı sorgu anahtarına GİRMELİ.
- **[ÇEKİRDEK]** Tek parça (kökü gelen belgenin ARABA satırı) müşteri kumaşını tablet İE detayında top diye listeleme: metre Gelen kartında, Bağlı Toplar açıklama yazar, biçim `incoming.arrivalForm`; top top gelende liste aynen · bekçi: `workOrderDetailView.test.ts` · `WorkOrderIncomingCard.test.tsx` <sub>(arşiv:2026-11-10 İE detayı Gelen kartı)</sub>

### Kararlar

- [ÇEKİRDEK] Tablet İE formunda mal sahibi Kendi üretim iken gelen belge taslağı AÇMA; kayıt `quick-start` + `ownGoods` (topsuz açılır, emanet top 400 `WO_OWN_GOODS_CONSIGNED_ROLL`); "Fason İş Emri" ibaresinin tek ölçütü `type === 'CUSTOMER_GOODS_SERVICE'` (arşiv 2026-11-09).
- [PROFİL] Kamera: Refakat Kartı, top barkodu, iş emri QR (`expo-camera` CameraView; `expo-barcode-scanner` kullanma).

## Geçersiz kılınan kurallar — bunlara UYMA

- 'ORDER_PRODUCTION son bağ 400' KALKTI: son bağ kalkınca WO STOK'a döner; tek 400 hedef kumaşsız WO.
- 'Yeniden Üretime Al Ham Stok'ta gösterilmez' KALKTI: buton üç sekmede.
- 'Tablet bitmiş topu okutamıyor' KAPANDI: `status !== 'STOCK'` elemesi yok, karar `scanClassify`ta.
- `assertRouteCoversTargets` (create/replace 400) KALKTI: üç yol `collectRouteCoverageWarnings`.
- 'psql consistency-check.sql 3 ayda bir' KALKTI: `test_consistency` her `npm test`te (§10.2 elle kalır).

## Çözülmüş çelişkiler

- §20 SQL ve `roll-step.helper` CANCELLED topu birlikte dışlar; tek topu iptal edilen COMPLETED adımda ikisi de PENDING der — drift değil, kırmızı elle yorumlanır.

## Açık sorular

- Rota kapsaması oluşturma↔düzenleme asimetrisinin kalan kısmı belirsiz; §20 kör noktası testte süzülmüyor; Electron/CLAUDE.md 'API Kontratı' `warnings`/`CursorPaginatedResponse` taşımıyor (doküman borcu).

## Doğrulama turu ekleri (eski CLAUDE.md ↔ yeni yapı karşılaştırması, 2026-09-05)

- [ÇEKİRDEK] Türetilmiş alan mutabakatı ikiz çift: `consistency-check-derived.sql` + `test_consistency_derived.ts` §21–§26 (`--probe`; §26 bilgi, §26b `PLAN_GATE_SINCE`).

## Bekçiler — bu alana dokununca koş

`cd Teks-Erp && npx tsx scripts/run-all-tests.ts <ad-parçası>` · Electron `npx vitest run <yol>` · mobil `npx jest <yol>`. Ne ölçtükleri: `Teks-Erp/docs/BEKCI-HARITASI.md` (⚠️ = bayatlık şüphesi).

Backend: `test_produced_output_resolve`, `test_ie_liste_metre`, `test_workorder_customer_goods`, `test_attached_rolls_select`, `test_gelen_belge_parti_no_satir`, `test_order_line_production_state`, `test_is_emri_gramaj_onerisi`, `test_batch_drop`, `test_batch_redye_three_paths`, `test_batch_split_new_wo_modes`, `test_branch_no_empty`, `test_client_token_idempotency`, `test_consecutive_fason`, `test_consistency`, `test_consistency_derived`, `test_customer_branch`, `test_customer_scorecard`, `test_data_integrity_gaps`, `test_master_data_archive_gate`, `test_demand_analysis`, `test_denetim_s2_paketi`, `test_direct_ship_fason`, `test_direct_ship_scenarios`, `test_dispatch_allocation_fresh`, `test_dispatch_claim_step_match`, `test_dispatch_cross_wo_batch_guard`, `test_dispatch_without_color`, `test_e2e_full_flow`, `test_fason_desk_dispatch`, `test_fason_open_dispatch_semantics`, `test_fason_step_note_flow`, `test_fason_wrong_station_guidance`, `test_filter_multi_select`, `test_finalize_last_step`, `test_helpers`, `test_hide_cancelled_lists`, `test_import_idempotency`, `test_input_rolls_directship`, `test_kanban_card_projection`, `test_kursun_bypass`, `test_kursun_bypass_repoint`, `test_manual_move`, `test_manual_move_backflush`, `test_manual_move_fason_receive`, `test_manual_move_field_continuity`, `test_manual_move_qc_reversal`, `test_mobile_order_permission`, `test_open_order_coverage`, `test_open_orders_search`, `test_order_alias_promote`, `test_order_cancel_card_dirty`, `test_order_cancel_reason`, `test_order_cancellation`, `test_order_filter_batch_check`, `test_order_filter_wostate`, `test_order_intake`, `test_order_leadtime`, `test_order_line_cancel`, `test_order_line_scope_single_source`, `test_order_line_unit_ledger`, `test_siparis_satir_toleransi`, `test_order_lines_available`, `test_order_number_override`, `test_order_shipments`, `test_order_stats`, `test_p2_api`, `test_p2_kk2reopen`, `test_p2_order`, `test_phase0_quickwins`, `test_phase1_uretim_hardening`, `test_phase3_stok_hardening`, `test_phase4_fason_hardening`, `test_phase5_kartela_hardening`, `test_produced_buckets`, `test_property_targetable`, `test_quick_start_wo`, `test_quick_start_own_goods`, `test_quickstart_dispatch`, `test_quickstart_dispatch_api`, `test_race_conditions`, `test_raw_sale_quick_order`, `test_reports`, `test_rescue_stuck`, `test_roll_cancel_step_recompute`, `test_roll_label_cut_seed_snapshot`, `test_roll_movement_revoke`, `test_roll_po_line_trace`, `test_route_skip_warning`, `test_route_template_fason`, `test_sack_pool_lifecycle`, `test_semi_finished_surfaces`, `test_shipment_doc_customer_name`, `test_shipment_order_ledger`, `test_shipment_scorecard`, `test_shipment_undo_dispatch`, `test_spec_availability`, `test_split_card_lineage`, `test_split_per_roll`, `test_station_capability_flags`, `test_stock_label_no_customer_inference`, `test_stock_scorecard`, `test_tambur_finalize_wo_guard`, `test_tambur_manual_batch`, `test_tambur_manual_field`, `test_tambur_manual_roll`, `test_tambur_plan_gate`, `test_tambur_undo`, `test_token_replay_cancelled`, `test_wo_branch_redye`, `test_wo_branch_split`, `test_wo_cancel_disposition`, `test_wo_cancel_fason`, `test_wo_color_change_lock`, `test_wo_fason_quick_receive`, `test_wo_input_attach_window`, `test_wo_input_detach_reattach`, `test_wo_manual_complete`, `test_wo_route_coverage_goods`, `test_wo_target_color_guard`, `test_wo_mixed_color_guard`, `test_wo_terminal_guard`, `test_wo_terminal_race`, `test_wo_warehouse_attach`, `test_workorder_documents`, `test_workorder_order_link`, `test_order_link_unlink`, `test_workorder_search`, `test_workorder_customer_owner`, `test_workorder_event_ledger`, `test_workorder_event_yazar`, `test_workorder_close_snapshot`, `test_workorder_timeline`, `test_workorder_event_fields`, `test_wo_started_edit_gate`, `test_wo_tablet_correction`, `test_wo_roll_detach`, `test_backfill_workorder_events`, `test_wo_batch_add`, `test_workorder_location`, `test_workorder_location_rotasiz`, `test_wo_place_filter`, `test_okutmayla_rota`, `test_order_destination_frozen`, `test_order_destination_backfill`, `test_gelen_belge_formdan_is_emri`, `test_gelen_belge_oto_is_emri`, `test_audit_okuma_kaynagi`, `test_is_emri_varsayilan_stok`, `test_wo_gramaj_duzelt`, `test_wo_fold_change`, `test_wo_target_tablet_fix`, `test_is_emri_malzeme_veren`, `test_workorder_order_allocation`, `test_list_allocation_columns`, `test_work_order_note`

İstemci: `WorkOrderIncomingCard.test.tsx`, `WorkOrderDocumentsSheet.test.tsx`, `fixSheetFooter.test.tsx`, `workOrderDetailView.test.ts`, `incomingScans.test.ts`, `StatusBadge.snapshot.test.tsx`⚠️, `orderPlan.test.ts`, `DeliveryNoteGramajHint.test.tsx`, `LinkedWorkOrdersCard.test.tsx`, `OrderLineAtpHint.test.tsx`, `OrderLineWoChips.test.tsx`, `OrderShipmentsCard.test.tsx`, `orders-layout.guard.test.tsx`, `orders-regime.test.ts`, `work-order-rollup.test.ts`, `ReworkRollsDialog.test.tsx`, `ShipmentOrderSelect.test.tsx`, `DirectShipModal.test.tsx`, `WorkOrderCompleteDialog.test.tsx`, `batch-merge-confirm.test.ts`, `cancelDecisions.test.ts`, `OrderLinksV3.test.tsx`, `order-fulfillment.test.ts`, `subcontractorDefault.test.ts`, `useTebdilWizard.test.tsx`, `workOrderPrefill.test.ts`, `production-regime.test.ts`, `BarcodeScannerView.test.tsx`, `ScannerRollStrip.test.tsx`, `reworkPayload.test.ts`, `scanClassify.test.ts`, `canUnlinkOrderLine.test.ts`, `WorkOrderEventsTable.test.tsx`, `closeSnapshotDiff.test.ts`, `events.test.ts`, `WorkOrderRecentEvents.test.tsx`, `location.test.tsx`, `StatusLocationFilter.test.tsx`, `WorkOrderAddBatchSheet.test`, `AddBatchDialog.test`, `WorkOrderFixSheet.test`, `workOrderFix.test`, `WorkOrderDetachSheet.test`, `item-unit.test.ts`, `giris.test`, `belge-kayit.test`, `form-geri.test`, `KursunStepFields.test`, `RouteStepDetail.parambox.test`, `order-allocation.test.ts`, `AllocateOrderLinksDialog.test.tsx`, `PlanningNoteCard.test.tsx`

## Arşiv notları (tam metin, gerekçe ve ölçüm)

- Giriş noktası (2026-08-04) · iş emri tipi bağın aynası (2026-08-21) · bitmiş kumaş tekrar bağlama ve mobil Yeniden Üretime Al (2026-08-25) · "Şu an nerede" (2026-10-24): `docs/history/arsiv/` ilgili ay dosyaları; tam liste ayrıntıda.

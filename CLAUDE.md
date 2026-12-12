# TeksERP — Monorepo Kökü

> Her oturumda yüklenir; yalnız ÇEKİRDEK'i ve alan haritasını taşır. Alan kuralları `docs/kurallar/<alan>.md` (dokunmadan ÖNCE oku), karar hikâyeleri `docs/history/arsiv/<YYYY-MM>.md`.
>
> **Tek gövde, çok fabrika:** [ÇEKİRDEK] her kurulumda aynı; [PROFİL] bayrak/veriyle değişir. Ölçüt: `docs/design/MODUL-BAYRAK-TASARIM.md` §0, §11, §12.

Tekstil fabrikası ERP'si; alt proje kuralları tablodaki `CLAUDE.md` yollarında:

| Proje | Stack | Port | Kural dosyası |
|---|---|---|---|
| `Teks-Erp/` | Express 5 + Prisma 7 + PostgreSQL backend | 4000 | `Teks-Erp/CLAUDE.md` |
| `Electron/` | Electron 42 + React 19 + Vite yönetim paneli | 5174 | `Electron/CLAUDE.md` |
| `mobil/` | Expo 54 Android tablet (yatay) + telefon (dikey) — saha | — | `mobil/CLAUDE.md` |
| `satici/` | Lisans sunucusu + portal; VDS'te, fabrikaya kurulmaz | 4610 · 4613 | `satici/sunucu/CLAUDE.md`, `satici/web/CLAUDE.md` |
| `patron/sunucu/` | Patron bulutu sunucusu; VDS'te; tesis başına ayrı DB | 4620 | `patron/sunucu/CLAUDE.md` |
| `patron/uygulama/` | Expo 54 patron uygulaması (tel tipleri `patron/sunucu/src/wire/api.ts`in bayt-eşit aynası) | — | `patron/uygulama/CLAUDE.md` |
| `Teks-Erp/native/lisans-cekirdek/` | Rust + napi-rs lisans çekirdeği (`.node`, backend paketinde) | — | `Teks-Erp/native/CLAUDE.md`, `…/lisans-cekirdek/CLAUDE.md` |
| `okuma/` | Python + FastAPI yerel okuma servisi (gelen belge OCR) | 8765 | `okuma/CLAUDE.md` |

**Dallanma:** `feature/*` → `main`; müşteri dalı yok, fark yalnız bayrak profilinde; `if (musteri === 'X')` yasak; sürüm başına tek paket (`genel.md`). Üretim akışı (referans profil) ve "rota adımı mı, ayrı varlık mı" ölçütü: `docs/README.md` § Üretim akışı.

## Çekirdek değişmezler

### Veri ve defter
- PRODUCTION canlı ve tekil değil: `migrate reset` / reseed / toplu `DELETE` yasak; migration geri alınamaz; düzeltme script'i dry-run varsayılan, `--apply` öncesi kaydı listeler; şema provası en eski canlı dump'ta (`deploy-kurulum.md`).
- Her modelde UUID PK + `createdAt`/`updatedAt`; `DateTime` → `@db.Timestamptz`, UUID → `@db.Uuid`. Fabrika günü ve her görüntü/basım saati fabrika dilimindendir, tek kaynak `src/constants/time.ts` (istemcide `src/lib/factory-time.ts`); dilim tarihli dönemler defteridir, geçmiş etkilenmez; çıplak `DATE_TRUNC`/`AT TIME ZONE`/dilim literal'i yasak (`raporlar.md`).
- DEFTER-ÖNCELİKLİ: durum tablosu "şu an ne", defter "ne oldu" — "ne oldu" asla değişmez. Yalnız soft delete; hard delete iki sınıf (saf yapılandırma pivotu replace'i · deftere hiç yazmamış taslak); diğer her "sil" durum geçişidir. Defter testi: satır silinince raporlanan sayı değişmiyorsa defter değildir (audit arşivlenir, telemetri bekçi izniyle budanır) — `defter.md`.
- Her CUD → `AuditService.log()`; muafiyet `AUDIT_EXEMPT_MODELS`te beyanlı; audit best-effort, tx dışında ve yalnız ayak izidir: `SystemLog`dan karar/sayı/durum türetilmez (`test_audit_okuma_kaynagi`).
- Sevk rakamı her yüzeyde brüt; iade ayrı belgeyle; storno ≠ iade. Defter kronolojisi `createdAt` (belirlenimli artar; "en son" okuyucusu eşitlik bozucusuz yazılmaz); ters kayıt bugüne; ileri kaynağın `scripts/lib/defter-beyan.ts`te beyanlı ters mekanizması olur; geri alma ileri kaydı ne siler ne değiştirir — `defter.md`, `sevkiyat.md`.
- Beş sağlamlık sınıfı (iki tarih · ters yol · kilit sırası · çift yüklem · tek kaynak satır) — `finans.md`. Ölü top kümesi `K18_DEAD_STATUSES`; `finalizedAt`/`statusChangedAt` damgasını DB trigger'ı yazar.
- Yıkıcı işlemde backend preview ucu, arayüz etkilenen HER kaydı listeler, per-record seçim. Validation mesajı Türkçe; i18n kurulmaz.

### Eşzamanlılık
- Durum geçişi atomik claim: `updateMany WHERE {id, beklenen-durum}` + `count===0 → 409`; `findUnique→if→update` yasak; `tx.*` + `Promise.all` yasak.
- Advisory kilit tx'in ilk ifadesi; her uzayın tek sahibi, envanter `helpers/period-guard.helper.ts` başlığında, `test_advisory_lock_namespaces` ölçer (`docs/standart/ESZAMANLILIK.md`); çok kilit deterministik sırada; PG 40P01/40001 → 409.
- Durum ↔ sayaç çiftinde iki yazar da karşı koşulu atomik WHERE'ine koyar + DB CHECK seddi.
- İdempotency: kayıt yaratan uç `clientToken @unique`; token mantıksal deneme başına, yalnız belirsiz hatada (ağ/zaman aşımı/5xx) yapışır; replay dört durumlu, tek boğaz `helpers/token-replay.helper.ts` (`kk1.md`).

### Tek kaynak ve ayrışan yüzey
- Aynı soruyu cevaplayan koşul tek helper'da, AST bekçisi korur; bellek-içi yüklem ↔ Prisma parçası boğaz-ikizdir (`stepCanApplyQuality` ↔ `QUALITY_STATION_WHERE`).
- Liste + cursor + özet şeridi tek where'den; süzme sunucuda; id filtresi `readIdCondition`/`readFilterList`'ten (`filtre-liste.md`).
- Enum değeri, bayrak, route+izin eklemek reçeteli iştir (`docs/RECETELER.md`); istemci gövde katmanı sessiz allowlist'tir — alan iki uçta eklenir; müşteri belgesinde iç kolon OPT-IN.
- `BaseController` modelinde yeni skaler kolon aynı anda yazılabilir alandır — olmamalıysa açıkça kapat (`docs/standart/BACKEND-HTTP.md`).
- Numara doğuşta materyalize edilir; biçim `number_series` tablosunda, değişim yalnız yeni elemanı etkiler (`numaralandirma.md`).
- Master veride kimlik ile rol ayrılır (rol bayraktır); cari hesap tek kimliğe, XOR'lu çift bağ yasak; canlı referanslı ana veri pasife alınamaz (`docs/standart/MASTER-VERI-TASARIMI.md`).

### Kapılar ve sözleşme
- FAIL-CLOSED: tanınmayan kapsam 400, çözülemeyen şablon 400/404, izin guard'ı anahtar-kapsamlı, önbellekte TTL tazeliktir geçerlilik değil.
- Hata kodu `details.code` (`body.code` hep undefined); kapalı modül 403 `MODULE_DISABLED`; `clientType` güvenlik sınırı değil. Müşteri yerindeki sunucuya GELEN port açılmaz (HTTPS 4443, API 127.0.0.1); bizim bulut/demo sunucumuz istisna (`kesif-cihaz.md`).
- Yetenek "VAR" = motor + çıkış yüzeyi + izin ataması; izin kataloğu koda, atama panele; SoD kümesi (`shipping:invoice`, `shipping:undo-dispatch`, `roll:manual-adjust`, `gelen-belge:approve`) yalnız Muhasebe/Süpervizör; süperadmin rol değil (`yetki-izin.md`).
- Yeni bayrağın varsayılanı = bugünkü davranış (ölçülerek); çıkışsız kapı üreten bayrak açılmaz. Rota kapsaması kategoride uyarır (`ApiResponse.warnings`), özellikte sert (`rota-renk.md`).
- Lisans kapısı fabrikayı aniden durdurmaz; veri erişimi hep açık (`lisans.md`). Dışarı giden her istek kurulum anahtarıyla imzalanır; bulut hesap yapmaz (`patron-bulutu.md`).
- İş emri yalnız üretimi yönetir; tartı/paket/sevkiyat yük birimine (çuval/araba/dökme) bağlanır; top↔sipariş bağı yok, karşılama `SackAllocation` ile sevk anında (`is-emri.md`).

### Dağıtım, süreç, sır
- Backend önce, panel + tablet sonra; sözleşme kıran değişiklikte "eski istemci ne yapar" cevaplanır; `minVersion` yalnız gerçek kırılmada. Sürüm notu taslağını Claude yazar, kullanıcı terfide onaylar; müşteri kodu argümandan, kanal kimliği `deploy/kanallar.json` (`surum-yayin.md`). Commit edilmemiş migration prod'da sessiz eksiktir (`deploy-kurulum.md`).
- Backend tek process: `pkill -f "tsx src/server.ts"` yasak, ikinci Node süreci yasak. Donanım polling backend'e girmez; uydurulmuş değer `source:'SIMULATED'` ile gider (`kesif-cihaz.md`).
- Sır hijyeni: parola/PIN/TOTP/ayar şifresi repoya, log'a, sürüm notuna, audit yüküne girmez; `quickPin` ve kart kodu DB'de yalnız HMAC özeti (`superadmin.md`). Yeni paket eklemeden önce onay.
- Karar notu: `/karar-notu` skill'i (arşiv + alan dosyasına tek kural satırı). Kod yorumu 1–3 satır neden söyler.

## Yasaklar

Tam liste `docs/KOD-KURALLARI.md` § Yasaklar (mekanik olanlar `Teks-Erp/eslint.config.mjs` + kapı mandalları). En çok ısıranlar: `migrate dev` düz koşum (yalnız `--create-only`, `DropForeignKey` satırları silinir) · route/controller'da `prisma` import · `notIn: []` · `body.code` okumak · `toLocaleUpperCase("tr")` · yeni izin kodu için migration · davranış bayrağını profile koymak · süperadmin kimliğini JWT'ye koymak.

## Alan dizini — dokunmadan önce `docs/kurallar/<alan>.md`

defter · sevkiyat · fason · tambur · top-duzeltme · kk1 · kursun · is-emri · rota-renk · kalite · dokuma · parti · yari-mamul · refakat-karti · belge-etiket · gelen-belge · bildirim · mukerrer · numaralandirma · sebep-katalogu · kesif-cihaz · surum-yayin · deploy-kurulum · modul-bayrak · superadmin · yetki-izin · filtre-liste · raporlar · finans · maliyet · patron-bulutu · lisans · genel. Özetler `docs/kurallar/README.md`; belge haritası `docs/README.md`.

## Çalışma düzeni

- Döngü, test DB aracı, kapı kurgusu, ağır koşum, alt ajan istem şablonu: `docs/GELISTIRME-DONGUSU.md`. Ana ağacın `.env`i FABRİKA VERİSİDİR — bekçi koşulmaz, kopyalanmaz; oturum `node scripts/test-db.mjs ac tekserp_<oturum>_test` açar.
- Ajan yalnız kendi alanının bekçilerini koşar (`/bekci-kos <alan>`; harita `Teks-Erp/docs/bekci-harita/`); görünüm işinde (yerleşim, metin) yalnız dokunulan dosyaların testleri + tsc + lint. Tam set CI'da (push → yeşil → iniş). Yeni bekçi negatif sondayla doğrulanır (`docs/RECETELER.md` § Yeni bekçi).
- Commit kapısı `node scripts/hooks-kur.mjs` (izole worktree'de koşar); yeni mandal kendi dosyalarına, yeni dosya dizinin bütün tarayıcılarına koşturulur; kaçış yalnız `TEKSERP_HOOK_SKIP=1`.
- İş kapanınca (commit/push · sürüm · alan değişimi) `/clear`; tarama işi alt ajana. Model ve efor işe göre seçilir; Mac aynı anda en fazla 3 yazan ajan taşır.
- PR birleştirme: CI tam yeşil + mergeable → `gh pr merge --squash`.

## Compact instructions

- Koru: dal + son SHA, değişen dosya listesi, koşulan bekçiler ve kırmızılar, test DB adı, açık kararlar, sıradaki adım.
- At: dosya içerikleri, araç çıktıları, geçmiş hata metinleri (yalnız sonucu kalır).
- PLAN dosyası varsa yolunu tut, metnini taşıma.

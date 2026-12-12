# TeksERP — Backend (`Teks-Erp/`)

Express 5 + Prisma 7 + PostgreSQL. Domain kuralları kök `CLAUDE.md`; alan kuralları `docs/kurallar/<alan>.md`; desenler `docs/KOD-KURALLARI.md` + `docs/standart/BACKEND.md`; reçeteler `docs/RECETELER.md`; döngü `docs/GELISTIRME-DONGUSU.md`. Gerekçe ve ölçümler arşivde (2026-10-12 "CLAUDE.md kısaltma turu — Teks-Erp").

> `ARCHITECTURE.md` §7–§10 desen/gerekçe için okunur; envanter sayıları bayattır. **Sayıyı dokümana sabitleme**; kanonik kaynak `schema.prisma`, `permission-catalog.ts`, `role-template-catalog.ts`.

## Komutlar ve döngü

```bash
npm run dev                     # hot reload, port 4000; ajan/bekçi yolu: PORT=<port> npx tsx src/server.ts (hot reload YOK)
npm run build                   # tsc + scripts/build-araclar.mjs (dist/tools/*.cjs)
npm run seed · seed:fixtures    # temiz fabrika (yalnız admin) · iş fixture'ları
npm run prisma:generate         # şema değişince ZORUNLU
npm run prisma:migrate          # migrate deploy (dev DEĞİL)
npm run typecheck               # src/ · typecheck:scripts · *:plain = grep'lenebilir
npm test                        # productionDbGate + tip + migration kapısı + TÜM bekçiler (CI'da)
npx tsx scripts/run-all-tests.ts <ad-parçası>   # tek bekçi
```

- Pull sonrası: `npm install` → `prisma:generate` → `prisma:migrate`. Yeni migration kuralı kök § Yasaklar'da (`DropForeignKey` satırları FK'lar DEFERRABLE olduğu için silinir).
- Prisma komutları `Teks-Erp/` içinden koşulur.
- tsc "temiz" hükmü ÇIKIŞ KODUNDAN verilir; grep için `*:plain`.
- `.env`: `PORT`, `DATABASE_URL`, `JWT_SECRET`; DB adı PROFİL değeridir, koda/dokümana sabitlenmez.
- Yalnız kendi başlattığın PID'i durdur ya da ayrı port kullan (tek process kuralı kökte).

## Katmanlar

**Routes → Controllers → Services → Prisma**, alt katman atlanmaz. Controller'sız inline handler normdur: route içinde Zod parse + servise delege, iş mantığı serviste; controller yalnız master-data CRUD (`BaseController`) ya da ≥4 uçlu aile için açılır (ölçüt `docs/standart/BACKEND.md`). **route/controller'da `prisma` import YASAK** (ESLint). Lint kapsamı `src` + `scripts` + `prisma`; gerekçeler `eslint.config.mjs` başlığında.

- `controllers/` HTTP + Zod · `services/` iş mantığı, transaction, `AuditService.log()` · `routes/` Swagger JSDoc + `verifyToken` + `requirePermission` · `middlewares/` (dizin kanonik).
- Master data CRUD `BaseController` + `BaseService` (`searchFields`); liste/cursor/özet tek where `buildListWhere`.

## İzin ve rol — katalog koda, atama panele

- Yeni izin = `src/constants/permission-catalog.ts`'e TEK satır; boot uzlaştırması DB'ye getirir, KİMSEYE ATAMAZ; bekçi `test_permission_catalog.ts`. Migration YAZMA; uzlaştırma yalnız ekler. İstisna: Tam Yetki (ADMIN_FULL) şablonuna EKLENEN yeni izni, şablonun önceki bütün izinlerine süresiz sahip kullanıcıya açılışta yay — SoD izinlerini yayma, geriye dönük uygulama (`yetki-izin.md`).
- Rol şablonları aynı üçlü (`role-template-catalog.ts` + job + `test_role_template_catalog.ts`); `mode:"all"` yalnız "Admin (Tam Yetki)"; kimlik `code`; sistem rolü pasifleştirilir, sert silinmez; muaflar `ROLE_COVERAGE_EXEMPT`'te gerekçeli.
- Mobil uç kapısı `requireAnyPermission('<web-izni>', ...MOBILE_X)`; kategori `web` izinler `admin:*` ile GELMEZ. Ayrıntı `docs/kurallar/yetki-izin.md`.

## Veritabanı kuralları (her zaman)

Numaralar eski listeyle aynı (atıflar bozulmasın); 2, 6–10, 12, 13 genel alışkanlıktır, `docs/standart/VERITABANI.md` § 10'a taşındı.
1. Her `@relation` kolonuna `@@index`. 3. Partial index ham SQL migration ile; partial unique için şemada `@@unique`. 4. Şema-dışı nesne `scripts/test_db_invariants.ts` envanterine yazılır; kırmızıya tepki silmek değil. 5. Yüksek hacim tablolar cursor pagination; `MAX_OFFSET=10000`. 11. `tx.*` + `Promise.all` YASAK. 14. Canlıda index migration vardiya dışında; büyük tabloda migration başına `SET statement_timeout = 0;`.
- Elle migration `npx tsx scripts/apply-migration.ts <ad> [--apply]`; `migrate resolve --applied` SQL'in koştuğunu doğrulamaz. Ayrıntı `docs/kurallar/deploy-kurulum.md`.
- Zaman: her `DateTime` `@db.Timestamptz`; `PG_SESSION_OPTIONS` silinmez, `new Pool(` kuran her dosya geçirir; ham SQL'de çıplak `now()` (gerekçeli `-- tz-ok:`); fabrika günü `src/constants/time.ts`. Ayrıntı `docs/kurallar/raporlar.md`.
- Decimal kolonda JS float yok — DB-side increment ya da `Prisma.Decimal`.

## Operasyonel bakım (özet)

- `statement_timeout=50s` DB düzeyinde; yedek `backup.service.ts` (ön ekler yaşam döngüsüdür); geri yükleme backend'de DEĞİL; ölçülemeyen etkiye "ölçülemedi" yazılır, 0 değil. Ayrıntı `docs/kurallar/deploy-kurulum.md`.
- SystemLog arşivi otomatik; kalıcı sayaç `SystemLog`tan değil kolondan okunur. Mutabakat kırmızısında bölüm daraltılmaz.
- Bloat ölçümle (`index-health.sql`).

## Yeni endpoint ve yeni bekçi

- Yeni uç eklerken kontrol listesi: `docs/RECETELER.md` § "Yeni backend route + izin kodu" (sonundaki "Kısa kontrol listesi" dahil).
- Bekçi altyapısı `scripts/test_*.ts`; jest/vitest kurma. Yazım sözleşmesi `docs/RECETELER.md` § "Yeni bekçi"; **negatif sonda zorunlu**. Harita `Teks-Erp/docs/bekci-harita/<alan>.md`.

## Paketler

Yeni kütüphane `docs/standart/KUTUPHANELER.md`'ye karar kaydıyla girer (küme orada). `bonjour-service` 1.4.4 SABİT, tembel `require`. Paket `deploy/` ve `scripts/`i taşımaz; araçlar `dist/tools/*.cjs`.

## Sürüm gotcha'ları

Zod v4 `z.record(z.string(), z.unknown())` · Express 5 `req.params.id as string` · Prisma 7 şema değişince `prisma:generate` · şema motoru NATIVE (`docs/kurallar/deploy-kurulum.md`).

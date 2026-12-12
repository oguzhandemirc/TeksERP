---
name: electron-admin-page
description: TeksERP yönetim panelinde (`Electron/`) yeni bir CRUD sayfası iskeleti üretir. types/service/schema/columns/FormDialog/Page dosyalarını ayrı ayrı oluşturur, route ve (gerekirse) tanımlar kartını ekler. Tek satırda yüzlerce kod barındıran monolit sayfa yazmaz.
---

# electron-admin-page

Yeni admin CRUD sayfası eklerken bu skill'i kullan. Çıktı = 5–6 küçük dosya + router/tile güncellemesi.

## Soracakların

1. **Modül adı** (ör. `Customers`) ve route slug'ı (ör. `definitions/customers`)
2. **Backend endpoint** (ör. `/api/customers`)
3. **Permission kodu** (ör. `customer:read`, `customer:write`)
4. **Alanlar** — her alan için: ad, tip (string/number/boolean/date/select), zorunluluk, validasyon
5. **Giriş noktası:** Tanımlar hub'ı karosu mu (`tile-config.ts`; izin listesi route ile birebir), yoksa komut girdisi mi (`src/components/layout/command-entries.ts`)? Sidebar'a satır eklenmez (`Electron/CLAUDE.md` § Sayfa kalıpları).

## Üreteceğin dosyalar

```
src/pages/<Module>/
├── types.ts                      # Backend modeli interface
├── service.ts                    # createCrudService<T>("/api/...")
├── schema.ts                     # zod schema + defaults
├── columns.tsx                   # ColumnDef<T>[]
├── <Module>FormDialog.tsx        # EntityFormDialog wrapper
└── <Module>Page.tsx              # <CrudPage<T>> sarmalayıcısını props ile yapılandırır
```

Ardından şunları **güncelle**:
- `src/routes/content-routes.tsx` — yeni route eklemesi `<ProtectedRoute requirePermission="...">` ile (`src/router.tsx` yalnız oturum-dışı router'dır)
- Backend `src/constants/screen-catalog.ts` — HER route için manifesto girdisi (`modul` zorunlu; bekçi `test_screen_catalog.ts`)
- (Tanım modülüyse) `src/pages/Definitions/tile-config.ts` — yeni kart girişi

## Kurallar

- Satır tavanı: dosya ≤300, `<Module>Page.tsx` ≤200, `<Module>FormDialog.tsx` ≤200 (`Electron/CLAUDE.md` § Sayfa kalıpları). Form 5+ alan içeriyorsa form sub-bileşenlere böl.
- `<Module>Page.tsx` **orkestrasyonu yazmaz** — onu `<CrudPage<T>>` (`components/layout/CrudPage.tsx`) yapar (state, mutation, dialog açma, tablo, silme onayı). Sayfa yalnızca props verir. Tablo/form/kolon mantığını sayfaya gömme.
- `useCrudMutations` mutation'ında `onError` toast EKLEME — `apiClient` zaten gösteriyor.
- `any` yasak. Backend tipi belirsizse önce `Teks-Erp/prisma/schema.prisma` veya `Electron/src/types/`'ten doğrula.
- Yeni paket eklemen gerekiyorsa **önce kullanıcıdan onay al**. Paket kümesi ve karar kaydı `docs/standart/KUTUPHANELER.md` §2.2.
- Sidebar'a doğrudan satır ekleme — Tanımlar hub'ından geçer.

## İskelet Şablonları

### types.ts
```ts
export interface <Module> {
  id: string;
  /* alanlar */
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}
```

### service.ts
```ts
import { createCrudService } from "@/services/crudService";
import type { <Module> } from "./types";
export const <module>Service = createCrudService<<Module>>("/api/<endpoint>");
```

### schema.ts
```ts
import { z } from "zod";
export const <module>FormSchema = z.object({ /* alan -> z.* */ });
export type <Module>FormValues = z.infer<typeof <module>FormSchema>;
export const <module>FormDefaults: <Module>FormValues = { /* defaults */ };
```

### columns.tsx
```tsx
import type { ColumnDef } from "@tanstack/react-table";
import type { <Module> } from "./types";
export const <module>Columns: ColumnDef<<Module>>[] = [ /* sütunlar */ ];
```

### `<Module>FormDialog.tsx`
`EntityFormDialog<<Module>FormValues>` wrap'i — her alan için `<FormField>` + uygun input.

### `<Module>Page.tsx`
`<CrudPage<T>>` (`components/layout/CrudPage.tsx`) sarmalar — `useDataTable` / `useCrudMutations` / `DataTable` / `ConfirmDialog` / `PermissionGate` orkestrasyonu bu bileşende. Sayfa yalnızca props geçer: `title`, `service`, `columns`, `queryKey`, `writePermission`, `renderForm={({...}) => <<Module>FormDialog .../>}`. `pages/DefectTypes/DefectTypesPage.tsx`'i referans olarak izle.

## Doğrulama

İş bittikten sonra:
- [ ] Yeni route hash URL'de açılıyor mu?
- [ ] Tablo backend'den veri çekiyor mu?
- [ ] Yeni/Düzenle/Sil akışı çalışıyor mu?
- [ ] Permission kontrolü doğru mu? (yetkisiz kullanıcı butonu görmüyor)
- [ ] Satır tavanları (dosya 300 · Page 200 · FormDialog 200) aşıldı mı?

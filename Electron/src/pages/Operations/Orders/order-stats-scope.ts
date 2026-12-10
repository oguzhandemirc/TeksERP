/**
 * Özet şeridinin kapsam etiketi ("hangi kümeyi sayıyorum?"). "AÇIK SİPARİŞLER" yalnız tamamlananlar
 * VE iptaller gizliyken doğrudur; durum filtresi seçiliyse sunucu gizlemeyi uygulamaz
 * (`hidden-status.helper`), o zaman etiket "TÜM"e döner.
 */
export function orderStatsScopeLabel(sp: URLSearchParams, opts: { hideCompleted: boolean; showCancelled: boolean }): string {
  if (sp.get("dateFrom") || sp.get("dateTo")) return "SEÇİLİ TARİH ARALIĞI";
  if (opts.hideCompleted && !opts.showCancelled && !sp.get("filter[status]")) return "AÇIK SİPARİŞLER";
  return "TÜM SİPARİŞLER";
}

/** `useDataTable` + özet şeridine giden gizleme bayrakları — ikisi AYNI nesneyi alır (tek where). */
export function orderHideFilters(base: Record<string, string>, hideCompleted: boolean): Record<string, string> {
  return hideCompleted ? { ...base, hideCompleted: "true" } : base;
}

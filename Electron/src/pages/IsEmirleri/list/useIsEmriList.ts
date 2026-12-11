// Birleşik liste sorgusu: süzme + cursor + özet SUNUCUDA, tek yanıttan (özet ilk sayfadan okunur, istemcide toplanmaz).
import { useInfiniteQuery } from "@tanstack/react-query";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { IS_EMIRLERI_QUERY_KEY, isEmriService } from "../service";
import type { IsEmriStatusFilter, IsEmriTur } from "../types";

export interface IsEmriFilters {
  tur: IsEmriTur;
  q: string;
  durum: IsEmriStatusFilter;
  from: string;
  to: string;
}

export const DEFAULT_FILTERS: IsEmriFilters = { tur: "TUMU", q: "", durum: "ACIK", from: "", to: "" };
const PAGE = 50;

export function useIsEmriList(f: IsEmriFilters) {
  const query = { ...f, q: useDebouncedValue(f.q) };
  const q = useInfiniteQuery({
    queryKey: [IS_EMIRLERI_QUERY_KEY, "list", query],
    queryFn: ({ pageParam }) => isEmriService.list({ ...query, cursor: pageParam, limit: PAGE }),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
  const rows = (q.data?.pages ?? []).flatMap((p) => p.items);
  return { q, rows, summary: q.data?.pages[0]?.summary };
}

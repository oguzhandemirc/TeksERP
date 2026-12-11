// Yatay kayan geniş tabloda boş durumu görünür alanın ortasında tutar (telefonda yazı ekran dışına taşmasın):
// genişlik kaydırma kabının görünür genişliğiyle sınırlı, sola yapışık. Tablo dar ise davranış değişmez.
import { useEffect, useRef, useState, type ReactNode } from "react";

export const DT_SCROLL_ATTR = "data-dt-scroll";

export function VisibleCenter({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState<number | null>(null);
  useEffect(() => {
    const scroller = ref.current?.closest<HTMLElement>(`[${DT_SCROLL_ATTR}]`);
    if (!scroller) return;
    const read = () => setWidth(scroller.clientWidth || null);
    read();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(read);
    ro.observe(scroller);
    return () => ro.disconnect();
  }, []);
  return (
    <div ref={ref} data-testid="dt-visible-center" className="sticky left-0 w-full" style={width ? { maxWidth: width } : undefined}>
      {children}
    </div>
  );
}

// Operasyon Merkezi kendini 60 sn'de bir tazeler; sekme arka plandayken durur — monitör modunda ise arka planda da
// sürer (izlenen ekran başka pencerenin arkasında kalsa bile bayatlamasın).
import { useEffect, useRef } from "react";

export const OPS_REFRESH_MS = 60_000;

export function useOpsRefresh(refetch: () => unknown, { monitor }: { monitor: boolean }): void {
  const ref = useRef(refetch);
  ref.current = refetch;
  useEffect(() => {
    const id = window.setInterval(() => {
      if (!monitor && document.visibilityState === "hidden") return;
      void ref.current();
    }, OPS_REFRESH_MS);
    return () => window.clearInterval(id);
  }, [monitor]);
}

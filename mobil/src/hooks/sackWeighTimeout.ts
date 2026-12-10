// Kantar okumasının TOPLAM süre sınırı. Alt katmanda yalnız okuma döngüsü
// süreli; eşleştirme (pairByMac) ve bağlanma (connectToDevice) kapalı/menzil
// dışı terazide dakikalarca asılı kalabiliyordu.
export const SCALE_READ_TIMEOUT_MS = 8000;

export type TimedResult<T> = { timedOut: false; value: T } | { timedOut: true };

/**
 * `work`ü süreyle yarıştırır. Süre dolarsa `{ timedOut: true }` döner; işin geç
 * gelen sonucu (ya da hatası) yutulur — çuvala ikinci yazma ya da geç toast olmaz.
 */
export function raceWithTimeout<T>(work: Promise<T>, ms: number = SCALE_READ_TIMEOUT_MS): Promise<TimedResult<T>> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      resolve({ timedOut: true });
    }, ms);
    work.then(
      (value) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve({ timedOut: false, value });
      },
      (err: unknown) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

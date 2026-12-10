// =============================================================================
// OFFSITE YEDEK SÜPÜRÜCÜSÜ — yerel yedek klasörünü uzak hedefe kopyalar
// =============================================================================
// (2026-08-10 denetimi, F-OPS-VER-003)
//
// SORUN: Veritabanı ve 30 günlük yedeklerin TAMAMI aynı fiziksel diskteydi.
// Tek disk arızası, yangın, hırsızlık ya da fidye yazılımı ikisini birden
// götürür — geri dönüş noktası KALMAZ. Fidye yazılımı ayrıca standart olarak
// ÖNCE yedek klasörünü hedefler ve burada saldırgan için tek hedef vardı.
//
// ⚠️ NEDEN AYRI BİR SÜPÜRÜCÜ — "BACKUP_OFFSITE_DIR'i doldur" YETMEZ.
// Sahada gece yedeğini backend ALMIYOR: `BACKUP_SCHEDULE_ENABLED="false"` ve
// yedeği bağımsız bir Windows Görev Zamanlayıcı görevi (`yedekle.ps1`, 02:00)
// alıyor — backend çökmüşken bile yedek alınsın diye, bilinçli. O görev
// `backup.service.ts`ten HİÇ GEÇMEZ, yani oradaki offsite kopyası yalnız
// PANELDEN elle alınan yedeklere uygulanır. Yalnız `BACKUP_OFFSITE_DIR`
// doldurulsaydı sonuç şu olurdu: elle yedekler offsite'a gider, asıl önemli
// olan GECE yedeği tek diskte kalır — ve "OFFSITE YEDEK AYARLANMADI" uyarısı
// sustuğu için bunu söyleyen tek sinyal de kaybolurdu. Sessiz yanlış güven.
//
// Bu yüzden süpürücü YEDEĞİ KİMİN ALDIĞINI UMURSAMAZ: klasöre ne düşerse
// kopyalar. Backend çökse bile `yedekle.ps1` yedeği alır; backend kalkınca
// kopyayı tamamlar.
//
// ⚠️ `rclone copy` — `sync` DEĞİL, ve bu farkın tamamı güvenliktir.
// `sync` hedefi kaynağa EŞİTLER: yerel dosya silinirse/şifrelenirse uzaktaki de
// gider, yani fidye yazılımı offsite kopyayı da imha eder. `copy` yalnız EKLER.
// Bu dosyada uzaktan silen TEK BİR satır yok ve olmamalı.
// =============================================================================

import fs from "fs";
import path from "path";
import { runProcess } from "./pg-tool.helper";
import {
  isBackupFileName,
  isEncryptedBackupName,
  NIGHTLY_PREFIX,
  PREMIGRATE_PREFIX,
  PRE_RESTORE_PREFIX,
} from "./backup-naming.helper";
import { ENCRYPTED_SUFFIX, readBackupCryptoConfig } from "../../lib/backup-crypto";
import { readOffsiteRemote } from "../system-setting.service";
import { describeRemoteType, remoteBackendType } from "./rclone-remote-type.helper";

/**
 * Kopyalanacak dosya adı ön ekleri — `backup-naming.helper` TEK KAYNAĞINDAN.
 *
 * ⚠️ `premigrate_` ve `pre-restore_` DE DAHİL, ve bu bilinçli. Onlar rotasyon
 * DIŞIDIR (yerelde hiç silinmezler) çünkü tam da "bir şey ters giderse" diye
 * alınan güvenlik yedekleridir; offsite kapsamından çıkarmak, en çok ihtiyaç
 * duyulacak yedeği korumasız bırakmak olurdu.
 */
const COPY_PREFIXES = [NIGHTLY_PREFIX, PREMIGRATE_PREFIX, PRE_RESTORE_PREFIX] as const;

/**
 * HEDEF BİÇİMİ — TEK KAYNAK.
 *
 * ⚠️⚠️ SESSİZ KALAN TEK KRİTİK HATA SINIFI (K-1, sahada yaşandı 2026-09-05):
 * panelden hedef `gdrive` diye — İKİ NOKTA ÜST ÜSTE OLMADAN — kaydedilmişti.
 * rclone iki noktasız ve GÖRELİ bir argümanı uzak bağlantı değil yerel yol
 * sayar ve backend'in cwd'sine göre çözer. Sonuç: tüm "makine dışı" yedekler
 * `C:\TeksERP\app\gdrive\` altına, yani VERİTABANIYLA AYNI DİSKE kopyalandı.
 * Panel ve sağlık ucu buna YEŞİL dedi:
 *
 *     {"configured":true,"ok":true,"localCount":4,"remoteCount":4,"warnings":[]}
 *
 * Çünkü süpürme kendi kendini doğruluyor: `copy` ve `lsf` AYNI yanlış hedefe
 * gittiği için sayılar HER ZAMAN tutar. Diğer her arıza log ya da hata
 * üretiyor; bu, operatöre "yedeğin güvende" diyordu.
 *
 * ⚠️ ENGELLENEN ŞEY DAR VE ADLIDIR: **göreli/belirsiz** hedef. `\\NAS\yedek`
 * (UNC) ve `D:\yedek` (mutlak) MEŞRU hedeflerdir ve reddedilmez — yasak,
 * "bir uzak bağlantı ADI gibi görünüp sessizce cwd altına düşen" biçimdir.
 * Kuralı "iki nokta şart" diye kurmak UNC'yi ve POSIX mutlak yollarını da
 * keserdi; ölçülen risk o değildi.
 *
 * ⚠️ İKİ KAPI BİRDEN, ve ikincisi asıl olan:
 *   (a) YAZARKEN reddet (`PATCH /backups/offsite` → 400). Yeni yanlışı önler.
 *   (b) OKURKEN reddet (`sweepOffsiteBackups` → `configured:false`). ZATEN
 *       KAYITLI olan yanlışı görünür kılar. Yalnız (a) yazılsaydı sahadaki
 *       bozuk kurulum sonsuza dek yeşil kalırdı — hatanın kendisi buydu.
 *
 * ⚠️ Boş dize GEÇERLİ sayılır (burada değil, çağıranda): "kapalı" demektir ve
 * panelden hedefi silmenin tek yoludur.
 */
/** `gdrive:` / `gdrive:yedek` — rclone UZAK bağlantısı (sürücü harfi DEĞİL). */
export function isRcloneRemote(v: string): boolean {
  const t = v.trim();
  if (/^[A-Za-z]:[\\/]/.test(t)) return false; // C:\... → sürücü harfi, uzak değil
  return /^[A-Za-z0-9_-]+:/.test(t);
}

/** `/mnt/yedek` · `D:\yedek` · `\\NAS\yedek` — açıkça yazılmış bir yol. */
export function isAbsolutePath(v: string): boolean {
  const t = v.trim();
  return t.startsWith("/") || t.startsWith("\\\\") || /^[A-Za-z]:[\\/]/.test(t);
}

/**
 * Hedef KABUL EDİLEBİLİR mi — uzak bağlantı ya da açıkça yazılmış bir yol.
 * `false` = göreli/belirsiz = K-1'in tam şekli.
 */
export function isAcceptableTarget(v: string): boolean {
  return isRcloneRemote(v) || isAbsolutePath(v);
}

/** Operatöre gösterilen tek cümle — hem 400'de hem süpürme uyarısında AYNI. */
export const OFFSITE_REMOTE_ERROR =
  "Hedef ya `ad:` biçiminde bir rclone bağlantısı (örn. `gdrive:` / `gdrive:tekserp-yedek`) " +
  "ya da tam bir yol olmalı (`\\\\SUNUCU\\yedek` veya `D:\\yedek`). " +
  "Göreli bir ad yazılırsa rclone onu sunucudaki uygulama klasörünün altında bir klasör sayar — " +
  "yedekler veritabanıyla AYNI DİSKE kopyalanır ve her şey BAŞARILI görünür.";

/** rclone ikilisinin yolu. Windows'ta PATH'te olmayabilir → env ile verilir. */
const RCLONE_BIN = (): string => (process.env.BACKUP_RCLONE_BIN ?? "rclone").trim() || "rclone";
const BACKUP_DIR = (): string | undefined => process.env.BACKUP_DIR;

/**
 * rclone yapılandırma dosyasının yolu — HER çağrıda `--config` ile verilir.
 *
 * ⚠️ AÇIKÇA VERİLMEK ZORUNDA. rclone varsayılan olarak kullanıcı profilindeki
 * `%APPDATA%\rclone\rclone.conf`u okur; backend'i pm2 hangi Windows hesabıyla
 * çalıştırıyorsa o hesabın profili geçerli olur. Sunucuda `rclone config`
 * çalıştıran kişi başka bir hesapta oturmuşsa (ya da pm2 servis hesabıyla
 * koşuyorsa) yapılandırma "kayıp" görünür ve sebebi hiçbir yerde yazmaz.
 * Sabit bir yol bu belirsizliği tamamen kaldırır — ve panelden token yazan
 * sihirbazın nereye yazacağını da tanımlar.
 *
 * Varsayılan: yedek klasörünün KARDEŞİ (`<BACKUP_DIR>/../rclone.conf`).
 * ⚠️ Yedek klasörünün İÇİNE konmaz — orası süpürülüyor, yani yapılandırma
 * dosyası (içinde Drive yenileme token'ı ile) buluta kopyalanırdı.
 */
function rcloneConfigPath(): string | null {
  const explicit = (process.env.BACKUP_RCLONE_CONFIG ?? "").trim();
  if (explicit) return explicit;
  const dir = BACKUP_DIR();
  return dir ? path.join(path.dirname(path.resolve(dir)), "rclone.conf") : null;
}

/** `--config <yol>` argümanları (yol çözülemezse boş — rclone kendi varsayılanını kullanır). */
function configArgs(): string[] {
  const p = rcloneConfigPath();
  return p ? ["--config", p] : [];
}

/**
 * Yükleme hız sınırı (`--bwlimit`), `BACKUP_RCLONE_BWLIMIT`ten (ör. `100k`). Yavaş fabrika hattında sınırsız
 * yükleme diğer dış bağlantıları (patron bulutu) düşürüyordu (Adnan sahası 2026-12-04). Boş = bugünkü davranış
 * (sınırsız); biçimi tanınmayan değer yok sayılır — yanlış yazılmış sınır yedeği durdurmamalı.
 */
export function bwlimitArgs(raw = process.env.BACKUP_RCLONE_BWLIMIT): string[] {
  const v = (raw ?? "").trim();
  return /^\d+(\.\d+)?[BbKkMmGg]?$/.test(v) && Number.parseFloat(v) > 0 ? ["--bwlimit", v] : [];
}

/**
 * Yükleme üst sınırı: 3 saat. `pg-tool`un varsayılanıyla ve
 * `backup-scheduler`ın watchdog'uyla bilinçli olarak AYNI — yavaş bir hatta
 * büyük bir dump saatler sürebilir, ama "bu iş artık bitmez" eşiği ortak olsun.
 */
const SWEEP_TIMEOUT_MS = 3 * 60 * 60 * 1000;
/** Listeleme kısa bir iştir; asılırsa süpürmenin tamamını bekletmemeli. */
const LIST_TIMEOUT_MS = 5 * 60 * 1000;

export interface OffsiteSweepResult {
  /** Hedef tanımlı mı — `false` ise hiçbir şey denenmedi (uyarı üretilir). */
  configured: boolean;
  /** Yerel klasörde kopyalanmaya aday dosya sayısı. */
  localCount: number;
  /** Uzak hedefte görülen (aynı ön ekli) dosya sayısı. */
  remoteCount: number;
  /** Yerelde VAR, uzakta YOK — kapsanmayan yedekler. Boş olmalı. */
  missing: string[];
  /** Süpürme başarılı mı (rclone sıfır kodla döndü VE eksik yok). */
  ok: boolean;
  /**
   * Hedef `ad:` biçiminde DEĞİL → rclone onu yerel yola çözer (K-1).
   * `configured:false` ile birlikte gelir; paneldeki uyarıyı ayırt etmek için.
   */
  remoteIsLocalPath?: boolean;
  warnings: string[];
  durationMs: number;
  finishedAt: string;
}

/**
 * Kopyalanacak yedek mi. ⚠️ Şifreleme yapılandırılmışsa (`BACKUP_KEY_DIR` dolu —
 * geçersiz olsa bile) YALNIZ `.dump.tkenc` makine dışına çıkar: niyet şifrelemekse
 * şifrelenememiş düz döküm Drive'a gitmez. Yapılandırılmamışsa bugünkü gibi `.dump`
 * (varsa şifreliler de — onları taşımak zararsız).
 */
export function isOffsiteBackupFile(name: string, encryptedOnly: boolean): boolean {
  if (!COPY_PREFIXES.some((p) => name.startsWith(p))) return false;
  return encryptedOnly ? isEncryptedBackupName(name) : isBackupFileName(name);
}

async function localNames(dir: string, encryptedOnly: boolean): Promise<string[]> {
  return (await fs.promises.readdir(dir)).filter((n) => isOffsiteBackupFile(n, encryptedOnly)).sort();
}

/**
 * Uzak hedefteki dosya adları. `rclone lsf` yalnız adları basar (bir ad / satır).
 *
 * ⚠️ Liste BAŞARISIZ olursa `null` döner — BOŞ DİZİ DEĞİL. Boş dizi dönseydi
 * "uzakta hiçbir şey yok" ile "uzağa bakamadım" aynı sonuca çıkar ve rapor her
 * dosyayı `missing` sayıp sahte alarm üretirdi (ya da tersi bir düzeltmeyle
 * gerçek eksikleri yutardı).
 */
async function remoteNames(remote: string, encryptedOnly: boolean): Promise<string[] | null> {
  const res = await runProcess(RCLONE_BIN(), ["lsf", remote, "--files-only", ...configArgs()], {
    timeoutMs: LIST_TIMEOUT_MS,
    captureStdout: true,
  });
  if (res.spawnError || res.code !== 0) return null;
  return (res.stdout ?? "")
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter((n) => isOffsiteBackupFile(n, encryptedOnly))
    .sort();
}

/**
 * Yerel yedek klasörünü uzak hedefe kopyalar ve KAPSAMI DOĞRULAR.
 *
 * İki adım ayrı tutuldu (kopyala, sonra listele) çünkü ikisi FARKLI soruları
 * yanıtlıyor: `rclone copy`nin sıfır dönmesi "bu koşumda hata olmadı" demektir,
 * `lsf` karşılaştırması ise "yerelde olan her şey gerçekten uzakta mı" der.
 * İkincisi olmadan, aylar önce bir kez başarısız olmuş tek bir dosya sonsuza
 * dek eksik kalır ve hiçbir yerde görünmez.
 */
export async function sweepOffsiteBackups(): Promise<OffsiteSweepResult> {
  const startedAt = Date.now();
  const warnings: string[] = [];
  const done = (r: Partial<OffsiteSweepResult>): OffsiteSweepResult => ({
    configured: false,
    localCount: 0,
    remoteCount: 0,
    missing: [],
    ok: false,
    warnings,
    durationMs: Date.now() - startedAt,
    finishedAt: new Date().toISOString(),
    ...r,
  });

  const dir = BACKUP_DIR();
  const remote = await readOffsiteRemote();

  if (!dir) {
    warnings.push("BACKUP_DIR tanımsız — offsite süpürme yapılamaz.");
    return done({});
  }
  if (!remote) {
    warnings.push(
      "OFFSITE HEDEF AYARLANMADI (BACKUP_RCLONE_REMOTE boş) — tüm yedekler DB ile aynı diskte (felaket riski).",
    );
    return done({});
  }
  // ⭐ K-1 OKUMA KAPISI: hedef DOLU ama `ad:` biçiminde değilse rclone onu YEREL
  //    YOL sayar ve süpürme sessizce yeşil döner (copy+lsf aynı yanlış yere
  //    gider, sayılar tutar). `configured:false` DÖNÜLÜR — "yapılandırılmamış"
  //    demek burada doğrudur: makine dışı yedek YOKTUR.
  if (!isAcceptableTarget(remote)) {
    warnings.push(`OFFSITE HEDEF GEÇERSİZ ("${remote}") — ${OFFSITE_REMOTE_ERROR}`);
    return done({ remoteIsLocalPath: true });
  }

  const crypt = await readBackupCryptoConfig();
  const encryptedOnly = crypt.state !== "kapali";
  if (crypt.state === "gecersiz") {
    warnings.push(
      `YEDEK ŞİFRELEME YAPILANDIRMASI GEÇERSİZ — yalnız şifreli yedekler kopyalanır: ${crypt.problems.join(" | ")}`,
    );
  }

  let local: string[];
  try {
    local = await localNames(dir, encryptedOnly);
  } catch (err) {
    warnings.push(`Yerel yedek klasörü okunamadı (${dir}): ${err instanceof Error ? err.message : err}`);
    return done({ configured: true });
  }

  if (local.length === 0) {
    // Yedek yoksa kopyalanacak da bir şey yok — bu bir hata DEĞİL, ama sessiz de
    // bırakılmaz: "hiç yedek yok" başlı başına bir uyarıdır.
    warnings.push(`Yerel yedek klasöründe kopyalanacak dosya yok (${dir}).`);
    return done({ configured: true, ok: true });
  }

  // ── 1) KOPYALA ────────────────────────────────────────────────────────────
  // `--immutable`: kaynak dosya daha önce kopyalandıktan SONRA değiştiyse rclone
  // sessizce yenisini yüklemek yerine HATA verir. Yedek dump'ı asla değişmez;
  // değiştiyse bu bir kurcalama/bozulma sinyalidir ve duyulmalıdır.
  // `--no-traverse`: hedefi baştan sona taramaz, yalnız gerekli adlara bakar —
  // aylar birikince listeleme maliyeti yüklemeyi gölgede bırakmasın.
  const includeArgs = COPY_PREFIXES.flatMap((p) =>
    encryptedOnly
      ? ["--include", `${p}*.dump${ENCRYPTED_SUFFIX}`]
      : ["--include", `${p}*.dump`, "--include", `${p}*.dump${ENCRYPTED_SUFFIX}`],
  );
  const copyRes = await runProcess(
    RCLONE_BIN(),
    [
      "copy",
      dir,
      remote,
      ...includeArgs,
      ...configArgs(),
      ...bwlimitArgs(),
      "--immutable",
      "--no-traverse",
      "--retries",
      "3",
      // İlerleme çıktısı gerekmez; hata varsa stderr'de.
      "--stats",
      "0",
    ],
    { timeoutMs: SWEEP_TIMEOUT_MS },
  );

  if (copyRes.spawnError) {
    warnings.push(
      `rclone çalıştırılamadı ("${RCLONE_BIN()}"): ${copyRes.spawnError}. ` +
        "Kurulu mu? Windows'ta PATH'te olmayabilir → BACKUP_RCLONE_BIN ile tam yol verin.",
    );
    return done({ configured: true, localCount: local.length });
  }
  if (copyRes.timedOut) {
    warnings.push(`OFFSITE KOPYA ZAMAN AŞIMI (${Math.round(SWEEP_TIMEOUT_MS / 60000)} dk) — süreç öldürüldü.`);
  } else if (copyRes.code !== 0) {
    warnings.push(`OFFSITE KOPYA HATASI (rclone ${copyRes.code}): ${copyRes.stderr.slice(0, 600)}`);
  }

  // ── 2) KAPSAMI DOĞRULA ────────────────────────────────────────────────────
  const remoteList = await remoteNames(remote, encryptedOnly);
  if (remoteList === null) {
    warnings.push(
      "Uzak hedef LİSTELENEMEDİ — kopyalar gitmiş olabilir ama kapsam doğrulanamadı. " +
        "Bu, 'eksik yok' anlamına GELMEZ.",
    );
    return done({ configured: true, localCount: local.length });
  }

  // Hedef geçerli AMA bu makinede bir yol ise (sürücü harfi / POSIX mutlak),
  // süpürme başarılı olsa bile "makine dışı" değildir. Engellenmez — operatör
  // bunu bilerek seçmiş olabilir (geçici alan, ikinci disk) — ama İŞARETLENİR.
  // `ad:` biçimli hedefin kendisi de `local`/`alias` türünde bir bağlantı olabilir.
  const pathIsLocal = !isRcloneRemote(remote) && !remote.trim().startsWith("\\\\");
  let targetIsLocal = pathIsLocal;
  if (isRcloneRemote(remote)) {
    const t = describeRemoteType(remote, await remoteBackendType(remote, RCLONE_BIN(), configArgs(), LIST_TIMEOUT_MS));
    if (t.warning) warnings.push(t.warning);
    targetIsLocal = t.notOffsite;
  }

  const remoteSet = new Set(remoteList);
  const missing = local.filter((n) => !remoteSet.has(n));
  if (missing.length > 0) {
    warnings.push(
      `OFFSITE KAPSAM EKSİK — ${missing.length} yerel yedeğin uzak kopyası YOK: ` +
        missing.slice(0, 5).join(", ") +
        (missing.length > 5 ? ` (+${missing.length - 5})` : ""),
    );
  }

  if (pathIsLocal) {
    warnings.push(
      `Hedef ("${remote}") bu MAKİNEDE bir yol — kopya alınıyor ama "makine dışı" DEĞİL. ` +
        "Disk arızası/fidye yazılımı ikisini birden götürebilir.",
    );
  }

  return done({
    configured: true,
    localCount: local.length,
    remoteCount: remoteList.length,
    missing,
    remoteIsLocalPath: targetIsLocal,
    // ⚠️ `ok` YEREL HEDEFTE DE true olabilir: kopyalama gerçekten yapıldı ve
    // kapsam tuttu. "Başarılı" ile "yeterli" ayrı sorulardır — ikincisini
    // `remoteIsLocalPath` + uyarı söyler. `ok:false` demek, çalışan bir
    // yapılandırmayı arıza gibi göstermek olurdu.
    ok: missing.length === 0 && copyRes.code === 0 && !copyRes.timedOut,
  });
}

// ── Son süpürme durumu — /api/admin/health için ──────────────────────────────
// Bellekte tutulur, DB'ye yazılmaz: bu "şu anki sürecin gördüğü son durum"dur.
// Kalıcı iz zaten iki yerde var — başarısızlık `reportJobFailure` ile SystemLog'a
// düşer, ve gerçek kanıt uzak hedefteki dosyaların KENDİSİDİR. Üçüncü bir kayıt
// yeri üçüncü bir gerçek demekti.
let lastSweep: OffsiteSweepResult | null = null;

export function recordSweep(r: OffsiteSweepResult): void {
  lastSweep = r;
}

/** Son süpürmenin sonucu (yalnız okuma; bildirim koşul kaynağı) — süreç açıldığından beri koşmadıysa null. */
export function lastOffsiteSweep(): OffsiteSweepResult | null {
  return lastSweep;
}

export async function getOffsiteHealth(): Promise<Record<string, unknown>> {
  if (!lastSweep) {
    const remote = await readOffsiteRemote().catch(() => "");
    return { offsite: { configured: remote.length > 0, state: "henüz-koşmadı" } };
  }
  return {
    offsite: {
      configured: lastSweep.configured,
      ok: lastSweep.ok,
      localCount: lastSweep.localCount,
      remoteCount: lastSweep.remoteCount,
      missingCount: lastSweep.missing.length,
      // İlk beş ad yeter — sağlık ucu bir rapor değil, bir işarettir.
      missing: lastSweep.missing.slice(0, 5),
      // ⭐ K-1 işareti: hedef bu MAKİNEDE bir yola çözülüyorsa panel bunu AYIRT
      //    ETMELİ — "hiç ayarlanmamış" ile "ayarlanmış ama aynı makinede" ayrı
      //    sorunlardır ve ikincisi operatöre YEŞİL görünüyordu.
      //    ⚠️ UNC (`\\\\SUNUCU\\yedek`) işaretlenmez: o BAŞKA bir makinedir.
      remoteIsLocalPath: lastSweep.remoteIsLocalPath === true,
      durationMs: lastSweep.durationMs,
      finishedAt: lastSweep.finishedAt,
      warnings: lastSweep.warnings,
    },
  };
}

/**
 * Uzak hedefe bağlanabiliyor muyuz — panelin "Bağlantıyı test et" düğmesi.
 * `lsd` (dizinleri listele) seçildi çünkü en ucuz ve en az yetki isteyen çağrı.
 */
export async function testOffsiteRemote(): Promise<{ ok: boolean; message: string }> {
  const remote = await readOffsiteRemote();
  if (!remote) return { ok: false, message: "Uzak hedef ayarlanmamış." };
  // ⭐ Biçim kapısı rclone'dan ÖNCE: iki noktasız hedefte `lsd` BAŞARILI döner
  //    (yerel klasörü listeler) ve test düğmesi "bağlantı tamam" derdi — tam da
  //    K-1'in operatörü yanılttığı yer.
  if (!isAcceptableTarget(remote)) {
    return { ok: false, message: `Hedef "${remote}" geçersiz. ${OFFSITE_REMOTE_ERROR}` };
  }
  const res = await runProcess(RCLONE_BIN(), ["lsd", remote, ...configArgs()], {
    timeoutMs: LIST_TIMEOUT_MS,
    captureStdout: true,
  });
  if (res.spawnError) {
    return {
      ok: false,
      message:
        `rclone çalıştırılamadı ("${RCLONE_BIN()}"): ${res.spawnError}. ` +
        "Sunucuda kurulu mu? Tam yolu BACKUP_RCLONE_BIN ile verin.",
    };
  }
  if (res.timedOut) return { ok: false, message: "Bağlantı zaman aşımına uğradı." };
  if (res.code !== 0) {
    // ⚠️ stderr KIRPILIR ama YUTULMAZ: rclone'un hata metni ("didn't find section
    // in config file", "token expired") sorunu çözen tek bilgidir.
    return { ok: false, message: `Bağlanılamadı (rclone ${res.code}): ${res.stderr.trim().slice(0, 400)}` };
  }
  return { ok: true, message: `Bağlantı başarılı — hedefte ${(res.stdout ?? "").split(/\r?\n/).filter(Boolean).length} klasör görüldü.` };
}

/**
 * `rclone authorize "drive"` çıktısındaki token'ı yapılandırma dosyasına yazar.
 *
 * ⚠️ GÜVENLİK SÖZLEŞMESİ — üçü de zorunlu:
 *  1. Token HİÇBİR yere loglanmaz ve yanıtta GERİ DÖNMEZ. Bir Google yenileme
 *     token'ı, hesabın Drive'ına süresiz erişimdir.
 *  2. Dosya `0600` ile yazılır (Windows'ta etkisiz ama POSIX'te gerçek koruma).
 *  3. Yedek klasörünün İÇİNE yazılmaz — orası buluta süpürülüyor.
 *
 * Kendi Google OAuth istemcimizi GÖMMÜYORUZ (client secret depoya girerdi —
 * `.env` bulgusunun aynısını üretirdi). rclone'un kendi istemcisi kullanılır;
 * bu, rclone'un belgelenmiş "başsız sunucu" akışıdır.
 */
export async function writeRcloneDriveToken(
  remoteName: string,
  tokenJson: string,
): Promise<{ ok: boolean; message: string; configPath?: string }> {
  const cfg = rcloneConfigPath();
  if (!cfg) return { ok: false, message: "Yapılandırma yolu çözülemedi (BACKUP_DIR tanımsız)." };

  const name = remoteName.trim();
  if (!/^[A-Za-z0-9_-]{1,32}$/.test(name)) {
    return { ok: false, message: "Hedef adı yalnız harf/rakam/alt çizgi/tire içerebilir (en fazla 32)." };
  }

  // Token bir JSON nesnesi olmalı ve yenileme token'ı taşımalı. Doğrulama, yanlış
  // yapıştırmayı ("Paste the following into your remote machine --->" satırı da
  // kopyalanmış olabilir) SESSİZ bir bozuk config'e çevirmemek için.
  let parsed: unknown;
  try {
    parsed = JSON.parse(tokenJson.trim());
  } catch {
    return { ok: false, message: "Token geçerli bir JSON değil — yalnız süslü parantezle başlayan bölümü yapıştırın." };
  }
  const t = parsed as Record<string, unknown>;
  if (!t || typeof t !== "object" || typeof t.access_token !== "string") {
    return { ok: false, message: "Token beklenen alanları taşımıyor (access_token yok)." };
  }
  if (typeof t.refresh_token !== "string" || !t.refresh_token) {
    // Yenileme token'ı yoksa erişim ~1 saatte biter ve gece yedeği sessizce
    // kopyalanamaz hale gelir. Bunu kabul etmek, çalıştığını sanıp korumasız
    // kalmak demektir.
    return {
      ok: false,
      message: "Token yenileme anahtarı (refresh_token) içermiyor — erişim 1 saatte biterdi. Yetkilendirmeyi tekrarlayın.",
    };
  }

  const section = `[${name}]\ntype = drive\nscope = drive\ntoken = ${JSON.stringify(parsed)}\n`;

  try {
    await fs.promises.mkdir(path.dirname(cfg), { recursive: true });
    let existing = "";
    try {
      existing = await fs.promises.readFile(cfg, "utf8");
    } catch {
      /* dosya yok — ilk yazım */
    }
    // Aynı adlı bölüm varsa DEĞİŞTİR, yoksa EKLE. Diğer hedefler korunur.
    const re = new RegExp(`^\\[${name}\\][^\\[]*`, "m");
    const next = re.test(existing) ? existing.replace(re, section) : `${existing.trimEnd()}\n\n${section}`.trimStart();
    await fs.promises.writeFile(cfg, next, { mode: 0o600 });
    return { ok: true, message: `"${name}" hedefi yapılandırıldı.`, configPath: cfg };
  } catch (err) {
    return { ok: false, message: `Yapılandırma yazılamadı (${cfg}): ${err instanceof Error ? err.message : err}` };
  }
}

export { COPY_PREFIXES, SWEEP_TIMEOUT_MS, rcloneConfigPath, RCLONE_BIN };

// =============================================================================
// TeksERP - Auth Controller
// =============================================================================

import { APP_VERSION } from "../lib/app-version";
import { PATRON_API_VERSION, PATRON_REPORT_API_VERSION, PATRON_PANO_VERSION, PATRON_REPORT_EXPORT_VERSION, PATRON_PUSH_VERSION } from "../constants/patron-app";
import { patronPushAvailable } from "../services/patron-push/device.service";
import { PATRON_READ_SETS } from "../services/patron-read/izin-esleme";
import { closedPatronReadSets } from "../routes/patron-read.routes";
import { PATRON_LOGIN_PERMISSION } from "../constants/permission-catalog";
import { Request, Response, NextFunction } from "express";
import { z } from "zod";
import { AuthService } from "../services/auth.service";
import { resolveSystemAccountLock } from "../services/helpers/system-account.registry";
import { varsayilanParolaBekliyor } from "../services/helpers/varsayilan-superadmin.helper";
import { isAuthBusyError } from "../services/helpers/password-hasher.helper";
import { sealBandStatus, sealSummary } from "../services/helpers/system-account-seal.helper";
import { matchesPermission } from "../middlewares/rbac.middleware";
import { factoryAdminExists as factoryAdminExistsCheck } from "../services/helpers/factory-admin.helper";
import { isSettingsPasswordConfigured } from "../services/settings-password.service";
import { readClientVersionHeader } from "../constants/client-info";
import { CURRENT_PASSWORD_INVALID_CODE, type LoginContext } from "../services/auth.service";
import { AuditService } from "../services/audit.service";
import { TotpAccountService } from "../services/totp-account.service";
import { WebTotpService } from "../services/web-totp.service";
import { TrustedDeviceService, emptyBodySchema, parseTrustedDeviceIds } from "../services/trusted-device.service";
import {
  readDevicePairingRequired,
  readLoginMethods,
  readShortCredentialApprovedDeviceOnly,
} from "../services/system-setting.service";
import { parseCardCode } from "../lib/short-credential/digest";
import { SessionRegistryService } from "../services/session-registry.service";
import { isSuspendedBeforeLogin } from "../services/license-view.service";
import { isActivationLockedBeforeLogin } from "../services/license-activation.service";
import { screenCompanyName } from "../lib/license/licensee-name";
import { AppError } from "../utils/app-error";
import {
  resolveLoginLockoutKeys,
  pinDeviceLockoutKeys,
  reserveLoginAttempt,
  settleLoginSuccess,
  releaseLoginAttempt,
  type LockoutKeySpec,
} from "../middlewares/login-lockout";
import { newPasswordViolation } from "../lib/new-password-policy";
import {
  applyAccountThrottle,
  recordAccountSuccess,
  releaseAccountAttempt,
  settleAccountAttempt,
  shouldWriteLoginFailure,
} from "../services/login-attempt-monitor.service";
import {
  clearSessionCookie,
  cookieLoginApplies,
  isWebPanelMode,
  readSessionCookie,
  readTrustedDeviceToken,
  setSessionCookie,
  setTrustedDeviceCookie,
} from "../lib/web-session-cookie";
import { isHostedInstallation } from "../services/helpers/install-class.helper";
import { redactLoginMethods } from "../services/helpers/hosted-public-surface.helper";
import "../types/express-augment";
import { appliesHostedBearerRule } from "../services/hosted-second-factor";
import { readTurnstilePublicSiteKey } from "../services/turnstile/turnstile-config";

const webTotpSchema = z.strictObject({
  optOut: z.boolean(),
  currentPassword: z.string().max(200).optional(),
  totpCode: z.string().max(40).optional(),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, "Mevcut parola gerekli"),
  newPassword: z.string().superRefine((value, ctx) => {
    const violation = newPasswordViolation(value);
    if (violation) ctx.addIssue({ code: "custom", message: violation });
  }),
});

// Session/eşzamanlılık: her login yolu clientType (electron|mobile, default mobile) +
// confirmKick ('notify' politikasında "ikisi de açık kalsın" onayı) taşır. deviceId
// request'ten türetilir (req.device.deviceId ya da x-device-id header) — body'de değil.
// "web" = tarayıcıdaki panel (Electron kabuğu olmadan aynı React kodu).
// Kendi oturum yuvasını alır; masaüstü izin kapısına electron ile BİRLİKTE tabidir.
const clientTypeSchema = z.enum(["electron", "mobile", "web"], { message: "Geçersiz istemci türü" }).optional();
// "patron" = patron telefon uygulaması (V1): yalnız PAROLALI giriş — PIN/kart şeması bu değeri bilerek tanımaz.
const passwordClientTypeSchema = z.enum(["electron", "mobile", "web", "patron"], { message: "Geçersiz istemci türü" }).optional();

// Zod schemas for validation
const loginSchema = z.object({
  // Tavan kimliksiz uçta gövde işini sınırlar (bcrypt zaten 72 baytta keser; 256 bol).
  username: z.string().min(1, "Kullanıcı adı gerekli").max(256, "Kullanıcı adı çok uzun"),
  password: z.string().min(1, "Şifre gerekli").max(256, "Şifre çok uzun"),
  clientType: passwordClientTypeSchema,
  confirmKick: z.boolean().optional(),
  // İkinci faktör — yalnız hesabında TOTP açık kullanıcıdan istenir. Üst sınır:
  // kurtarma kodu yolunda bcrypt.compare çağrılır, sınırsız metin CPU yakar.
  totpCode: z.string().trim().min(1).max(64).optional(),
  // Tablet zorunlu parola değişimi adımını taşıyor — değişim bekleyen hesap kısıtlı token alır.
  passwordChangeCapable: z.boolean().optional(),
  // Tablet 409 TOTP_REQUIRED'da kod sorabiliyor (yalnız iletiyi seçer).
  totpCapable: z.boolean().optional(),
  // Web kod adımı: "Bu cihazı N gün hatırla" (yalnız çerez kipinde ve ayar > 0 iken etkili).
  rememberDevice: z.boolean().optional(),
  // Barındırılan masaüstü (Bearer): önceki kodlu girişte dönen güvenilir cihaz belirteci (LAN'da okunmaz).
  trustedDeviceToken: z.string().max(256).optional(),
});

// PIN/kart girişinde de ikinci faktör (Y-02): süperadminde hep, diğerlerinde ayarla istenir.
const loginCardSchema = z.object({
  cardCode: z.string().min(1, "Kart kodu gerekli").max(120),
  clientType: clientTypeSchema,
  confirmKick: z.boolean().optional(),
  totpCode: z.string().trim().min(1).max(64).optional(),
  totpCapable: z.boolean().optional(),
});

const loginQuickPinSchema = z.object({
  pin: z.string().regex(/^\d{6}$/, "PIN 6 haneli rakam olmalı"),
  clientType: clientTypeSchema,
  confirmKick: z.boolean().optional(),
  totpCode: z.string().trim().min(1).max(64).optional(),
  totpCapable: z.boolean().optional(),
});

/** Login isteğinden İSTEMCİ SÜRÜMÜNÜ çöz — `Session.clientVersion`e yazılır.
 *
 *  ⚠️ Başlığın ADI bu dosyada GEÇMEZ ve geçmemeli (`test_client_registry` §1):
 *  okuma `constants/client-info.ts`teki tek kaynaktan gelir. Değer bir GÖZLEMdir,
 *  kapı değil — aşağıda yalnız `ctx` nesnesine konur, hiçbir koşulda dallanmaz. */
function resolveClientVersion(req: Request): string | null {
  return readClientVersionHeader(req.headers);
}

/** Login isteğinden cihaz kimliğini çöz: eşleşmiş cihazın deviceId'si öncelikli,
 *  yoksa ham x-device-id header'ı (kayıtsız client de oturum açabilir). Yoksa null. */
function resolveLoginDeviceId(req: Request): string | null {
  if (req.device?.deviceId) return req.device.deviceId;
  const h = req.headers["x-device-id"];
  const v = Array.isArray(h) ? h[0] : h;
  return typeof v === "string" && v.trim() ? v.trim().slice(0, 64) : null;
}

/**
 * Kısa kimlik (PIN/kart) yalnız onaylı cihazdan kuralı: açıksa `req.device` (APPROVED + aktif)
 * şart. Kimlik denemesi DEĞİLDİR → kilit sayacına girmez, 403 döner.
 */
async function rejectUnapprovedDevice(req: Request, next: NextFunction): Promise<boolean> {
  // Onaysız-parola kipiyle geçen cihaz kuraldan bağımsız reddedilir: o kip yalnız parolayı açar.
  if (!req.unapprovedDevice && (req.device || !(await readShortCredentialApprovedDeviceOnly()))) return false;
  next(
    AppError.forbidden(
      "Hızlı PIN ve personel kartıyla giriş yalnız onaylı cihazlardan yapılabilir. Bu cihazı yöneticiye onaylatın ya da kullanıcı adı ve şifreyle girin.",
      { code: "DEVICE_NOT_APPROVED" },
    ),
  );
  return true;
}

/**
 * Kilit kurulduğu AN bir kez yazılır (şifre yoluyla aynı kural). Kart/PIN değeri yüke GİRMEZ.
 * Yanıttan ÖNCE beklenir: yanıtı alan istemci izi görebilmeli (logEvent atmaz, tx dışıdır).
 */
async function auditLockedOnce(
  lock: { justLocked: boolean; retryAfterSec: number },
  method: "card" | "quick-pin",
  req: Request,
): Promise<void> {
  if (!lock.justLocked) return;
  await AuditService.logEvent({
    category: "AUTH",
    action: "LOGIN_LOCKED",
    recordId: method,
    ipAddress: req.ip ?? null,
    payload: { method, retryAfterSec: lock.retryAfterSec, deviceId: resolveLoginDeviceId(req) },
  });
}

// K6 (2026-06-12): register endpoint'i + şeması kaldırıldı — kullanıcı
// oluşturmanın tek yolu POST /api/admin/users (PermissionManagementService).

/**
 * Web (çerez kipi) giriş bağlamı: güvenilir cihaz belirteci + girişten önceki oturum çerezinin sahibi
 * (yeni cihaz tanıması). Çerez kipi dışında boş — masaüstü/tablet akışı değişmez.
 */
function webLoginContext(req: Request, clientType: string | undefined, ip: string | null): Partial<LoginContext> {
  if (!cookieLoginApplies(clientType)) return {};
  let sessionCookieUserId: string | null = null;
  const prior = readSessionCookie(req);
  if (prior) {
    try {
      sessionCookieUserId = AuthService.verifyToken(prior).userId;
    } catch {
      sessionCookieUserId = null;
    }
  }
  const ua = req.headers["user-agent"];
  return {
    trustedDeviceToken: readTrustedDeviceToken(req, "cookie"),
    sessionCookieUserId,
    userAgent: typeof ua === "string" ? ua.slice(0, 512) : null,
    ip: ip ?? null,
  };
}

/**
 * Barındırılan Bearer parola girişi (Y1): güvenilir cihaz belirteci GÖVDEDEN, cihaz kanıtı middleware'den.
 * Çerez kipinde ve LAN'da boş — o akışlar bayt-aynı kalır.
 */
function hostedBearerLoginContext(req: Request, clientType: string | undefined, ip: string | null): Partial<LoginContext> {
  if (!appliesHostedBearerRule(clientType, "password")) return {};
  const ua = req.headers["user-agent"];
  return {
    trustedDeviceToken: readTrustedDeviceToken(req, "body"),
    // Muafiyet beyana değil cihaz kaydının türüne bağlı: DESKTOP kaydı kanıtlı olsa da saha cihazı sayılmaz.
    approvedDeviceProven: req.device?.proofVerified === true && (req.device.kind === "TABLET" || req.device.kind === "PHONE"),
    userAgent: typeof ua === "string" ? ua.slice(0, 512) : null,
    ip: ip ?? null,
  };
}

/**
 * Giriş cevabı — üç giriş yolunun TEK çıkışı. Bulut web paneli çerez kipinde (panel kipi +
 * `clientType:"web"`) token httpOnly çereze gider, gövdede `token` yerine `cookieSession:true`.
 */
function respondLogin(
  res: Response,
  clientType: string | undefined,
  result: {
    token: string;
    user: unknown;
    mustChangePassword: boolean;
    trustedDevice?: { token: string; maxAgeSeconds: number } | null;
    newDevice?: boolean;
  },
): void {
  if (cookieLoginApplies(clientType)) {
    setSessionCookie(res, result.token);
    // Cihaz belirteci YALNIZ httpOnly çereze gider; gövdeye ve log'a girmez.
    if (result.trustedDevice) setTrustedDeviceCookie(res, result.trustedDevice.token, result.trustedDevice.maxAgeSeconds);
    res.status(200).json({
      success: true,
      data: {
        user: result.user,
        mustChangePassword: result.mustChangePassword,
        cookieSession: true,
        newDevice: result.newDevice === true,
        deviceRemembered: Boolean(result.trustedDevice),
      },
      message: "Giriş başarılı",
    });
    return;
  }
  res.status(200).json({
    success: true,
    data: {
      token: result.token,
      user: result.user,
      // Panel bunu görünce uygulamaya girmeden parola değiştirme adımını açar.
      mustChangePassword: result.mustChangePassword,
      // Barındırılan masaüstü: cihaz takibi alanları yalnız o akışta (LAN cevabı bayt-aynı).
      ...(result.newDevice !== undefined
        ? {
            newDevice: result.newDevice === true,
            deviceRemembered: Boolean(result.trustedDevice),
            ...(result.trustedDevice
              ? { trustedDeviceToken: result.trustedDevice.token, trustedDeviceMaxAgeSeconds: result.trustedDevice.maxAgeSeconds }
              : {}),
          }
        : {}),
    },
    message: "Giriş başarılı",
  });
}

export class AuthController {
  /**
   * @openapi
   * /api/auth/login:
   *   post:
   *     tags: [Auth]
   *     summary: Kullanıcı girişi
   *     description: Kullanıcı adı ve şifre ile giriş yaparak JWT token alır.
   *     requestBody:
   *       required: true
   *       content:
   *         application/json:
   *           schema:
   *             type: object
   *             required: [username, password]
   *             properties:
   *               username:
   *                 type: string
   *                 example: admin
   *               password:
   *                 type: string
   *                 example: 123123
   *               totpCode:
   *                 type: string
   *                 description: Hesabında TOTP açık kullanıcı için 6 haneli kod ya da kurtarma kodu
   *               passwordChangeCapable:
   *                 type: boolean
   *                 description: Tablet zorunlu parola değişimi adımını taşıyor; değişim bekleyen hesap kısıtlı token alır
   *               rememberDevice:
   *                 type: boolean
   *                 description: Web çerez kipi kod adımı — "Bu cihazı N gün hatırla" (auth.trustedDeviceDays > 0); belirteç yalnız httpOnly tekserp_cihaz çerezine yazılır
   *     responses:
   *       200:
   *         description: Başarılı giriş (mustChangePassword true ise token yalnız me/logout/change-password'e geçer)
   *       403:
   *         description: PASSWORD_CHANGE_REQUIRED (değişim adımı olmayan tablet) ya da CHANNEL_DENIED
   *       401:
   *         description: Geçersiz kimlik bilgisi ya da TOTP_INVALID
   *       409:
   *         description: TOTP_REQUIRED (hesapta iki adımlı doğrulama açık, kod gönderilmedi) ya da SESSION_EXISTS
   */
  static async login(req: Request, res: Response, next: NextFunction): Promise<void> {
    const body = (() => {
      try {
        return loginSchema.parse(req.body);
      } catch (error) {
        next(error);
        return null;
      }
    })();
    if (!body) return;

    const ipAddress = req.ip ?? null;
    // Deneme kilidi — kart/PIN yollarıyla AYNI mekanizma (denetim 2026-08-09,
    // F-KIM-GUV-001). Klasik şifre girişi bu kilide BAĞLI DEĞİLDİ: sınırsız
    // deneme yapılabiliyordu ve her deneme bcryptjs (maliyet 10) hesabını TEK
    // event loop'ta koşturduğu için aynı boşluk hem hesap ele geçirme hem hizmet
    // kesintisi yoluydu.
    //
    // ⚠️ SIRA LOAD-BEARING: rezervasyon `AuthService.login`den (dolayısıyla
    // bcrypt.compare'den) ÖNCE. Ters sırada kilitli bir anahtar da CPU harcamaya
    // devam eder, yani DoS ayağı hiç kapanmaz.
    //
    // ⚠️ ANAHTAR ORTAMA GÖRE İKİ BİÇİMDE (bkz. login-lockout.ts başlığı):
    //  • Fabrika (TRUST_PROXY yok) → geniş kova = req.ip (×1, eşik bugünkü gibi;
    //    kullanıcı adı değiştirmek spraying'e kapı açmaz) + dar `ip|kullanıcı` kovası
    //    (Y4: başarılı giriş geniş kovadan yalnız kendi hatalarını düşer, settleLoginSuccess).
    //  • Ters vekil arkasında → İKİ kova: dar (`ip|kullanıcı`, ×1) hesabı korur,
    //    geniş (`ip`, ×5) spraying'i yakalar. Orada tek-IP kilidi ANLAMSIZDIR:
    //    tüm ziyaretçiler kenar IP'sinden gelir ve şifresini yanlış giren ilk
    //    kişi herkesi kilitlerdi.
    // Kimlik olarak kullanıcı adı verilir — SIR DEĞİLDİR (şifre asla anahtara girmez).
    //
    // ⚠️ Kilit KAPATILAMAZ (O-04, 2026-10-12): adı "pin" olsa da ŞİFRE girişini de
    // kapsar; `auth.pinLockout*` yalnız eşik/ceza süresini ayarlar.
    // Y2: hesap başına yumuşak kova (IP'den bağımsız; sert kilit yok) — bcrypt'ten ve kilit sayacından ÖNCE.
    const throttled = applyAccountThrottle(req, res, body.username);
    if (throttled) return next(throttled);
    const lockoutKey = resolveLoginLockoutKeys(req, `u:${body.username}`);
    const lock = await reserveLoginAttempt(lockoutKey);
    // ⚠️ DENETİM: kilit YALNIZ KURULDUĞU ANDA yazılır (ayar şifresi kapısıyla
    // AYNI kural — iki yol aynı sayacı paylaşıyor, denetim davranışı da
    // ayrışmamalı). Eskiden bu yol hiç yazmıyordu: "5 yanlış parolada hesap
    // kilitlendi" olayı Sistem Kayıtları'nda GÖRÜNMÜYORDU (yalnız LOGIN_FAILED
    // satırları vardı, kilidin kurulduğu an ayırt edilemiyordu). `blocked`
    // dalına yazmak ise 429 başına bir satır demekti — sel.
    if (lock.justLocked) {
      await AuditService.logEvent({
        category: "AUTH",
        action: "LOGIN_LOCKED",
        recordId: body.username,
        ipAddress,
        payload: { retryAfterSec: lock.retryAfterSec },
      });
    }
    if (lock.blocked) {
      releaseAccountAttempt(req);
      next(
        AppError.tooManyRequests(
          `Çok fazla hatalı giriş denemesi. ${lock.retryAfterSec} saniye sonra tekrar deneyin.`,
          { code: "LOGIN_LOCKED", retryAfterSec: lock.retryAfterSec },
        ),
      );
      return;
    }
    const ctx: LoginContext = {
      clientType: body.clientType,
      deviceId: resolveLoginDeviceId(req),
      confirmKick: body.confirmKick,
      totpCode: body.totpCode,
      totpCapable: body.totpCapable,
      clientVersion: resolveClientVersion(req),
      passwordChangeCapable: body.passwordChangeCapable,
      rememberDevice: body.rememberDevice === true,
      ...webLoginContext(req, body.clientType, ipAddress),
      ...hostedBearerLoginContext(req, body.clientType, ipAddress),
    };

    try {
      const result = await AuthService.login(body.username, body.password, ctx);
      settleLoginSuccess(lockoutKey, "account");
      recordAccountSuccess(req, body.username);

      // SystemLog'a AUTH event (Sistem Kayıtları sayfası bunu okur).
      void AuditService.logEvent({
        category: "AUTH",
        action: "LOGIN_SUCCESS",
        userId: result.user.userId,
        recordId: body.username,
        ipAddress,
      });

      respondLogin(res, body.clientType, result);
    } catch (error) {
      // F49 (kart/PIN ile aynı kural): yalnız 401 brute-force sayılır. 409
      // SESSION_EXISTS / 403 gibi sonuçlar kimlik-bilgisi denemesi DEĞİLDİR →
      // assume-fail rezervasyonunu geri al, yoksa "başka cihazda oturum açık"
      // uyarısını üst üste gören meşru kullanıcı kendini 429'a kilitlerdi.
      const isCredentialError = error instanceof AppError && error.statusCode === 401;
      if (!isCredentialError) releaseLoginAttempt(lockoutKey);
      settleAccountAttempt(req, body.username, isCredentialError);
      // 503 AUTH_BUSY saldırı altında saniyede onlarca döner — audit satırı tabloyu şişirirdi.
      // D4: internete açık kurulumda aynı ad + IP'nin hatası dakikada tek satır + özet.
      const reason = error instanceof Error ? error.message : "unknown";
      if (!isAuthBusyError(error) && (!isCredentialError || shouldWriteLoginFailure(body.username, ipAddress, reason))) {
        void AuditService.logEvent({
          category: "AUTH",
          action: isCredentialError ? "LOGIN_FAILED" : "LOGIN_CONFLICT",
          recordId: body.username,
          ipAddress,
          payload: {
            statusCode: error instanceof AppError ? error.statusCode : 500,
            reason,
          },
        });
      }
      next(error);
    }
  }

  /**
   * @openapi
   * /api/auth/login-card:
   *   post:
   *     tags: [Auth]
   *     summary: QR personel kartıyla giriş (auth.loginMethods "card" içerirken)
   *     description: Body { cardCode } — "TEKSU:<userId>:<token>". Yöntem kapalıysa 403.
   *     responses:
   *       200: { description: Başarılı giriş }
   *       401: { description: Kart geçersiz/iptal ya da SHORT_CREDENTIAL_KEY_MISMATCH ya da TOTP_INVALID }
   *       403: { description: Kartla giriş kapalı ya da DEVICE_NOT_APPROVED ya da TOTP_ENROLLMENT_REQUIRED (süperadminde 2FA kurulmamış) }
   *       409: { description: TOTP_REQUIRED — totpCode ile yeniden gönderilir (süperadminde hep; diğerlerinde auth.shortCredentialTotpRequired) }
   */
  static async loginCard(req: Request, res: Response, next: NextFunction): Promise<void> {
    const body = (() => {
      try {
        return loginCardSchema.parse(req.body);
      } catch (error) {
        next(error);
        return null;
      }
    })();
    if (!body) return;

    const ipAddress = req.ip ?? null;
    if (await rejectUnapprovedDevice(req, next)) return;
    // Deneme kilidi: IP/cihaz başına ardışık yanlış kartı throttle et (brute-force).
    // ⚠️ KİMLİK = CİHAZ, kart kodu DEĞİL. Kart kodu bir SIRDIR (`TEKSU:<id>:<token>`) —
    // onu kova anahtarına yazmak sırrı bellek-içi bir haritaya taşırdı; üstelik
    // saldırgan her denemede farklı kod gönderdiği için kova hiç dolmaz, yani
    // koruma sessizce KAYBOLURDU. Cihaz kimliği ise tabletler arası ayrım için
    // yeterli: ters vekil arkasında aynı IP'yi paylaşan iki tablet birbirini
    // kilitlemez. Cihaz kimliği yoksa "-" ile tek kovaya düşülür (fabrika davranışı).
    // Kart kodundaki kullanıcı kimliği SIR DEĞİLDİR: aynı kişinin kartına farklı cihaz/IP'lerden
    // dağıtılmış denemeyi de sayan kullanıcı kovası.
    const cardUser = parseCardCode(body.cardCode)?.userId ?? null;
    const lockoutKey: LockoutKeySpec[] = [
      ...resolveLoginLockoutKeys(req, `card:${resolveLoginDeviceId(req) ?? "-"}`),
      ...(cardUser ? [{ key: `card-user:${cardUser}`, budgetMultiplier: 1 }] : []),
    ];
    // F20: rezervasyon = blok kontrolü + (fail varsayımıyla) sayaç artışı tek atomik çağrıda.
    const lock = await reserveLoginAttempt(lockoutKey);
    await auditLockedOnce(lock, "card", req);
    if (lock.blocked) {
      releaseAccountAttempt(req);
      next(
        AppError.tooManyRequests(
          `Çok fazla hatalı giriş denemesi. ${lock.retryAfterSec} saniye sonra tekrar deneyin.`,
          { code: "LOGIN_LOCKED", retryAfterSec: lock.retryAfterSec },
        ),
      );
      return;
    }
    const ctx: LoginContext = {
      clientType: body.clientType,
      deviceId: resolveLoginDeviceId(req),
      confirmKick: body.confirmKick,
      totpCode: body.totpCode,
      totpCapable: body.totpCapable,
      clientVersion: resolveClientVersion(req),
      ...webLoginContext(req, body.clientType, ipAddress),
    };
    try {
      const result = await AuthService.loginWithCard(body.cardCode, ctx);
      settleLoginSuccess(lockoutKey, "device");
      void AuditService.logEvent({
        category: "AUTH",
        action: "LOGIN_SUCCESS",
        userId: result.user.userId,
        recordId: result.user.username,
        ipAddress,
        payload: { method: "card" },
      });
      respondLogin(res, body.clientType, result);
    } catch (error) {
      // F49: yalnız 401 (kimlik-bilgisi hatası) brute-force sayılır. 409 SESSION_EXISTS
      // / 403 (yöntem kapalı / erişim yok) brute-force DEĞİL → assume-fail rezervasyonunu
      // geri al (paylaşımlı tablet 429'a kilitlenmesin). F20: deneme zaten reserve'de sayıldı.
      const isCredentialError = error instanceof AppError && error.statusCode === 401;
      if (!isCredentialError) releaseLoginAttempt(lockoutKey);
      void AuditService.logEvent({
        category: "AUTH",
        action: isCredentialError ? "LOGIN_FAILED" : "LOGIN_CONFLICT",
        recordId: "card",
        ipAddress,
        payload: {
          method: "card",
          statusCode: error instanceof AppError ? error.statusCode : 500,
          reason: error instanceof Error ? error.message : "unknown",
        },
      });
      next(error);
    }
  }

  /**
   * @openapi
   * /api/auth/login-quick-pin:
   *   post:
   *     tags: [Auth]
   *     summary: SALT hızlı-PIN ile giriş (auth.loginMethods "pin" içerirken)
   *     description: Body { pin } — kullanıcı seçme yok; PIN benzersiz olduğundan kimliği tek başına belirler.
   *     responses:
   *       200: { description: Başarılı giriş }
   *       401: { description: PIN tanınmadı ya da SHORT_CREDENTIAL_KEY_MISMATCH ya da TOTP_INVALID }
   *       403: { description: Hızlı PIN girişi kapalı ya da DEVICE_NOT_APPROVED ya da TOTP_ENROLLMENT_REQUIRED (süperadminde 2FA kurulmamış) }
   *       409: { description: TOTP_REQUIRED — totpCode ile yeniden gönderilir (süperadminde hep; diğerlerinde auth.shortCredentialTotpRequired) }
   */
  static async loginQuickPin(req: Request, res: Response, next: NextFunction): Promise<void> {
    const body = (() => {
      try {
        return loginQuickPinSchema.parse(req.body);
      } catch (error) {
        next(error);
        return null;
      }
    })();
    if (!body) return;

    const ipAddress = req.ip ?? null;
    if (await rejectUnapprovedDevice(req, next)) return;
    // Deneme kilidi: IP/cihaz başına ardışık yanlış PIN'i throttle et (brute-force).
    // ⚠️ KİMLİK = CİHAZ, PIN DEĞİL — kart yolundaki gerekçenin aynısı: PIN hem
    // kimlik hem sırdır, anahtara yazılamaz ve her denemede değiştiği için kovayı
    // hiç doldurmazdı.
    const lockoutKey = [
      ...resolveLoginLockoutKeys(req, `pin:${resolveLoginDeviceId(req) ?? "-"}`),
      ...pinDeviceLockoutKeys(req.device?.deviceId),
    ];
    // F20: rezervasyon = blok kontrolü + (fail varsayımıyla) sayaç artışı tek atomik çağrıda.
    const lock = await reserveLoginAttempt(lockoutKey);
    await auditLockedOnce(lock, "quick-pin", req);
    if (lock.blocked) {
      releaseAccountAttempt(req);
      next(
        AppError.tooManyRequests(
          `Çok fazla hatalı giriş denemesi. ${lock.retryAfterSec} saniye sonra tekrar deneyin.`,
          { code: "LOGIN_LOCKED", retryAfterSec: lock.retryAfterSec },
        ),
      );
      return;
    }
    const ctx: LoginContext = {
      clientType: body.clientType,
      deviceId: resolveLoginDeviceId(req),
      confirmKick: body.confirmKick,
      totpCode: body.totpCode,
      totpCapable: body.totpCapable,
      clientVersion: resolveClientVersion(req),
      ...webLoginContext(req, body.clientType, ipAddress),
    };
    try {
      const result = await AuthService.loginWithQuickPin(body.pin, ctx);
      settleLoginSuccess(lockoutKey, "device");
      void AuditService.logEvent({
        category: "AUTH",
        action: "LOGIN_SUCCESS",
        userId: result.user.userId,
        recordId: result.user.username,
        ipAddress,
        payload: { method: "quick-pin" },
      });
      respondLogin(res, body.clientType, result);
    } catch (error) {
      // F49: yalnız 401 brute-force sayılır; 409/403 assume-fail'i geri al (F20 reserve).
      const isCredentialError = error instanceof AppError && error.statusCode === 401;
      if (!isCredentialError) releaseLoginAttempt(lockoutKey);
      void AuditService.logEvent({
        category: "AUTH",
        action: isCredentialError ? "LOGIN_FAILED" : "LOGIN_CONFLICT",
        recordId: "quick-pin",
        ipAddress,
        payload: {
          method: "quick-pin",
          statusCode: error instanceof AppError ? error.statusCode : 500,
          reason: error instanceof Error ? error.message : "unknown",
        },
      });
      next(error);
    }
  }

  /**
   * @openapi
   * /api/auth/login-methods:
   *   get:
   *     tags: [Auth]
   *     summary: Mobil giriş yöntemleri (public — login ekranı auth'suz okur)
   *     responses:
   *       200: { description: "{ enabled: (list|pin|card)[], primary, companyName, lisansDurduruldu, lisansEtkinlesmedi, unpairedPasswordOnly, turnstileSiteKey }" }
   */
  static async loginMethods(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const methods = await readLoginMethods();
      // Giriş ekranındaki ad lisanstan (K-7); belge unvanı `company.name` ayrı kalır.
      const companyName = screenCompanyName();
      // K5 giriş ekranı sinyali: kimliksize verilen tek lisans bilgisi (yalnız zorla + DURDURULMUŞ).
      const lisansDurduruldu = isSuspendedBeforeLogin();
      const lisansEtkinlesmedi = isActivationLockedBeforeLogin();
      // Onaysız-parola kipi: tablet personel listesi yerine kullanıcı adı + parola formu gösterir.
      const unpairedPasswordOnly = Boolean(req.unapprovedDevice);
      const turnstileSiteKey = await readTurnstilePublicSiteKey(); // V1c: alan yalnız koruma açıkken (aksi bayt-aynı)
      res.status(200).json({
        success: true,
        data: redactLoginMethods(
          { ...methods, companyName, lisansDurduruldu, lisansEtkinlesmedi, unpairedPasswordOnly, ...(turnstileSiteKey ? { turnstileSiteKey } : {}) },
          { hosted: isHostedInstallation(), approvedDevice: Boolean(req.device) },
        ),
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * @openapi
   * /api/auth/mobile-users:
   *   get:
   *     tags: [Auth]
   *     summary: Mobil login ekranı için kullanıcı listesi
   *     description: |
   *       Eşleştirilmiş tabletin login ekranında gösterilecek aktif mobil
   *       kullanıcıları döner — vardiya değişiminde işçi kendi adına dokunup
   *       6 haneli PIN'ini girer. Auth gerekmez ama `x-device-id` header'ı
   *       zorunlu; sadece aktif Device kaydı olan tablet bu listeyi çekebilir.
   *
   *       Listede yalnızca `mobile:*` veya `mobile:<screen>` yetkisi olan
   *       aktif kullanıcılar bulunur; saf admin/web kullanıcıları sızdırılmaz.
   *     parameters:
   *       - in: header
   *         name: x-device-id
   *         required: true
   *         schema: { type: string }
   *     responses:
   *       200: { description: Mobil kullanıcı listesi }
   *       401: { description: Eşleştirilmiş cihaz değil }
   */
  static async mobileUsers(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      // Eşleştirme zorunluysa yalnız eşleşmiş tablet listeyi çekebilir. Pasif modda
      // (default) eşleşmemiş cihaz da login ekranı için kullanıcı listesini alabilir.
      // Onaysız-parola kipindeki cihaz da (`req.unapprovedDevice`, yalnız eşleştirme zorunluyken doğar)
      // `req.device`sizdir → burada kapanır; kullanıcı adını bilen yazar.
      if (!req.device && (await readDevicePairingRequired())) {
        res.status(401).json({
          success: false,
          message: "Bu endpoint sadece eşleştirilmiş tabletlerden çağrılabilir.",
          code: "DEVICE_REQUIRED",
        });
        return;
      }

      const users = await AuthService.listMobileUsers();

      res.status(200).json({
        success: true,
        data: users,
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * @openapi
   * /api/auth/me:
   *   get:
   *     tags: [Auth]
   *     summary: Mevcut kullanıcı bilgisi
   *     description: JWT token'dan mevcut kullanıcının bilgilerini döner.
   *     security:
   *       - bearerAuth: []
   *     responses:
   *       200:
   *         description: Kullanıcı bilgisi
   *       401:
   *         description: Yetkisiz erişim
   */
  static async me(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      // JWT payload (req.user) ham `iat`/`exp` claim'lerini içeriyor — domain
      // modelinde anlamı yok, response'a sızdırmıyoruz. `fullName` UI için
      // gerekli ama JWT'de tutulmuyor; tek küçük DB hit (PK by id) ile çekiyoruz.
      const userId = req.user?.userId;
      if (!userId) {
        res.status(401).json({ success: false, message: "Token bulunamadı" });
        return;
      }

      const user = await AuthService.getActiveUserSummary(userId);
      if (!user) {
        res.status(401).json({ success: false, message: "Kullanıcı bulunamadı veya pasif" });
        return;
      }

      // Guard'ın supap dalıyla AYNI yüklem: defter "yok" diyorsa DB'den bir kez
      // doğrular (hesap boot'tan SONRA doğduysa panel kapıyla aynı anda kilitlenir —
      // 2026-09-03 V bulgusu: /auth/me `false` derken PATCH 403 yiyordu).
      const systemAccountExists = await resolveSystemAccountLock();
      // Ayar şifresi TANIMLI mı (2026-09-03 / P3). Panel bunu "Kaydet"in yanına
      // kilit rozeti çizmek ve diyaloğu ÖNCEDEN hazırlamak için okur.
      // ⚠️ SIR DEĞİL: yalnız "tanımlı mı" bilgisi döner, hash DÖNMEZ; bilgi
      // zaten ilk 403 `SETTINGS_PASSWORD_REQUIRED` ile de öğrenilirdi.
      // ⚠️ CACHE'SİZ okunur (rejim okuması): şifre kaldırıldığı ANDA panel de
      // sormayı bırakmalı.
      const settingsPasswordRequired = await isSettingsPasswordConfigured();
      // Panelin "fabrika yöneticisini aç" kartı bunu okur; ölçüt tek yüklemde.
      const factoryAdminExists = await factoryAdminExistsCheck();
      // Satıcı hesabı hâlâ ORTAK varsayılan parolayla mı: panel kırmızı bant çizer. Yalnız
      // hesabın kendisine ve kullanıcı/ayar yöneticisine; öteki herkese `false`.
      const izinler = req.user?.permissions ?? [];
      const bantGorur =
        req.isSystemAccount === true ||
        matchesPermission(izinler, "admin:users") ||
        matchesPermission(izinler, "admin:settings");
      const defaultSuperadminPasswordPending = bantGorur ? await varsayilanParolaBekliyor() : false;
      // Sistem hesabı mührü bandı (G1): aynı kitleye; öteki herkese "ok".
      const systemAccountSealStatus = bantGorur ? sealBandStatus(await sealSummary()) : "ok";
      const patronPush = await patronPushAvailable();
      // Kapalı kümeler yalnız patron oturumuna (panel çağrısına kapı okuması eklenmez); `null` = hüküm yok → alan yok.
      const patronClosedSets = matchesPermission(izinler, PATRON_LOGIN_PERMISSION) ? await closedPatronReadSets(req, res) : null;
      res.status(200).json({
        success: true,
        data: {
          userId: user.id,
          username: user.username,
          fullName: user.fullName,
          permissions: req.user?.permissions ?? [],
          // Panel "Modüller" kategorisini SALT-OKUNUR çizerken bu ikisini okur.
          // ⚠️ İkisi de SUNUCUDAN gelir, istemci türetmez: `isSystemAccount`
          // isteğin taze kimliğidir (`verifyToken`), `systemAccountExists`
          // guard'ın emniyet supabının AYNI kaynağıdır — ayrışırsa panel
          // yazılabilir gösterip 403 yerdi (ya da tersi).
          isSystemAccount: req.isSystemAccount === true,
          mustChangePassword: req.mustChangePassword === true,
          // ⚠️ `systemAccountExistsKnown()` DEĞİL (2026-09-03, D2 bulgusu).
          // Defter üç durumludur ve "bilinmiyor" hâlinde KAPI KİLİTLİDİR
          // (fail-closed). Ham okuma orada `false` derdi → panel supabı AÇIK
          // çizer, kullanıcı toggle'ı çevirir, sunucu 403 verir ve bandı da
          // çizmediği için sebep hiçbir yerde yazmaz. Boot penceresi ~3 sn'dir
          // ama job 5 denemede düşerse KALICI olur. Tek doğru ayna guard'ın
          // KENDİ yüklemidir (tembel doğrulamalı sürümü — yukarıda).
          systemAccountExists,
          settingsPasswordRequired,
          factoryAdminExists,
          defaultSuperadminPasswordPending,
          systemAccountSealStatus,
          // Yetenek müzakeresi (V1): patron uygulaması "bu fabrika neyi destekliyor"u buradan + `GET /api/feature-flags`
          // (modül bayrakları) okur; ayrı uç açılmadı. İkisi de bilgi, kapı değil.
          backendVersion: APP_VERSION,
          patronApiVersion: PATRON_API_VERSION,
          // V3a: `/api/patron/v1` altında bu sunucunun verdiği küme adları (yoksa uygulama ekranı gizler).
          patronReadSets: PATRON_READ_SETS,
          // Kurulumda modül kapısı (bayrak ya da lisans tavanı) kapalı olan kümeler — uçların AYNI kapısından; uygulama
          // menüden gizler. Alan yoksa (eski sunucu / hüküm yok) uygulama hepsini gösterir, uç 403 ile gri satır.
          ...(patronClosedSets ? { patronClosedSets } : {}),
          patronReportApi: PATRON_REPORT_API_VERSION,
          patronReportExport: PATRON_REPORT_EXPORT_VERSION,
          patronPano: PATRON_PANO_VERSION,
          ...(patronPush ? { patronPush: PATRON_PUSH_VERSION } : {}),
        },
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * @openapi
   * /api/auth/logout:
   *   post:
   *     tags: [Auth]
   *     summary: Çıkış (jti registry ile anlık iptal)
   *     description: |
   *       Bu oturumun jti'si SessionRegistry'de iptal edilir → token silinmese
   *       bile bir SONRAKI istek 401 alır (anlık revoke, best-effort: iptal yazımı
   *       düşse de logout başarılı döner). Frontend yine de token'ı local
   *       storage'dan temizlemeli. Audit log için kullanıcı çıkış event'i yazılır.
   *     security: [{ bearerAuth: [] }]
   *     responses:
   *       200: { description: Çıkış kaydedildi }
   *       401: { description: Token yok ya da geçersiz }
   */
  static async logout(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      // Bu oturumu (jti) registry'de iptal et → token silinmese bile bir sonraki
      // istek 401 alır (anlık iptal). Best-effort: iptal yazımı düşse de logout başarılı.
      await SessionRegistryService.revokeSession(req.user?.jti, "LOGOUT").catch(
        () => undefined,
      );

      void AuditService.logEvent({
        category: "AUTH",
        action: "LOGOUT",
        userId: req.user?.userId,
        recordId: req.user?.username ?? "-",
        ipAddress: req.ip ?? null,
      });

      if (isWebPanelMode()) clearSessionCookie(res);
      res.status(200).json({
        success: true,
        message: "Çıkış kaydedildi. Oturum iptal edildi — token istemci tarafında da silinmeli.",
      });
    } catch (error) {
      next(error);
    }
  }
  /**
   * GET /api/auth/totp/enroll?token= — kurulum penceresini OKU (QR göster).
   *
   * ⚠️ PUBLIC ve bu bilinçlidir: kurulumu yapan kişinin henüz oturumu yoktur
   * (2FA kurulmadan uzaktan giremiyor). Koruma kimlik değil, TOKEN'dır: tek
   * kullanımlık, 15 dk ömürlü ve yalnız `admin:users` taşıyan biri üretebilir.
   */
  static async totpEnrollRead(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const token = z.string().uuid().parse(req.query.token);
      const w = await TotpAccountService.readWindow(token);
      res.status(200).json({
        success: true,
        data: {
          username: w.username,
          otpauthUri: w.otpauthUri,
          // Elle giriş için — QR okutamayan cihazlarda tek çıkış yolu.
          secret: w.secret,
          expiresAt: w.expiresAt,
        },
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * POST /api/auth/totp/enroll — kurulumu TAMAMLA.
   * Kurtarma kodları YALNIZ BURADA, bir kez döner; sunucuda hash'li saklanır.
   */
  static async totpEnrollConsume(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const body = z
        .object({ token: z.string().uuid(), code: z.string().trim().min(1).max(16) })
        .parse(req.body);
      const out = await TotpAccountService.consumeWindow(body.token, body.code);
      res.status(200).json({
        success: true,
        data: { username: out.username, recoveryCodes: out.recoveryCodes },
        message:
          "İki adımlı doğrulama kuruldu. Kurtarma kodlarını güvenli bir yere kaydedin — " +
          "bir daha gösterilmeyecek.",
      });
    } catch (error) {
      next(error);
    }
  }


  /**
   * @openapi
   * /api/auth/change-password:
   *   post:
   *     tags: [Auth]
   *     summary: Kendi parolasını değiştir (zorunlu ilk değişim dahil)
   *     description: >
   *       Mevcut parola doğrulanır; yeni parola politikası en az 10 karakter. Başarıda bütün
   *       oturumlar kapanır (PASSWORD_RESET) — istemci yeni parolayla yeniden giriş yapar.
   *       Zorunlu parola değişimi bekleyen hesap da bu uca erişir.
   *     security:
   *       - bearerAuth: []
   *     requestBody:
   *       required: true
   *       content:
   *         application/json:
   *           schema:
   *             type: object
   *             required: [currentPassword, newPassword]
   *             properties:
   *               currentPassword: { type: string }
   *               newPassword: { type: string, minLength: 10 }
   *     responses:
   *       200: { description: Parola değişti, oturumlar kapandı }
   *       400: { description: Mevcut parola yanlış (CURRENT_PASSWORD_INVALID) ya da politika ihlali }
   *       429: { description: Çok fazla yanlış mevcut parola denemesi }
   */
  static async changePassword(req: Request, res: Response, next: NextFunction): Promise<void> {
    const userId = req.user?.userId;
    if (!userId) {
      next(AppError.unauthorized("Token bulunamadı."));
      return;
    }
    let body: { currentPassword: string; newPassword: string };
    try {
      body = changePasswordSchema.parse(req.body);
    } catch (error) {
      next(error);
      return;
    }
    // Giriş kilidiyle aynı şalter, ayrı kova: oturumu ele geçiren mevcut parolayı
    // sınırsız deneyemesin. Rezervasyon bcrypt'ten ÖNCE (giriş yolu emsali).
    const lockKeys = resolveLoginLockoutKeys(req, `cp:${userId}`).map((spec) => ({
      ...spec,
      key: `cp:${spec.key}`,
    }));
    const lock = await reserveLoginAttempt(lockKeys);
    if (lock.blocked) {
      next(
        AppError.tooManyRequests(
          `Çok fazla hatalı parola denemesi. ${lock.retryAfterSec} saniye sonra tekrar deneyin.`,
          { code: "LOGIN_LOCKED", retryAfterSec: lock.retryAfterSec },
        ),
      );
      return;
    }
    try {
      await AuthService.changeOwnPassword(userId, body.currentPassword, body.newPassword);
      settleLoginSuccess(lockKeys, "account");
      // Değişim bütün oturumları kapatır; web çerezi de ölür.
      if (isWebPanelMode()) clearSessionCookie(res);
      res.status(200).json({
        success: true,
        message: "Parolanız değiştirildi. Yeni parolanızla tekrar giriş yapın.",
      });
    } catch (error) {
      const wrongCurrent =
        error instanceof AppError && error.details?.code === CURRENT_PASSWORD_INVALID_CODE;
      if (!wrongCurrent) releaseLoginAttempt(lockKeys);
      next(error);
    }
  }

  /**
   * @openapi
   * /api/auth/web-totp:
   *   get:
   *     tags: [Auth]
   *     summary: İnternetten (web paneli) girişte doğrulama kodu — kendi tercihim
   *     description: Fabrika politikası (`auth.webTotpPolicy`) + kendi `webTotpOptOut` tercihi.
   *     security:
   *       - bearerAuth: []
   *     responses:
   *       200: { description: "policy, optOut, effective, totpEnabled, canChange" }
   *   put:
   *     tags: [Auth]
   *     summary: İnternetten girişte doğrulama kodunu KENDİ hesabımda kapat/aç
   *     description: >
   *       Kapatmak (`optOut:true`) yalnız politika USER_CHOICE iken; mevcut parola + (2FA kuruluysa)
   *       güncel kod ister. Açmak serbest. Sistem hesabı değiştiremez. Başka kullanıcı adına yazma yolu YOK.
   *     security:
   *       - bearerAuth: []
   *     requestBody:
   *       required: true
   *       content:
   *         application/json:
   *           schema:
   *             type: object
   *             required: [optOut]
   *             properties:
   *               optOut: { type: boolean }
   *               currentPassword: { type: string }
   *               totpCode: { type: string }
   *     responses:
   *       200: { description: Tercih kaydedildi }
   *       400: { description: Mevcut parola yanlış (CURRENT_PASSWORD_INVALID) ya da kod eksik/yanlış (TOTP_REQUIRED/TOTP_INVALID) }
   *       403: { description: Sistem hesabı (WEB_TOTP_SYSTEM_ACCOUNT) }
   *       409: { description: Politika herkese zorunlu (WEB_TOTP_POLICY_REQUIRED) ya da eşzamanlı değişim }
   *       429: { description: Çok fazla yanlış deneme }
   */
  static async webTotpGet(req: Request, res: Response, next: NextFunction): Promise<void> {
    const userId = req.user?.userId;
    if (!userId) {
      next(AppError.unauthorized("Token bulunamadı."));
      return;
    }
    try {
      res.status(200).json({ success: true, data: await WebTotpService.getOwnState(userId) });
    } catch (error) {
      next(error);
    }
  }

  static async webTotpSet(req: Request, res: Response, next: NextFunction): Promise<void> {
    const userId = req.user?.userId;
    if (!userId) {
      next(AppError.unauthorized("Token bulunamadı."));
      return;
    }
    let body: z.infer<typeof webTotpSchema>;
    try {
      body = webTotpSchema.parse(req.body);
    } catch (error) {
      next(error);
      return;
    }
    // Parola değişimiyle aynı kalıp, ayrı kova: oturumu ele geçiren parola/kodu sınırsız deneyemesin.
    const lockKeys = resolveLoginLockoutKeys(req, `wt:${userId}`).map((spec) => ({ ...spec, key: `wt:${spec.key}` }));
    const lock = await reserveLoginAttempt(lockKeys);
    if (lock.blocked) {
      next(
        AppError.tooManyRequests(
          `Çok fazla hatalı deneme. ${lock.retryAfterSec} saniye sonra tekrar deneyin.`,
          { code: "LOGIN_LOCKED", retryAfterSec: lock.retryAfterSec },
        ),
      );
      return;
    }
    try {
      const data = await WebTotpService.setOwnOptOut(userId, body);
      settleLoginSuccess(lockKeys, "account");
      res.status(200).json({ success: true, data });
    } catch (error) {
      const code = error instanceof AppError ? error.details?.code : undefined;
      const wrong = code === CURRENT_PASSWORD_INVALID_CODE || code === "TOTP_INVALID";
      if (!wrong) releaseLoginAttempt(lockKeys);
      next(error);
    }
  }

  /**
   * @openapi
   * /api/auth/trusted-devices:
   *   get:
   *     tags: [Auth]
   *     summary: Kendi hesabımda web girişinde hatırlanan cihazlar (son 50; belirteç/özet dönmez)
   *     security: [{ bearerAuth: [] }]
   */
  static async trustedDevicesList(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = req.user?.userId as string;
      res.status(200).json({ success: true, data: await TrustedDeviceService.list(userId) });
    } catch (error) {
      next(error);
    }
  }

  /**
   * @openapi
   * /api/auth/trusted-devices/{id}/revoke:
   *   post:
   *     tags: [Auth]
   *     summary: Kendi hatırlanan bir cihazımı kaldır (yalnız kendi kaydı; başkasınınki 404)
   *     security: [{ bearerAuth: [] }]
   *     responses:
   *       404: { description: TRUSTED_DEVICE_NOT_FOUND }
   *       409: { description: TRUSTED_DEVICE_ALREADY_REVOKED }
   */
  static async trustedDeviceRevoke(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      emptyBodySchema.parse(req.body ?? {});
      const userId = req.user?.userId as string;
      const { deviceId } = parseTrustedDeviceIds(userId, req.params.id as string);
      await TrustedDeviceService.revoke({ userId, deviceId: deviceId!, actorId: userId, reason: "SELF" });
      res.status(200).json({ success: true, message: "Cihaz kaldırıldı" });
    } catch (error) {
      next(error);
    }
  }

  /**
   * @openapi
   * /api/auth/trusted-devices/revoke-all:
   *   post:
   *     tags: [Auth]
   *     summary: Kendi hatırlanan bütün cihazlarımı kaldır
   *     security: [{ bearerAuth: [] }]
   */
  static async trustedDevicesRevokeAll(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      emptyBodySchema.parse(req.body ?? {});
      const userId = req.user?.userId as string;
      const revoked = await TrustedDeviceService.revokeAll({ userId, actorId: userId, reason: "SELF" });
      res.status(200).json({ success: true, data: { revoked } });
    } catch (error) {
      next(error);
    }
  }
}

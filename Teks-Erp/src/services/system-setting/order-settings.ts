// =============================================================================
// TeksERP - System Setting / sipariş ayarları
// =============================================================================
// Teslim toleransı (%): siparişin "planlanan pay" durumunda (tam/eksik/fazla) TAM sayılan
// bant. Yalnız GÖRÜNÜMDÜR — pay tavanı, sevk, sipariş kapanışı bundan okumaz.
// Varsayılan 0 = bugünkü katı okuma; dışa açık ad cepheden (`../system-setting.service`).
// =============================================================================

import prisma from "../../lib/prisma";
import { asNumber } from "./core";
import { SETTING_KEYS } from "./keys";

export const ORDER_DELIVERY_TOLERANCE_MAX_PCT = 20;
export const DEFAULT_ORDER_DELIVERY_TOLERANCE_PCT = 0;

/** Kayıt yok/çöp/aralık dışı → 0 (varsayılan); `0` geçerli. */
export async function readOrderDeliveryTolerancePct(tx?: Pick<typeof prisma, "systemSetting">): Promise<number> {
  const setting = await (tx ?? prisma).systemSetting.findUnique({
    where: { key: SETTING_KEYS.ORDER_DELIVERY_TOLERANCE_PCT },
    select: { value: true },
  });
  if (!setting) return DEFAULT_ORDER_DELIVERY_TOLERANCE_PCT;
  const parsed = asNumber(setting.value);
  if (parsed === null || !Number.isFinite(parsed) || parsed < 0 || parsed > ORDER_DELIVERY_TOLERANCE_MAX_PCT) {
    return DEFAULT_ORDER_DELIVERY_TOLERANCE_PCT;
  }
  return parsed;
}

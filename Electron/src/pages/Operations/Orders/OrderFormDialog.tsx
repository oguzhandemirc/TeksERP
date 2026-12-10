import { useEffect, useMemo, useState } from "react";
import { useDirtyCloseGuard } from "@/components/forms/useDirtyCloseGuard";
import { Controller, useForm, type Resolver } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { usePulseSync } from "@/hooks/usePulseSync";
import { OrderLinesEditor, type OrderLineErrors } from "./OrderLinesEditor";
import { apiErrorMessage, orderNumberConflictMessage } from "./OrderNumberField";
import { OrderFormHeaderFields } from "./OrderFormHeaderFields";
import type { Order } from "./types";
import {
  newLineClientId,
  orderFormDefaults,
  orderFormSchema,
  type OrderFormValues,
} from "./schema";
import { TERIM } from "@/lib/terim";
import { toleranceToFormText } from "./lineTolerance";
import { formatQty } from "@/lib/format";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Edit mode: doluysa pre-fill + header-only update. Yoksa create. */
  order?: Order | null;
  onSubmit: (values: OrderFormValues) => Promise<void>;
  isSubmitting?: boolean;
}

function orderToFormValues(order: Order): OrderFormValues {
  return {
    // Düzenlemede numara salt-okunur gösterilir (backend update'te zaten yazmaz).
    orderNumber: order.orderNumber ?? "",
    customerId: order.customerId,
    branchId: order.branchId,
    currency: order.currency,
    deadline: order.deadline ? order.deadline.slice(0, 10) : "",
    lines: order.lines.map((l) => ({
      clientId: l.id ?? newLineClientId(),
      itemId: l.itemId,
      colorId: l.colorId,
      quantity: l.quantity,
      unit: l.unit,
      width: l.width,
      unitPrice: l.unitPrice ?? "",
      customerItemName: l.customerItemName ?? "",
      customerColorName: l.customerColorName ?? "",
      requiredPropertyIds: (l.requiredProperties ?? []).map((p) => p.propertyId),
      cutNote: l.cutNote ?? "",
      tolerancePct: toleranceToFormText(l.tolerancePct),
      recipeId: l.recipeId ?? null,
      pieceLengthM: l.pieceLengthM == null ? null : Number(l.pieceLengthM),
      targetValues: (l.targetValues ?? []).map((t) => ({ propertyId: t.propertyId, valueId: t.valueId })),
    })),
  };
}

export function OrderFormDialog({ open, onOpenChange, order, onSubmit, isSubmitting }: Props) {
  // Müşteri seçici, kalem alanları ve "Kalem Ekle" butonu aynı paylaşılan saatten
  // beslenir ([[usePulseSync]]) — hepsi aynı hız + aynı fazda yanıp söner.
  const dim = usePulseSync();

  const isEdit = Boolean(order);
  const partialShipped = order?.status === "PARTIAL_SHIPPED";
  const headerLocked = partialShipped;
  // Kalem düzenleme: PARTIAL_SHIPPED değil + hiçbir kalem aktif (CANCELLED dışı)
  // bir WO'ya bağlı değil. Aksi halde kalemler kilitli — bilgi notu gösterilir.
  const linesEditable =
    !isEdit ||
    (!partialShipped &&
      (order?.lines ?? []).every((l) =>
        (l.workOrderLinks ?? []).every((link) => link.workOrder.status === "CANCELLED"),
      ));
  const form = useForm<OrderFormValues>({
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    resolver: zodResolver(orderFormSchema as any) as unknown as Resolver<OrderFormValues>,
    defaultValues: orderFormDefaults,
  });

  // Kirlilik: RHF `isDirty` ya da kalem listesi açılıştakinden (JSON tabanı) farklı.
  const [initialLinesJson, setInitialLinesJson] = useState("[]");
  const dirty = form.formState.isDirty || JSON.stringify(form.watch("lines") ?? []) !== initialLinesJson;
  const { requestClose, confirmDialog } = useDirtyCloseGuard(open, dirty, onOpenChange);

  useEffect(() => {
    if (!open) return;
    const initial = order ? orderToFormValues(order) : orderFormDefaults;
    form.reset(initial);
    setInitialLinesJson(JSON.stringify(initial.lines ?? []));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, order?.id]);

  const lineSummary = useMemo(() => {
    if (!order) return "";
    // Özet AKTİF kalemleri anlatır — iptal edilmiş kalemin metrajı üretilecek
    // işe dahil değildir ve toplamı şişirirdi.
    const active = order.lines.filter((l) => l.cancelledAt == null);
    const totalQty = active.reduce((acc, l) => acc + Number(l.quantity), 0);
    const cancelled = order.lines.length - active.length;
    return (
      `${active.length} kalem · toplam ${formatQty(totalQty)} m` +
      (cancelled > 0 ? ` (${cancelled} iptal)` : "")
    );
  }, [order]);

  return (
    <Dialog open={open} onOpenChange={requestClose}>
      {/* ⑤ Boyut SABİT (h-[88vh], max-w-6xl): başlık + üst alanlar sabit, kalem listesi kendi kaydırıcısında,
          alt düğmeler sabit — kalem sayısı değişince modal büyüyüp küçülmez. */}
      <DialogContent className="flex h-[88vh] max-w-6xl flex-col gap-0 overflow-hidden p-0">
        <DialogHeader className="shrink-0 border-b border-border/70 px-6 pb-4 pt-5">
          <DialogTitle>{isEdit ? "Sipariş Düzenle" : "Yeni Sipariş"}</DialogTitle>
          <DialogDescription>
            {isEdit
              ? partialShipped
                ? "Sipariş kısmi sevk edilmiş — sadece termin güncellenebilir."
                : linesEditable
                  ? `${TERIM.terbiyeIsEmri.cumleBasi.yalin} açılmadığı için kalemler hâlâ düzenlenebilir.`
                  : `${TERIM.terbiyeIsEmri.cumleBasi.yalin} açılmış — sadece üst-düzey alanlar güncellenebilir.`
              : "Müşteri sipariş bilgisi + en az bir kalem. Sipariş numarası otomatik atanır."}
          </DialogDescription>
        </DialogHeader>

        <form
          onSubmit={form.handleSubmit(async (v) => {
            try {
              await onSubmit(v);
            } catch (err) {
              // ② Sipariş no çakışması ALAN hatasıdır (toast değil). Elle numarada servis genel toast'ı
              // bastırdığı için öteki hataları burada toast'larız; otomatik numarada genel toast zaten çıktı.
              const msg = orderNumberConflictMessage(err);
              if (msg) {
                form.setError("orderNumber", { type: "manual", message: msg });
                return;
              }
              if (v.orderNumber?.trim()) toast.error(apiErrorMessage(err));
              throw err;
            }
          })}
          className="flex min-h-0 flex-1 flex-col"
        >
          <div className="flex min-h-0 flex-1 flex-col gap-4 bg-muted/40 px-6 py-5">
            <section data-order-form-section="terms" className="shrink-0 rounded-xl border border-card-border bg-card p-4 shadow-card">
              <h3 className="mb-3 text-xs font-bold uppercase tracking-wide text-muted-foreground">Müşteri ve şartlar</h3>
              <OrderFormHeaderFields form={form} isEdit={isEdit} headerLocked={headerLocked} dim={dim} />
            </section>
          {linesEditable ? (
            <section data-order-form-section="lines" className="min-h-0 flex-1 overflow-y-auto rounded-xl border border-card-border bg-card p-4 shadow-card">
              <Controller
                control={form.control}
                name="lines"
                render={({ field, fieldState }) => (
                  <OrderLinesEditor
                    value={field.value}
                    onChange={field.onChange}
                    error={fieldState.error?.message}
                    // RHF dizi alanının hata tipi `Merge<FieldError, …>[]`
                    // birleşimidir; editör yalnız `itemId`/`quantity` mesajını
                    // okur. Daraltma `any` değil ADI OLAN bir tipe yapılır.
                    lineErrors={form.formState.errors.lines as unknown as OrderLineErrors}
                    customerId={form.watch("customerId") || null}
                    // SALE fiyat önerisinin para birimi bağlamı (F2 dikişi 2026-08-14).
                    currency={form.watch("currency")}
                  />
                )}
              />
            </section>
          ) : (
            <div className="rounded-xl border border-card-border bg-card p-4 text-xs text-muted-foreground shadow-card">
              <span className="font-medium text-foreground">Kalemler kilitli</span> · {lineSummary}.{" "}
              {TERIM.terbiyeIsEmri.cumleBasi.yalin} açılmış kalemleri değiştirmek için önce {TERIM.terbiyeIsEmri.cekimKucuk.belirtme} iptal et.
            </div>
          )}
          </div>

          <DialogFooter className="shrink-0 border-t border-border/70 bg-card px-6 py-3">
            <Button type="button" variant="outline" onClick={() => requestClose(false)}>
              Vazgeç
            </Button>
            <Button type="submit" disabled={isSubmitting} className="min-w-36">
              {isSubmitting
                ? isEdit
                  ? "Güncelleniyor..."
                  : "Oluşturuluyor..."
                : isEdit
                  ? "Güncelle"
                  : "Sipariş Oluştur"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
      {/* Onay ayrı (iç içe) Radix diyaloğu; kapanışı yalnız onaylanırsa ana forma iletilir. */}
      {confirmDialog}
    </Dialog>
  );
}

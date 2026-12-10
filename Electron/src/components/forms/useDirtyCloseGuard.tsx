import { useState, type ReactNode } from "react";
import { ConfirmDialog } from "@/components/forms/ConfirmDialog";
import { useDirtyTab } from "@/components/layout/tabs/dirty-tabs";

/**
 * Kirli form diyaloğu kapatma bekçisi: X / Esc / arka plana tık / Vazgeç HEPSİ `requestClose`tan
 * geçer; form kirliyse onay sorulur (`CustomerFormDialog` deseni). Sekme de kirli ilan edilir
 * (sekme kapatma sorusu). Başarılı kayıt kapanışı üst bileşenin kendi `onOpenChange(false)`'ıyla olur.
 */
export function useDirtyCloseGuard(
  open: boolean,
  dirty: boolean,
  onOpenChange: (open: boolean) => void,
): { requestClose: (next: boolean) => void; confirmDialog: ReactNode } {
  const [asking, setAsking] = useState(false);
  useDirtyTab(open && dirty);
  const requestClose = (next: boolean) => {
    if (!next && dirty) {
      setAsking(true);
      return;
    }
    onOpenChange(next);
  };
  const confirmDialog = (
    <ConfirmDialog
      open={asking}
      onOpenChange={setAsking}
      title="Kaydedilmemiş değişiklikler"
      description="Bu formda kaydedilmemiş değişiklikler var. Kapatırsanız girdiğiniz bilgiler kaybolur. Kapatmak istediğinize emin misiniz?"
      confirmLabel="Kapat, kaydetme"
      cancelLabel="Formda kal"
      destructive
      onConfirm={() => {
        setAsking(false);
        onOpenChange(false);
      }}
    />
  );
  return { requestClose, confirmDialog };
}

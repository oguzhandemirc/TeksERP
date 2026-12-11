// Dokuma iş emri sağ paneli — listesi olmayan ekranlar için (İş Emirleri birleşik listesi, bağlantılar).
// Kaydı kimlikten yükler; eylemler Dokuma İş Emirleri sayfasıyla aynı diyaloglar ve aynı mutasyonlar (ikinci yazar yok).
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { weavingOrderService } from "./service";
import { WeavingOrderDetailSheet } from "./WeavingOrderDetailSheet";
import { WeavingOrderFormDialog } from "./WeavingOrderFormDialog";
import { WeavingOrderCancelDialog, WeavingOrderCloseDialog } from "./WeavingOrderActionDialogs";
import { FasonSheet } from "./fason/FasonSheet";
import { WEAVING_ORDERS_QUERY_KEY, useWeavingOrderMutations } from "./useWeavingOrderMutations";
import type { WeavingOrder } from "./types";

const swallow = () => undefined;

interface Props {
  /** Açılacak dokuma iş emrinin kimliği; `null` panel kapalı. */
  id: string | null;
  onClose: () => void;
  /** Kayıt değişince çağıranın listesini tazelemek için ek sorgu anahtarı. */
  invalidateKey?: string;
}

export function WeavingOrderDetailHost({ id, onClose, invalidateKey }: Props) {
  const qc = useQueryClient();
  const [editing, setEditing] = useState<WeavingOrder | null>(null);
  const [closing, setClosing] = useState<WeavingOrder | null>(null);
  const [cancelling, setCancelling] = useState<WeavingOrder | null>(null);
  const [fason, setFason] = useState<WeavingOrder | null>(null);
  const q = useQuery({
    queryKey: [WEAVING_ORDERS_QUERY_KEY, "by-id", id],
    queryFn: () => weavingOrderService.getById(id!).then((r) => r.data),
    enabled: id !== null,
  });
  const { save, close, cancel } = useWeavingOrderMutations(() => {
    setEditing(null);
    setClosing(null);
    setCancelling(null);
    if (invalidateKey) void qc.invalidateQueries({ queryKey: [invalidateKey] });
  });
  const order = id !== null && q.data && q.data.id === id ? q.data : null;
  return (
    <>
      <WeavingOrderDetailSheet
        order={order}
        onClose={onClose}
        onEdit={setEditing}
        onCloseOrder={setClosing}
        onCancel={setCancelling}
        onFason={(o) => {
          onClose();
          setFason(o);
        }}
      />
      {editing && (
        <WeavingOrderFormDialog
          open
          onOpenChange={(o) => !o && setEditing(null)}
          initial={editing}
          preset={null}
          isSubmitting={save.isPending}
          onSubmit={(values, clientToken) => save.mutateAsync({ id: editing.id, values, clientToken, initial: editing })}
        />
      )}
      <WeavingOrderCloseDialog target={closing} onClose={() => setClosing(null)} isPending={close.isPending} onConfirm={(oid) => close.mutateAsync(oid).then(swallow, swallow)} />
      <FasonSheet order={fason} onClose={() => setFason(null)} />
      {cancelling && (
        <WeavingOrderCancelDialog
          target={cancelling}
          onClose={() => setCancelling(null)}
          isPending={cancel.isPending}
          onConfirm={(oid, reason) => cancel.mutateAsync({ id: oid, reason }).then(swallow, swallow)}
        />
      )}
    </>
  );
}

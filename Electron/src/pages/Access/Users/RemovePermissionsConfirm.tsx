import { ConfirmDialog } from "@/components/forms/ConfirmDialog";
import type { Permission } from "@/types/permissions";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Kayıtla silinecek yetki kimlikleri. */
  removedIds: string[];
  /** Mevcut (kayıtlı) yetki sayısı. */
  currentCount: number;
  /** Kayıttan sonra kalacak toplam. */
  nextCount: number;
  catalog: Permission[];
  onConfirm: () => void;
}

/**
 * Çok yetki kaldıran kayıttan ÖNCE onay: kayıt ucu tam küme yazar, burada
 * listelenen her yetki kayıtla birlikte silinir (yıkıcı işlemde etkilenen HER kayıt görünür).
 */
export function RemovePermissionsConfirm({
  open,
  onOpenChange,
  removedIds,
  currentCount,
  nextCount,
  catalog,
  onConfirm,
}: Props) {
  const byId = new Map(catalog.map((p) => [p.id, p]));
  const rows = removedIds
    .map((id) => byId.get(id) ?? { id, code: id, description: null })
    .sort((a, b) => a.code.localeCompare(b.code));
  const n = removedIds.length;

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title={`Dikkat: ${n} yetki kaldırılacak`}
      description={`Kullanıcının kayıtlı ${currentCount} yetkisinden ${n} tanesi silinecek; kayıttan sonra ${nextCount} yetkisi kalacak. Aşağıdaki listeyi kontrol edin.`}
      confirmLabel={`${n} yetkiyi kaldır ve kaydet`}
      cancelLabel="Vazgeç"
      destructive
      onConfirm={onConfirm}
    >
      <ul className="divide-y rounded-md border text-xs">
        {rows.map((p) => (
          <li key={p.id} className="flex flex-col px-2 py-1">
            <span className="whitespace-nowrap font-mono text-[11px] text-destructive">{p.code}</span>
            {p.description && <span className="text-muted-foreground">{p.description}</span>}
          </li>
        ))}
      </ul>
    </ConfirmDialog>
  );
}

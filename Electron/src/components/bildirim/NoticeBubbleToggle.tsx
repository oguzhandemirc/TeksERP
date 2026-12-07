// Uygulama içi bildirim baloncuğu aç/kapa — kişisel tercih (`UserPreference.bildirim.baloncuk`, varsayılan AÇIK).
// Ses ayrı ve mevcut tercihtir: Bildirim tercihleri → "Ses" (sunucu, masaüstü kanalı açık türlerde çalar).
import { Switch } from "@/components/ui/switch";
import { usePreferences } from "@/providers/PreferencesProvider";
import { bubblesEnabled } from "@/lib/bildirim/masaustu";

export function NoticeBubbleToggle() {
  const { prefs, setPreference } = usePreferences();
  const enabled = bubblesEnabled(prefs.bildirim);
  return (
    <div className="space-y-1">
      <label className="inline-flex items-center gap-2 text-sm">
        <Switch
          checked={enabled}
          aria-label="Yeni bildirim baloncuğu"
          onCheckedChange={(v) => setPreference({ bildirim: { ...(prefs.bildirim ?? {}), baloncuk: v } })}
        />
        Pencere öndeyken yeni bildirimi baloncukla göster
      </label>
      <p className="text-xs text-muted-foreground">
        Bütün türler için geçerlidir. Masaüstü bildirimi seçili türlerde baloncukla birlikte kısa bir ses çalar (Bildirim
        tercihlerindeki “Ses” açıksa ve sessiz saatte değilse).
      </p>
    </div>
  );
}

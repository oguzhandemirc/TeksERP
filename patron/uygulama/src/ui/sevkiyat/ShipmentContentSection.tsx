// Sevkiyat ayrıntısının "Çuval dökümü" bölümü — ayrı kayıt `sevkiyat-icerigi` (fabrikanın sevkiyat ayrıntısıyla aynı, BRÜT:
// iade topu kendi çuvalında rozetli). Küme sunulmuyorsa ya da kayıt yoksa (eski bulut/fabrika 404) bölüm çizilmez.
// Geniş ekranda çuvallar ve seçilen çuvalın topları ortak VeriTablosu; telefonda açılır çuval satırları.
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { kumeSunuluyor } from "../../api/yetenek";
import { can } from "../../lib/access";
import { shipmentContentView, type ContentRoll } from "../../lib/stok-cuval";
import { useSession } from "../../state/session";
import { useRemote } from "../../state/useRemote";
import { useWide } from "../Frame";
import { Card } from "../kit";
import { ListGroup, ListRow } from "../ListRow";
import { SectionHeader } from "../SectionHeader";
import { StatusBadge } from "../StatusBadge";
import { SEVK_CUVAL_SUTUNLARI, SEVK_TOP_SUTUNLARI } from "../tablo/cuval-sutunlari";
import { useTabloTercihi } from "../tablo/useTabloTercihi";
import { TabloAraclari, VeriTablosu } from "../tablo/VeriTablosu";
import { makeStyles } from "../theme-context";
import { space, typography } from "../tokens";

function RollRows({ rolls, testID }: { readonly rolls: readonly ContentRoll[]; readonly testID: string }) {
  return (
    <ListGroup testID={testID}>
      {rolls.map((t) => (
        <ListRow
          key={t.key} title={t.title} value={t.value} lines={t.lines} domain="sevkiyat"
          accessory={t.iade ? <StatusBadge kind="uyari" label="İade" size="sm" /> : t.yok ? <StatusBadge kind="kritik" label="Çuvalda değil" size="sm" /> : undefined}
          testID={`sevk-top-${t.key}`}
        />
      ))}
    </ListGroup>
  );
}

export function ShipmentContentSection({ shipmentId }: { readonly shipmentId: string }) {
  const { api, permissions } = useSession();
  const s = useStyles();
  const wide = useWide();
  const enabled = kumeSunuluyor("sevkiyat-icerigi") && can(permissions, "bulut:sevkiyat:oku");
  const r = useRemote(enabled ? `kayit:sevkiyat-icerigi:${shipmentId}` : null, () => api.record("sevkiyat-icerigi", shipmentId));
  const cuvalTablo = useTabloTercihi("tablo.sevkiyat-cuvallari", "sevkiyat-icerigi", SEVK_CUVAL_SUTUNLARI);
  const topTablo = useTabloTercihi("tablo.cuval-toplari", "sevkiyat-icerigi", SEVK_TOP_SUTUNLARI);
  const [open, setOpen] = useState<string | null>(null);
  const v = r.data ? shipmentContentView(r.data.kayit) : null;
  if (!v) return null;
  const toggle = (key: string) => setOpen(open === key ? null : key);
  const picked = wide ? v.sacks.find((c) => c.key === open) : undefined;
  return (
    <>
      <SectionHeader title="Çuval dökümü" domain="sevkiyat" count={v.sacks.length} testID="bolum-cuval-dokumu" />
      <Card domain="sevkiyat" testID="sevk-icerik-ozet">
        <Text style={s.title}>{v.summary}</Text>
        {v.detail ? <Text style={s.line}>{v.detail}</Text> : null}
      </Card>
      <TabloAraclari sutunlar={SEVK_CUVAL_SUTUNLARI} durum={cuvalTablo} testID="sevk-cuval-tablo" />
      <VeriTablosu
        sutunlar={SEVK_CUVAL_SUTUNLARI}
        kayitlar={v.sacks}
        durum={cuvalTablo}
        onPress={(c) => toggle(c.key)}
        testID="sevk-cuval-tablo"
        kart={(sacks) => sacks.map((c) => (
          <View key={c.key} style={s.sack}>
            <Pressable
              onPress={() => toggle(c.key)} accessibilityRole="button" accessibilityState={{ expanded: open === c.key }}
              accessibilityLabel={`${c.title}, ${c.line}, ${c.value}`} testID={`sevk-cuval-${c.key}`}
            >
              <ListGroup>
                <ListRow title={c.title} value={c.value} lines={[c.line]} domain="sevkiyat" icon={open === c.key ? "chevron-down" : "chevron-forward"} />
              </ListGroup>
            </Pressable>
            {open === c.key ? <RollRows rolls={c.rolls} testID={`sevk-cuval-toplar-${c.key}`} /> : null}
          </View>
        ))}
      />
      {picked ? (
        <>
          <SectionHeader title={`Toplar · ${picked.title}`} domain="sevkiyat" count={picked.rolls.length} actionLabel="Kapat" onAction={() => setOpen(null)} />
          <TabloAraclari sutunlar={SEVK_TOP_SUTUNLARI} durum={topTablo} testID="sevk-top-tablo" />
          <VeriTablosu sutunlar={SEVK_TOP_SUTUNLARI} kayitlar={picked.rolls} durum={topTablo} onPress={() => undefined} testID="sevk-top-tablo" kart={() => null} />
        </>
      ) : null}
      {v.loose.length > 0 ? (
        <>
          <SectionHeader title="Çuvalsız toplar" domain="sevkiyat" count={v.loose.length} />
          <VeriTablosu
            sutunlar={SEVK_TOP_SUTUNLARI} kayitlar={v.loose} durum={topTablo} onPress={() => undefined} testID="sevk-cuvalsiz-tablo"
            kart={(rolls) => <RollRows rolls={rolls} testID="sevk-cuvalsiz" />}
          />
        </>
      ) : null}
    </>
  );
}

const useStyles = makeStyles((t) => ({
  title: { ...typography.headline, color: t.text },
  line: { ...typography.body, color: t.textSecondary, marginTop: space.xs },
  sack: { marginBottom: space.xs },
}));

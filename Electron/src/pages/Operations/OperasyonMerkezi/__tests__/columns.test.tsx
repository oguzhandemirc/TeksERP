// Anahtarı yanıtta olmayan zincir alanının sütunu HİÇ çizilmez (izin/modül fail-closed); sütun sırası zincir
// sırasıdır; risk çipi adı + rengi eşlemesi.
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { buildOpsColumns, devereText, dokumaText, isMeasuredRow, meterText, opsKeyPresence, RiskChip, terbiyeText } from "../columns";
import { RISK_LABEL, RISK_VARIANT } from "../labels";
import { OPS_RISKS } from "../types";
import { CHAIN, opsRow } from "./fixtures";

const ids = (p: Parameters<typeof buildOpsColumns>[0]) => buildOpsColumns(p).map((c) => c.id);

describe("anahtar varlığı → sütun", () => {
  it("⭐ anahtar yoksa sütun yok; null değer anahtar VAR sayılır", () => {
    expect(opsKeyPresence([opsRow()])).toEqual({ devere: false, dokuma: false, terbiye: false });
    expect(opsKeyPresence([opsRow({ dokuma: null })])).toEqual({ devere: false, dokuma: true, terbiye: false });
    expect(opsKeyPresence([opsRow({ ...CHAIN })])).toEqual({ devere: true, dokuma: true, terbiye: true });
    expect(opsKeyPresence([])).toEqual({ devere: false, dokuma: false, terbiye: false });
  });

  it("⭐ sütunlar zincir sırasıyla (risk Sipariş'in hemen sağında); kapalı alanın sütunu düşer", () => {
    expect(ids({ devere: true, dokuma: true, terbiye: true })).toEqual(["order", "risk", "item", "quantity", "deadline", "devere", "dokuma", "terbiye", "hazir", "sevk", "kalan"]);
    expect(ids({ devere: false, dokuma: false, terbiye: false })).toEqual(["order", "risk", "item", "quantity", "deadline", "hazir", "sevk", "kalan"]);
    expect(ids({ devere: false, dokuma: true, terbiye: false })).not.toContain("devere");
  });
});

describe("hücre metinleri", () => {
  it("devere / dokuma / terbiye özetleri", () => {
    const r = opsRow({ ...CHAIN });
    expect(devereText(r)).toBe("3/4 levent");
    expect(dokumaText(r)).toBe("350 / 1000 m");
    expect(terbiyeText(r)).toBe("Ram · %60");
    expect(devereText(opsRow({ devere: null }))).toBe("—");
  });

  it("dokunan yoksa 0; hazır/sevk/kalan metre kaleminde değer yoksa 0, ölçü dışı kalemde tire", () => {
    const r = opsRow({ ...CHAIN });
    expect(dokumaText({ ...r, dokuma: { ...r.dokuma!, producedM: null, plannedM: 510.204 } })).toBe("0 / 510,2 m");
    expect(meterText(opsRow({ sevkM: 0, hazirM: null }), null)).toBe("0");
    expect(meterText(opsRow({ sevkM: null, hazirM: null }), null)).toBe("—");
    expect(isMeasuredRow(opsRow({ sevkM: 12 }))).toBe(true);
  });
});

describe("risk çipi", () => {
  it("⭐ her risk Türkçe adla ve kendi rengiyle", () => {
    expect(RISK_VARIANT).toEqual({ ZAMANINDA: "success", RISKLI: "warning", GECIKTI: "danger", BEKLIYOR: "muted" });
    for (const r of OPS_RISKS) {
      const { unmount } = render(<RiskChip risk={r} />);
      const chip = screen.getByText(RISK_LABEL[r]);
      expect(chip.getAttribute("data-risk")).toBe(r);
      unmount();
    }
    expect(Object.values(RISK_LABEL)).toEqual(["Zamanında", "Riskli", "Gecikti", "Bekliyor"]);
  });
});

import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { OrderedCell, orderedExportText, woOrderedParts } from "./OrderedCell";

// İE listesi "Sipariş" hücresi (2026-12-07): ana sayı AÇIK metre, sönük istenen; kg/adet ayrı işaret.
describe("OrderedCell — açık sipariş metresi", () => {
  it("açık / istenen; dışa aktarım aynı sayılar", () => {
    const wo = { orderedMeters: 1050, orderedOpenMeters: 650, orderedMeasuredMeters: 1000, orderedUnmeasuredLines: 0 };
    render(<OrderedCell wo={wo} />);
    expect(screen.getByText("650")).toBeInTheDocument();
    expect(screen.getByText("/ 1000")).toBeInTheDocument();
    expect(orderedExportText(wo)).toBe("650 / 1000 m");
  });

  it("metre dışı kalem işaretlenir, metreye katılmaz", () => {
    const wo = { orderedMeters: 1050, orderedOpenMeters: 650, orderedMeasuredMeters: 1000, orderedUnmeasuredLines: 2 };
    render(<OrderedCell wo={wo} />);
    expect(screen.getByText("+2 kalem")).toHaveAttribute("title", expect.stringContaining("metre dışı"));
    expect(orderedExportText(wo)).toBe("650 / 1000 m (+2 metre dışı kalem)");
  });

  it("tamamı sevk edilmiş sipariş: açık 0", () => {
    expect(woOrderedParts({ orderedMeters: 500, orderedOpenMeters: 0, orderedMeasuredMeters: 500, orderedUnmeasuredLines: 0 }))
      .toEqual({ open: 0, requested: 500, unmeasured: 0 });
  });

  it("eski sunucu (açık alanı yok) → bugünkü tek sayı", () => {
    expect(woOrderedParts({ orderedMeters: 800 })).toEqual({ open: 800, requested: null, unmeasured: 0 });
    expect(orderedExportText({ orderedMeters: 800 })).toBe("800 m");
  });

  it("bağsız (stok) iş emri → —", () => {
    render(<OrderedCell wo={{ orderedMeters: 0, orderedOpenMeters: 0, orderedMeasuredMeters: 0, orderedUnmeasuredLines: 0 }} />);
    expect(screen.getByText("—")).toBeInTheDocument();
  });
});

// Bitirme sihirbazı — adım akışı ve gövde.
// Negatif sonda: ModeStep'te canClose koşulu kaldırılınca, fasoncu/fabrika seçimi silinince, boyalı süzgeç kalkınca,
// onError'daki SCOPE_CHANGED dalı silinince ve İleri kapısından metre denetimi kaldırılınca ilgili vaka kırmızı.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "@/test/render";
import type { FinishGroup, FinishPreview } from "./finish-wizard";

const svc = vi.hoisted(() => ({ getFinishPreview: vi.fn(), finish: vi.fn() }));
const toastMock = vi.hoisted(() => ({ success: vi.fn(), info: vi.fn(), error: vi.fn() }));
vi.mock("./service", () => ({ workOrderService: svc }));
vi.mock("sonner", () => ({ toast: toastMock }));
vi.mock("@/pages/ReasonPresets/service", () => ({
  reasonPresetService: {
    list: vi.fn(async () => [
      { id: "1", kind: "ROLL_SCRAP", code: "TOP_BASI", label: "Top başı", fullText: null, requiresText: false, sortOrder: 1 },
      { id: "2", kind: "ROLL_CANCEL", code: "MUKERRER", label: "Mükerrer", fullText: null, requiresText: false, sortOrder: 1 },
    ]),
  },
}));
vi.mock("@/lib/picker-loader", () => ({
  loadAllForPicker: vi.fn(async () => ({ data: [{ id: "q1", name: "A kalite" }] })),
}));

import { WorkOrderFinishWizard } from "./WorkOrderFinishWizard";

const fasonGroup: FinishGroup = {
  key: "FASON:f1",
  place: "FASON",
  stepId: "f1",
  stationName: "Boyahane",
  rollIds: ["a", "b"],
  rollCount: 2,
  meters: 236,
  hasDyed: false,
  dyedCount: 0,
  rolls: [
    { id: "a", barcode: "T1", qty: 110, dyed: false },
    { id: "b", barcode: "T2", qty: 126, dyed: false },
  ],
};
const dyedStation: FinishGroup = {
  ...fasonGroup,
  key: "STATION:s1",
  place: "STATION",
  stepId: "s1",
  stationName: "Tambur",
  rollIds: ["c"],
  rollCount: 1,
  hasDyed: true,
  dyedCount: 1,
  rolls: [{ id: "c", barcode: "T3", qty: 90, dyed: true }],
};

const preview = (over: Partial<FinishPreview> = {}): { data: FinishPreview } => ({
  data: {
    workOrderId: "w1",
    workOrderNumber: "IE0212260013",
    status: "IN_PROGRESS",
    canCancel: true,
    cancelBlockReason: null,
    canClose: true,
    closeBlockReason: null,
    noProduction: false,
    orderLinked: true,
    remainingStepCount: 2,
    travelerCardCount: 1,
    groups: [fasonGroup],
    untouched: { count: 0, meters: 0 },
    ...over,
  },
});

const render = () =>
  renderWithProviders(<WorkOrderFinishWizard open onOpenChange={() => {}} workOrderId="w1" workOrderNumber="IE0212260013" />);

const typeReasonAndConfirm = async (confirm: "İptal et" | "Onayla ve kapat" = "İptal et") => {
  await userEvent.type(await screen.findByRole("textbox", { name: "Sebep" }), "Yanlış{Enter}");
  await userEvent.click(await screen.findByRole("button", { name: confirm }));
};

beforeEach(() => {
  vi.clearAllMocks();
  svc.finish.mockResolvedValue({ success: true, message: "ok" });
});

describe("WorkOrderFinishWizard — adım akışı", () => {
  it("Vazgeçildi → iptal yolu: fason grubunda Fire → Fabrika; gövde rollIds aynen", async () => {
    svc.getFinishPreview.mockResolvedValue(preview());
    render();
    await userEvent.click(await screen.findByRole("button", { name: "Vazgeçildi" }));
    expect(await screen.findByText("Toplar ne olacak?")).toBeInTheDocument();
    const row = screen.getByTestId("finish-group-FASON:f1");
    expect(within(row).getByRole("radio", { name: "Ham stok" })).toHaveAttribute("aria-checked", "true");
    expect(within(row).queryByRole("radio", { name: "Bitmiş depo" })).toBeNull();
    expect(within(row).queryByRole("radiogroup", { name: "Fireyi kim yazar" })).toBeNull();
    await userEvent.click(within(row).getByRole("radio", { name: "Fire" }));
    const party = within(row).getByRole("radiogroup", { name: "Fireyi kim yazar" });
    expect(within(party).getByRole("radio", { name: "Fasoncu" })).toHaveAttribute("aria-checked", "true");
    await userEvent.click(within(party).getByRole("radio", { name: "Fabrika" }));
    await userEvent.click(screen.getByRole("button", { name: "İleri" }));
    expect(await screen.findByText("Fire neden?")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Top başı" }));
    expect(await screen.findByText("Neden iptal ediliyor?")).toBeInTheDocument();
    // Genel sebep katalogsuz: ROLL_CANCEL seçenekleri burada YOK; öneri yalnız metni doldurur.
    expect(screen.queryByRole("button", { name: "Mükerrer" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Müşteri vazgeçti" }));
    expect(screen.getByRole("textbox", { name: "Sebep" })).toHaveValue("Müşteri vazgeçti");
    expect(screen.queryByTestId("finish-summary")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "İleri" }));
    expect(await screen.findByText("2 top fire (fabrika)")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "İptal et" }));
    await waitFor(() => expect(svc.finish).toHaveBeenCalledTimes(1));
    const [id, body] = svc.finish.mock.calls[0]!;
    expect(id).toBe("w1");
    expect(body).toMatchObject({
      mode: "CANCEL",
      reason: "Müşteri vazgeçti",
      reasonCode: null,
      scrapReasonCode: "TOP_BASI",
      groups: [{ key: "FASON:f1", rollIds: ["a", "b"], action: "SCRAP", scrapParty: "FACTORY" }],
    });
  });

});

describe("WorkOrderFinishWizard — yollar ve hatalar", () => {
  it("Hatalı kayıt kararı → ROLL_CANCEL sebebi ayrı adım; kodu gövdede", async () => {
    svc.getFinishPreview.mockResolvedValue(preview());
    render();
    await userEvent.click(await screen.findByRole("button", { name: "Vazgeçildi" }));
    const row = await screen.findByTestId("finish-group-FASON:f1");
    await userEvent.click(within(row).getByRole("radio", { name: "Hatalı kayıt" }));
    await userEvent.click(screen.getByRole("button", { name: "İleri" }));
    expect(await screen.findByText("Hatalı kayıt neden?")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Mükerrer" }));
    await typeReasonAndConfirm();
    await waitFor(() => expect(svc.finish).toHaveBeenCalledTimes(1));
    expect(svc.finish.mock.calls[0]![1]).toMatchObject({ reason: "Yanlış", reasonCode: "MUKERRER" });
  });

  it("Bitti → kapatma yolu; boyalı grupta 'Stoğa geri' yok, seçim yapılmadan İleri kapalı; kalite bölmeli seçim", async () => {
    svc.getFinishPreview.mockResolvedValue(preview({ groups: [dyedStation] }));
    render();
    await userEvent.click(await screen.findByRole("button", { name: "Bitti" }));
    const row = await screen.findByTestId("finish-group-STATION:s1");
    expect(within(row).queryByRole("radio", { name: /Stoğa geri|Ham stok/ })).toBeNull();
    expect(screen.getByRole("button", { name: "İleri" })).toBeDisabled();
    await userEvent.click(within(row).getByRole("radio", { name: "Bitmiş depo" }));
    expect(screen.getByRole("button", { name: "İleri" })).toBeEnabled();
    const quality = await within(row).findByRole("radiogroup", { name: "Kalite" });
    await userEvent.click(within(quality).getByRole("radio", { name: "A kalite" }));
    await userEvent.click(screen.getByRole("button", { name: "İleri" }));
    expect(await screen.findByText("Neden kapatılıyor?")).toBeInTheDocument();
    await typeReasonAndConfirm("Onayla ve kapat");
    await waitFor(() => expect(svc.finish).toHaveBeenCalledTimes(1));
    expect(svc.finish.mock.calls[0]![1]).toMatchObject({
      mode: "CLOSE",
      groups: [{ key: "STATION:s1", action: "WAREHOUSE", qualityGradeId: "q1" }],
    });
  });

  it("kapatılamıyorsa yalnız Vazgeçildi; nedeni ⓘ içinde", async () => {
    svc.getFinishPreview.mockResolvedValue(
      preview({ status: "PLANNED", canClose: false, closeBlockReason: "Üretim başlamadı — yalnız iptal edilebilir." }),
    );
    render();
    expect(await screen.findByRole("button", { name: "Vazgeçildi" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Bitti" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Neden seçilemiyor" }));
    expect(await screen.findByText(/Üretim başlamadı/)).toBeInTheDocument();
  });

  it("üretim yoksa ilk soru atlanır: doğrudan sebep (iptal)", async () => {
    svc.getFinishPreview.mockResolvedValue(preview({ status: "PLANNED", canClose: false, noProduction: true, groups: [] }));
    render();
    expect(await screen.findByText("Neden iptal ediliyor?")).toBeInTheDocument();
    expect(screen.queryByText("Üretim bitti mi?")).toBeNull();
  });

  it("409 FINISH_SCOPE_CHANGED → önizleme yeniden yüklenir, kısa bilgi, toplar adımına dönülür", async () => {
    svc.getFinishPreview.mockResolvedValue(preview());
    svc.finish.mockRejectedValue({ response: { status: 409, data: { message: "x", details: { code: "FINISH_SCOPE_CHANGED" } } } });
    render();
    await userEvent.click(await screen.findByRole("button", { name: "Vazgeçildi" }));
    await userEvent.click(await screen.findByRole("button", { name: "İleri" }));
    await typeReasonAndConfirm();
    await waitFor(() => expect(svc.getFinishPreview).toHaveBeenCalledTimes(2));
    expect(toastMock.info).toHaveBeenCalledTimes(1);
    expect(toastMock.error).not.toHaveBeenCalled();
    expect(await screen.findByText("Toplar ne olacak?")).toBeInTheDocument();
  });

  it("başka hata: önizleme yenilenmez, sunucu cümlesi tostlanır", async () => {
    svc.getFinishPreview.mockResolvedValue(preview());
    svc.finish.mockRejectedValue({ response: { status: 400, data: { message: "Fire sebebi seçilmeli", details: { code: "REASON_REQUIRED" } } } });
    render();
    await userEvent.click(await screen.findByRole("button", { name: "Vazgeçildi" }));
    await userEvent.click(await screen.findByRole("button", { name: "İleri" }));
    await typeReasonAndConfirm();
    await waitFor(() => expect(toastMock.error).toHaveBeenCalledWith("Fire sebebi seçilmeli"));
    expect(svc.getFinishPreview).toHaveBeenCalledTimes(1);
  });
});

describe("WorkOrderFinishWizard — ölçülmemiş top", () => {
  const tambur: FinishGroup = {
    ...dyedStation,
    rollIds: ["u", "m"],
    rollCount: 2,
    meters: 80,
    dyedCount: 2,
    rolls: [
      { id: "u", barcode: null, qty: 0, dyed: true, unmeasured: true, rawQty: 120 },
      { id: "m", barcode: null, qty: 80, dyed: true, unmeasured: false, rawQty: null },
    ],
  };

  it("ham stokta metre kutusu (boş) + ham ipucu; boşken İleri kapalı, dolunca açık; metre gövdede gider", async () => {
    svc.getFinishPreview.mockResolvedValue(preview({ groups: [tambur] }));
    render();
    await userEvent.click(await screen.findByRole("button", { name: "Vazgeçildi" }));
    const row = await screen.findByTestId("finish-group-STATION:s1");
    const box = within(row).getByRole("textbox", { name: "Açık kumaş metre" });
    expect(box).toHaveValue("");
    expect(within(row).getAllByRole("textbox")).toHaveLength(1);
    expect(within(row).getByText("Ham hâli: 120 m")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "İleri" })).toBeDisabled();
    await userEvent.type(box, "0");
    expect(screen.getByRole("button", { name: "İleri" })).toBeDisabled();
    await userEvent.clear(box);
    await userEvent.type(box, "95,5");
    expect(screen.getByRole("button", { name: "İleri" })).toBeEnabled();
    await userEvent.click(screen.getByRole("button", { name: "İleri" }));
    await typeReasonAndConfirm();
    await waitFor(() => expect(svc.finish).toHaveBeenCalledTimes(1));
    expect(svc.finish.mock.calls[0]![1]).toMatchObject({
      mode: "CANCEL",
      groups: [{ key: "STATION:s1", rollIds: ["u", "m"], action: "STOCK" }],
      meters: [{ rollId: "u", qty: 95.5 }],
    });
  });

  it("Fire seçilince metre sorulmaz, gövdede metre yok", async () => {
    svc.getFinishPreview.mockResolvedValue(preview({ groups: [tambur] }));
    render();
    await userEvent.click(await screen.findByRole("button", { name: "Vazgeçildi" }));
    const row = await screen.findByTestId("finish-group-STATION:s1");
    await userEvent.click(within(row).getByRole("radio", { name: "Fire" }));
    expect(within(row).queryByRole("textbox")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "İleri" }));
    await userEvent.click(await screen.findByRole("button", { name: "Top başı" }));
    await typeReasonAndConfirm();
    await waitFor(() => expect(svc.finish).toHaveBeenCalledTimes(1));
    expect(svc.finish.mock.calls[0]![1].meters).toBeUndefined();
  });
});

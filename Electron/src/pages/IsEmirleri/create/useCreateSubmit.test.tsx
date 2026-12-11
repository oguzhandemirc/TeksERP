// Ağ sözleşmesi: tek aşama dokuma bugünkü uca bugünkü gövdeyle; zincir önce preview, sonra AYNI gövdeyle create.
// Negatif sonda: `submitWeaving` içinde gövdeye alan eklenince / preview atlanınca bu testler kırmızı.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { useForm } from "react-hook-form";
import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { buildPayload } from "@/pages/Operations/WeavingOrders/useWeavingOrderMutations";
import { weavingOrderFormDefaults, type WeavingOrderFormValues } from "@/pages/Operations/WeavingOrders/schema";
import type { PlanStage } from "../types";
import { FINISHING_DEFAULTS, WARPING_DEFAULTS } from "./stages";
import { useCreateSubmit } from "./useCreateSubmit";

const post = vi.fn();
vi.mock("@/services/apiClient", () => ({ default: { post: (...a: unknown[]) => post(...a), get: vi.fn(), patch: vi.fn() } }));
const navigateActive = vi.fn();
vi.mock("@/store/tabs", () => ({ useTabsStore: (sel: (s: unknown) => unknown) => sel({ navigateActive }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), warning: vi.fn(), error: vi.fn() } }));

const values: WeavingOrderFormValues = { ...weavingOrderFormDefaults, itemId: "11111111-1111-4111-8111-111111111111", plannedM: "800", orderLines: [{ orderLineId: "22222222-2222-4222-8222-222222222222", allocatedM: "" }] };

function setup(stages: PlanStage[]) {
  const qc = new QueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
  return renderHook(() => {
    const weavingForm = useForm<WeavingOrderFormValues>({ defaultValues: values });
    return useCreateSubmit({
      stages, weavingForm, notes: "",
      warping: { ...WARPING_DEFAULTS, warpSpecId: "ws-1", plannedLengthM: "3000" },
      finishing: { ...FINISHING_DEFAULTS, routeTemplateId: "r-1" },
      routeStepSequences: [],
    });
  }, { wrapper });
}

beforeEach(() => {
  post.mockReset();
  navigateActive.mockReset();
});

describe("useCreateSubmit — ağ sözleşmesi", () => {
  it("⭐ tek aşama dokuma: POST /api/weaving-orders, gövde bugünkü `buildPayload` + clientToken (bayt-eşit)", async () => {
    post.mockResolvedValue({ data: { success: true, data: { id: "wo1", weavingOrderNumber: "DK1" } } });
    const { result } = setup(["WEAVING"]);
    act(() => result.current.submit());
    await waitFor(() => expect(post).toHaveBeenCalledTimes(1));
    const [url, body] = post.mock.calls[0]! as [string, Record<string, unknown>];
    expect(url).toBe("/api/weaving-orders");
    const { clientToken, ...rest } = body;
    expect(typeof clientToken).toBe("string");
    expect(JSON.stringify(rest)).toBe(JSON.stringify(buildPayload(values)));
    await waitFor(() => expect(navigateActive).toHaveBeenCalledWith("/operations/weaving-orders?search=DK1"));
  });

  it("⭐ tek aşama terbiye: bugünkü tam form sayfasına gider, istek atmaz", () => {
    const { result } = setup(["FINISHING"]);
    act(() => result.current.submit());
    expect(navigateActive).toHaveBeenCalledWith("/operations/work-orders/new");
    expect(post).not.toHaveBeenCalled();
  });

  it("⭐ zincir: önce preview (yazmaz), onayla AYNI gövde + AYNI token create'e; Ana iş emri detayına gider", async () => {
    post.mockImplementation((url: string) =>
      Promise.resolve(url.endsWith("/preview")
        ? { data: { success: true, data: { stages: [{ stage: "WEAVING", summary: "800 m" }, { stage: "FINISHING", summary: "rota r-1" }], warnings: [] } } }
        : { data: { success: true, data: { plan: { id: "p1", planNumber: "AE1" }, warpBeams: [], weavingOrder: null, workOrder: null, warnings: [] } } }));
    const { result } = setup(["WEAVING", "FINISHING"]);
    act(() => result.current.submit());
    await waitFor(() => expect(result.current.pending).not.toBeNull());
    expect(post).toHaveBeenCalledTimes(1);
    expect(post.mock.calls[0]![0]).toBe("/api/production-plans/preview");
    await act(async () => { await result.current.confirmPlan(); });
    expect(post.mock.calls[1]![0]).toBe("/api/production-plans");
    expect(post.mock.calls[1]![1]).toEqual(post.mock.calls[0]![1]);
    const body = post.mock.calls[1]![1] as { orderLines: unknown[]; weaving: object; finishing: object };
    expect(body.orderLines).toHaveLength(1);
    expect("orderLines" in body.weaving).toBe(false);
    expect(navigateActive).toHaveBeenCalledWith("/is-emirleri/p1");
  });

  it("zincirde eksik alan varsa preview gitmez, ileti listelenir", async () => {
    const qc = new QueryClient();
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
    const { result } = renderHook(() => {
      const weavingForm = useForm<WeavingOrderFormValues>({ defaultValues: values });
      return useCreateSubmit({ stages: ["WARPING"], weavingForm, notes: "", warping: WARPING_DEFAULTS, finishing: FINISHING_DEFAULTS, routeStepSequences: [] });
    }, { wrapper });
    act(() => result.current.submit());
    await waitFor(() => expect(result.current.problems.length).toBeGreaterThan(0));
    expect(post).not.toHaveBeenCalled();
  });
});

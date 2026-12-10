// Geniş "Cari özeti" penceresi (Adnan F3): künye + sunucu toplamları (sevk BRÜT) + izinli sekmeler;
// izni olmayan sekmenin isteği atılmaz; satır tıkı pencereyi kapatıp kaydı açar.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "@/test/render";
import { matchesPermission } from "@/types/auth";
import type { Customer } from "@/pages/Customers/types";
import type { CariRowItem } from "./cari-row";
import { CariOverviewDialog } from "./CariOverviewDialog";

const get = vi.fn();
const navigate = vi.fn();
let perms: string[] = [];

vi.mock("@/services/apiClient", () => ({ default: { get: (...a: unknown[]) => get(...a) } }));
vi.mock("@/store/tabs", () => ({ useTabsStore: (sel: (s: unknown) => unknown) => sel({ openTab: vi.fn() }) }));
vi.mock("react-router-dom", async (orig) => ({ ...(await orig<typeof import("react-router-dom")>()), useNavigate: () => navigate }));
vi.mock("@/hooks/useRoleAccess", () => ({
  useRoleAccess: () => ({
    hasPermission: (p: string) => matchesPermission(perms, p),
    hasAnyPermission: (ps: string[]) => ps.some((p) => matchesPermission(perms, p)),
  }),
}));
vi.mock("@/pages/Customers/CustomerFinanceSection", () => ({
  useCustomerFinanceAccess: () => ({ enabled: false, canRead: false, canWrite: false, canSeeHold: false }),
}));

const CID = "11111111-2222-3333-4444-555555555555";
const ROW: CariRowItem = {
  kind: "CUSTOMER", id: CID, code: "C001", name: "ÖRNEK PERDE", taxNumber: null, phone: null, city: null,
  isActive: true, roles: { isCustomerRole: true, isSupplierRole: false, isSubcontractorRole: false }, record: {} as Customer,
};
const pg = { nextCursor: null, hasMore: false, limit: 10 };
const order = {
  id: "o1", orderNumber: "SIP-001", customerId: CID, branchId: null, currency: "TRY", totalAmount: "0", status: "APPROVED",
  shippedQty: 0, orderDate: "2026-11-01T09:00:00Z", deadline: null, manualClosedById: null, branch: null, createdAt: "", updatedAt: "",
  lines: [{ id: "l1", quantity: 100, unit: "MT", shippedQty: 0, cancelledAt: null, item: { id: "i1", code: "K1", name: "Penye" } }],
};
const R: Record<string, unknown> = {
  stats: { success: true, data: { totalCount: 7, byStatus: {}, totalOrderedQty: 500, totalShippedQty: 200, totalOpenQty: 300, noWorkOrderCount: 0, amountByCurrency: {} } },
  orders: { success: true, data: [order], pagination: pg },
  open: { success: true, data: [{ order: { id: "o9", orderNumber: "SIP-009", status: "APPROVED", deadline: null, customer: { id: CID, name: "X" }, branch: null }, lines: [{ lineId: "l9", item: { id: "i1", code: "K1", name: "Penye" }, color: null, width: 180, customerItemName: null, customerColorName: null, requested: 100, shipped: 40, openQty: 60, warehouseAvailable: 0, covered: false }] }] },
  ship: { success: true, data: [{ id: "s1", kind: "SHIPMENT", shipmentNo: "SVK-9", status: "DISPATCHED", dispatchedAt: "2026-11-02T10:00:00Z", createdAt: "", customer: { id: CID, code: "C", name: "X" }, branch: null, _count: { sacks: 1, rolls: 3, orders: 1, returns: 0 }, totalMeters: 412.5, totalKg: 80 }], summary: { shipmentCount: 4, totalMeters: 1234.5, totalKg: 210 }, pagination: pg },
  ret: { success: true, data: [], summary: { count: 2, totalQty: 25 }, pagination: pg },
};

beforeEach(() => {
  get.mockReset();
  navigate.mockReset();
  perms = ["order:read", "shipping:read", "return:read"];
  get.mockImplementation((url: string) => {
    const k = url.startsWith("/api/orders/stats") ? "stats"
      : url.startsWith("/api/orders") ? "orders"
      : url.startsWith("/api/shipping/open-orders") ? "open"
      : url.startsWith("/api/shipping/shipments") ? "ship"
      : url.startsWith("/api/returns") ? "ret" : "?";
    return R[k] ? Promise.resolve({ data: R[k] }) : Promise.reject(new Error(`beklenmeyen uç ${url}`));
  });
});

describe("CariOverviewDialog", () => {
  it("kapalıyken hiçbir şey çizmez ve istek atmaz", () => {
    renderWithProviders(<CariOverviewDialog row={null} onOpenChange={vi.fn()} />);
    expect(screen.queryByTestId("cari-overview")).toBeNull();
    expect(get).not.toHaveBeenCalled();
  });

  it("künye + sunucu toplamları (sevk brüt) + sekme sayıları", async () => {
    renderWithProviders(<CariOverviewDialog row={ROW} onOpenChange={vi.fn()} />);
    const dlg = await screen.findByTestId("cari-overview");
    expect(within(dlg).getByText("ÖRNEK PERDE")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId("summary-tile-shipped")).toHaveTextContent("1234,5 m"));
    expect(screen.getByRole("tab", { name: /Siparişler\s*7/ })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Sevkler\s*4/ })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /İadeler\s*2/ })).toBeInTheDocument();
    await waitFor(() => expect(within(screen.getByRole("region", { name: "Açık siparişler" })).getByText("SIP-009")).toBeInTheDocument());
  });

  it("açık sipariş satırı pencereyi kapatıp siparişi açar", async () => {
    const onOpenChange = vi.fn();
    renderWithProviders(<CariOverviewDialog row={ROW} onOpenChange={onOpenChange} />);
    const cell = await screen.findByText("SIP-009");
    await userEvent.click(cell);
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(navigate).toHaveBeenCalledWith("/operations/orders?focus=o9");
  });

  it("sevk sekmesinde satır sevkiyatı açar", async () => {
    renderWithProviders(<CariOverviewDialog row={ROW} onOpenChange={vi.fn()} />);
    await userEvent.click(await screen.findByRole("tab", { name: /Sevkler/ }));
    await userEvent.click(await screen.findByText("SVK-9"));
    expect(navigate).toHaveBeenCalledWith("/operations/shipments/s1");
  });

  it("izni olmayan sekme kurulmaz, isteği atılmaz", async () => {
    perms = ["order:read"];
    renderWithProviders(<CariOverviewDialog row={ROW} onOpenChange={vi.fn()} />);
    await waitFor(() => expect(within(screen.getByRole("region", { name: "Son siparişler" })).getByText("SIP-001")).toBeInTheDocument());
    expect(screen.queryByRole("tab", { name: /Sevkler/ })).toBeNull();
    expect(screen.queryByRole("tab", { name: /İadeler/ })).toBeNull();
    expect(get.mock.calls.some((c) => String(c[0]).startsWith("/api/shipping") || String(c[0]).startsWith("/api/returns"))).toBe(false);
  });
});

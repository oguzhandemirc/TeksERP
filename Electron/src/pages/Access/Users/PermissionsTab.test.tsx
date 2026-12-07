// Yetkiler sekmesi bekçisi (2026-12-02 canlı olayı: kayıttan sonra boş görünen ekranda
// tek kutu işaretlenip kaydedildi → kullanıcının 65 yetkisi silindi).
// Sorular: (1) mevcut yetkiler OKUNAMADIYSA ekran düzenlenebilir boş ızgara çizmemeli;
// (2) çok yetki kaldıran kayıt, kaldırılanları ADIYLA listeleyen onaydan geçmeli;
// (3) kayıt yanıtı anında yeni temel küme olur (yeniden çekim düşse de tikler kalır).
import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "@/test/render";
import { PermissionsTab } from "./PermissionsTab";

const get = vi.fn();
const put = vi.fn();

vi.mock("@/services/apiClient", () => ({
  default: {
    get: (...a: unknown[]) => get(...a),
    put: (...a: unknown[]) => put(...a),
  },
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const UID = "11111111-2222-3333-4444-555555555555";
const CODES = ["a:read", "a:write", "b:read", "b:write", "c:read", "c:write", "d:read"];
const catalog = CODES.map((code, i) => ({
  id: `p${i}`,
  code,
  module: "SALES",
  category: "web",
  description: `Yetki ${code}`,
  createdAt: "",
  updatedAt: "",
}));
const screens = {
  screens: [
    {
      key: "ekran",
      app: "desktop",
      title: "Deneme Ekranı",
      requires: ["a:read"],
      capabilities: CODES.slice(1).map((code) => ({ code, label: `Yetenek ${code}` })),
    },
  ],
  withoutScreen: [],
};
const grant = (permissionId: string) => ({
  id: `g-${permissionId}`,
  userId: UID,
  permissionId,
  validFrom: null,
  validUntil: null,
  grantedById: null,
  permission: catalog.find((p) => p.id === permissionId),
  createdAt: "",
  updatedAt: "",
});

let userGrants: unknown[] | Error;

function route(url: string) {
  if (url === "/api/admin/permissions") return Promise.resolve({ data: { success: true, data: catalog } });
  if (url === "/api/admin/screens") return Promise.resolve({ data: { success: true, data: screens } });
  if (url === "/api/admin/permission-templates") return Promise.resolve({ data: { success: true, data: [] } });
  if (url === `/api/admin/users/${UID}/permissions`) {
    return userGrants instanceof Error
      ? Promise.reject(userGrants)
      : Promise.resolve({ data: { success: true, data: userGrants } });
  }
  return Promise.reject(new Error(`beklenmeyen GET ${url}`));
}

beforeEach(() => {
  userGrants = catalog.slice(0, 6).map((p) => grant(p.id));
  get.mockReset().mockImplementation((url: string) => route(url));
  put.mockReset().mockImplementation((_url: string, body: { permissions: { permissionId: string }[] }) =>
    Promise.resolve({ data: { success: true, data: body.permissions.map((p) => grant(p.permissionId)) } }),
  );
});

const checkedBoxes = () =>
  screen.queryAllByRole("checkbox").filter((c) => c.getAttribute("data-state") === "checked");

describe("PermissionsTab", () => {
  it("mevcut yetkiler okunamazsa boş ızgara ve kaydet düğmesi ÇİZİLMEZ; tekrar dene sunulur", async () => {
    userGrants = new Error("ağ hatası");
    renderWithProviders(<PermissionsTab userId={UID} />);
    expect(await screen.findByText(/mevcut yetkileri okunamadı/i)).toBeInTheDocument();
    expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
    expect(screen.queryByRole("button", { name: /Yetkileri Kaydet/ })).toBeNull();
    expect(screen.getByRole("button", { name: /Tekrar dene/ })).toBeInTheDocument();
  });

  it("okuma düzelince 'Tekrar dene' gerçek tikleri getirir", async () => {
    userGrants = new Error("ağ hatası");
    renderWithProviders(<PermissionsTab userId={UID} />);
    await screen.findByText(/mevcut yetkileri okunamadı/i);
    userGrants = catalog.slice(0, 6).map((p) => grant(p.id));
    await userEvent.click(screen.getByRole("button", { name: /Tekrar dene/ }));
    await waitFor(() => expect(checkedBoxes()).toHaveLength(6));
  });

  it("çok yetki kaldıran kayıt onay ister ve kaldırılanları adıyla listeler; vazgeçilirse istek gitmez", async () => {
    renderWithProviders(<PermissionsTab userId={UID} />);
    await waitFor(() => expect(checkedBoxes()).toHaveLength(6));
    // Canlıdaki olayın şekli: küme boşaldı, tek kutu işaretlendi, kaydet.
    await userEvent.click(screen.getByRole("button", { name: /Sıfırla/ }));
    await userEvent.click(screen.getByRole("checkbox", { name: /Yetenek d:read/ }));
    await userEvent.click(screen.getByRole("button", { name: /Yetkileri Kaydet/ }));

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(/6 yetki kaldırılacak/)).toBeInTheDocument();
    for (const code of CODES.slice(0, 6)) expect(within(dialog).getByText(code)).toBeInTheDocument();
    expect(put).not.toHaveBeenCalled();

    await userEvent.click(within(dialog).getByRole("button", { name: /Vazgeç/ }));
    expect(put).not.toHaveBeenCalled();
  });

  it("onaylanınca kayıt gider", async () => {
    renderWithProviders(<PermissionsTab userId={UID} />);
    await waitFor(() => expect(checkedBoxes()).toHaveLength(6));
    await userEvent.click(screen.getByRole("button", { name: /Sıfırla/ }));
    await userEvent.click(screen.getByRole("button", { name: /Yetkileri Kaydet/ }));
    const dialog = await screen.findByRole("dialog");
    await userEvent.click(within(dialog).getByRole("button", { name: /6 yetkiyi kaldır/ }));
    await waitFor(() => expect(put).toHaveBeenCalledTimes(1));
    expect(put.mock.calls[0]?.[1]).toMatchObject({ permissions: [] });
  });

  it("az yetki kaldıran kayıt onaysız gider", async () => {
    renderWithProviders(<PermissionsTab userId={UID} />);
    await waitFor(() => expect(checkedBoxes()).toHaveLength(6));
    await userEvent.click(screen.getByRole("checkbox", { name: /Yetenek a:write/ }));
    await userEvent.click(screen.getByRole("button", { name: /Yetkileri Kaydet/ }));
    await waitFor(() => expect(put).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("kayıttan sonra yeniden çekim düşse de tikler kayıt yanıtından kalır", async () => {
    renderWithProviders(<PermissionsTab userId={UID} />);
    await waitFor(() => expect(checkedBoxes()).toHaveLength(6));
    await userEvent.click(screen.getByRole("checkbox", { name: /Yetenek d:read/ }));
    userGrants = new Error("ağ hatası");
    await userEvent.click(screen.getByRole("button", { name: /Yetkileri Kaydet/ }));
    await waitFor(() => expect(put).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(checkedBoxes()).toHaveLength(7));
    expect(screen.queryByText(/kaldırılacak|eklenecek/)).toBeNull();
  });
});

// 60 sn tazeleme: görünür sekmede her aralıkta; gizli sekmede durur — monitör modunda gizliyken de sürer.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderHook } from "@testing-library/react";
import { OPS_REFRESH_MS, useOpsRefresh } from "../useOpsRefresh";

let visibility: DocumentVisibilityState = "visible";

describe("useOpsRefresh", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    visibility = "visible";
    vi.spyOn(document, "visibilityState", "get").mockImplementation(() => visibility);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("⭐ aralık 60 sn; her aralıkta bir tazeleme", () => {
    expect(OPS_REFRESH_MS).toBe(60_000);
    const refetch = vi.fn();
    renderHook(() => useOpsRefresh(refetch, { monitor: false }));
    vi.advanceTimersByTime(OPS_REFRESH_MS - 1);
    expect(refetch).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(refetch).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(OPS_REFRESH_MS);
    expect(refetch).toHaveBeenCalledTimes(2);
  });

  it("⭐ gizli sekmede durur; monitör modunda arka planda da sürer", () => {
    visibility = "hidden";
    const refetch = vi.fn();
    const { rerender } = renderHook(({ monitor }) => useOpsRefresh(refetch, { monitor }), { initialProps: { monitor: false } });
    vi.advanceTimersByTime(OPS_REFRESH_MS * 2);
    expect(refetch).not.toHaveBeenCalled();
    rerender({ monitor: true });
    vi.advanceTimersByTime(OPS_REFRESH_MS);
    expect(refetch).toHaveBeenCalledTimes(1);
  });
});

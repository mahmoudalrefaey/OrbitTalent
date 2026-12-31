import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { setFolded, setLayout, useArrangement, useFolded, useLayout } from "./prefs";

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe("the layout", () => {
  it("starts as Top bar and keeps the choice", () => {
    const { result } = renderHook(useLayout);
    expect(result.current).toBe("top");
    act(() => setLayout("floating"));
    expect(result.current).toBe("floating");
    expect(renderHook(useLayout).result.current).toBe("floating");
  });

  it("ignores a saved layout it doesn't know", () => {
    localStorage.setItem("orbittalent-layout", "upside-down");
    expect(renderHook(useLayout).result.current).toBe("top");
  });

  it("still changes when the browser doesn't allow saving", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new Error("blocked"); });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("blocked"); });
    const { result } = renderHook(useLayout);
    act(() => setLayout("side"));
    expect(result.current).toBe("side");
  });
});

describe("how Settings is arranged", () => {
  it("goes with the layout on a computer and is always rows on a phone", () => {
    let wide = true;
    let turned = () => {};
    vi.spyOn(window, "matchMedia").mockImplementation(
      () => ({ get matches() { return wide; }, addEventListener: (_: string, l: () => void) => { turned = l; }, removeEventListener: () => {} }) as unknown as MediaQueryList
    );
    setLayout("slim");
    const { result } = renderHook(useArrangement);
    expect(result.current).toBe("slim");
    act(() => { wide = false; turned(); });
    expect(result.current).toBe("floating");
    expect(renderHook(useLayout).result.current).toBe("slim");
  });
});

it("remembers which Settings categories are folded away", () => {
  const { result } = renderHook(useFolded);
  expect(result.current).toEqual([]);
  act(() => setFolded("you", true));
  act(() => setFolded("data", true));
  act(() => setFolded("you", false));
  expect(result.current).toEqual(["data"]);
});

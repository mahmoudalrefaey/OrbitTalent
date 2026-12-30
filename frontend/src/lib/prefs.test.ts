import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { setFolded, setLayout, useFolded, useLayout } from "./prefs";

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe("the layout", () => {
  it("starts as Slim side and keeps the choice", () => {
    const { result } = renderHook(useLayout);
    expect(result.current).toBe("slim");
    act(() => setLayout("floating"));
    expect(result.current).toBe("floating");
    expect(renderHook(useLayout).result.current).toBe("floating");
  });

  it("ignores a saved layout it doesn't know", () => {
    localStorage.setItem("orbittalent-layout", "upside-down");
    expect(renderHook(useLayout).result.current).toBe("slim");
  });

  it("still changes when the browser doesn't allow saving", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new Error("blocked"); });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("blocked"); });
    const { result } = renderHook(useLayout);
    act(() => setLayout("top"));
    expect(result.current).toBe("top");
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

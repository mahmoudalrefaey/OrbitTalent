import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, renderHook, screen } from "@testing-library/react";
import { ToastProvider, useToast } from "./toast";

let push: ReturnType<typeof useToast>;
function setup() {
  // The provider renders the toast region, so its output lands in the document.
  push = renderHook(() => useToast(), { wrapper: ToastProvider }).result.current;
}

describe("toasts", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("announces a success and dismisses it after 6 seconds", () => {
    setup();
    act(() => push({ tone: "success", message: "Saved." }));
    expect(screen.getByRole("status")).toHaveTextContent("Saved.");
    act(() => vi.advanceTimersByTime(5900));
    expect(screen.queryByText("Saved.")).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(200));
    expect(screen.queryByText("Saved.")).not.toBeInTheDocument();
  });

  it("gives toasts with an action (Undo) 10 seconds", () => {
    setup();
    act(() => push({ tone: "success", message: "Moved Jonas.", action: { label: "Undo", onClick: () => {} } }));
    act(() => vi.advanceTimersByTime(9000));
    expect(screen.getByRole("button", { name: "Undo" })).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(1100));
    expect(screen.queryByRole("button", { name: "Undo" })).not.toBeInTheDocument();
  });

  it("runs the action once and closes", () => {
    setup();
    const undo = vi.fn();
    act(() => push({ tone: "success", message: "Moved Jonas.", action: { label: "Undo", onClick: undo } }));
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(undo).toHaveBeenCalledOnce();
    expect(screen.queryByText("Moved Jonas.")).not.toBeInTheDocument();
  });

  it("keeps errors until they're dismissed, as an alert", () => {
    setup();
    act(() => push({ tone: "error", message: "That didn't save." }));
    act(() => vi.advanceTimersByTime(60_000));
    expect(screen.getByRole("alert")).toHaveTextContent("That didn't save.");
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("pauses while hovered", () => {
    setup();
    act(() => push({ tone: "info", message: "Heads up." }));
    fireEvent.mouseEnter(screen.getByText("Heads up.").parentElement!);
    act(() => vi.advanceTimersByTime(20_000));
    expect(screen.getByText("Heads up.")).toBeInTheDocument();
    fireEvent.mouseLeave(screen.getByText("Heads up.").parentElement!);
    act(() => vi.advanceTimersByTime(6100));
    expect(screen.queryByText("Heads up.")).not.toBeInTheDocument();
  });

  it("doesn't restart an older toast's timer when a new one arrives", () => {
    setup();
    act(() => push({ tone: "success", message: "First." }));
    act(() => vi.advanceTimersByTime(4000));
    act(() => push({ tone: "success", message: "Second." }));
    act(() => vi.advanceTimersByTime(2100));
    expect(screen.queryByText("First.")).not.toBeInTheDocument();
    expect(screen.getByText("Second.")).toBeInTheDocument();
  });

  it("stacks at most three", () => {
    setup();
    act(() => {
      for (const m of ["one", "two", "three", "four"]) push({ tone: "error", message: m });
    });
    expect(screen.getAllByRole("alert")).toHaveLength(3);
    expect(screen.queryByText("one")).not.toBeInTheDocument();
  });
});

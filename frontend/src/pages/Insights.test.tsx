import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { api } from "@/api/client";
import { PEOPLE, makeAnalytics } from "@/test/fixtures";
import { renderWithProviders } from "@/test/render";
import Insights from "./Insights";

function renderInsights() {
  return renderWithProviders(<Insights />, { url: "/app/jobs/6/insights", path: "/app/jobs/:jobId/insights" });
}

async function panel(title: string): Promise<HTMLElement> {
  const heading = await screen.findByRole("heading", { name: title });
  return heading.closest("section")!;
}

describe("Insights", () => {
  beforeEach(() => {
    vi.spyOn(api, "analytics").mockResolvedValue(makeAnalytics());
    vi.spyOn(api, "listCandidates").mockResolvedValue(PEOPLE);
  });

  it("hides stages nobody reached and compares the stages people did reach", async () => {
    renderInsights();
    const funnel = await panel("How people move through the process");
    // New 4 → Interview scheduled 1, skipping three empty stages.
    expect(within(funnel).getByText("The biggest drop is from New to Interview scheduled: 25% move on.")).toBeInTheDocument();
    expect(within(funnel).getByText("3 stages nobody has reached yet are hidden.")).toBeInTheDocument();
    expect(within(funnel).queryByText("Qualified")).not.toBeInTheDocument();
  });

  it("counts fit bands from the people themselves, matching their cards", async () => {
    renderInsights();
    const fit = await panel("How well people fit");
    // Scores 86, 74, 52, 21 → one in each band (the API's integer buckets used to drop 8.6-style scores).
    expect(await within(fit).findByText("2 of 4 assessed people are a strong or good fit.")).toBeInTheDocument();
  });

  it("offers every chart as a table", async () => {
    renderInsights();
    const fit = await panel("How well people fit");
    await userEvent.click(within(fit).getByRole("button", { name: "View as table" }));
    const table = within(fit).getByRole("table");
    for (const band of ["Strong fit", "Good fit", "Partial fit", "Early fit"]) {
      const row = within(table).getByRole("row", { name: new RegExp(band) });
      expect(row).toHaveTextContent("1");
    }
    expect(within(fit).getByRole("button", { name: "View as chart" })).toHaveAttribute("aria-pressed", "true");
  });

  it("leads with the hardest skill to find", async () => {
    renderInsights();
    expect(
      await screen.findByText(/75% of people don't list Kubernetes/)
    ).toBeInTheDocument();
  });

  it("keeps scoring internals out of sight unless the viewer opts in", async () => {
    renderInsights();
    await panel("How well people fit");
    expect(screen.queryByText("Scoring and usage")).not.toBeInTheDocument();
  });

  it("explains a failed load and offers a retry", async () => {
    vi.mocked(api.analytics).mockRejectedValueOnce(new Error("boom"));
    renderInsights();
    expect(await screen.findByText("Insights didn't load")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });
});

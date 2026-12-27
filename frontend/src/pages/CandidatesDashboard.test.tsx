import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { api } from "@/api/client";
import { PEOPLE, makeCandidate } from "@/test/fixtures";
import { renderWithProviders } from "@/test/render";
import CandidatesDashboard from "./CandidatesDashboard";

function renderPeople(url = "/app/jobs/6/candidates") {
  return renderWithProviders(<CandidatesDashboard />, { url, path: "/app/jobs/:jobId/candidates" });
}

const card = (name: string) => screen.getByRole("link", { name }).closest("li")!;

describe("People tab", () => {
  beforeEach(() => {
    vi.spyOn(api, "listCandidates").mockResolvedValue(PEOPLE);
    vi.spyOn(api, "updateStage").mockImplementation(async (id, stage) => ({
      ...PEOPLE.find((c) => c.id === id)!,
      stage,
    }));
  });

  it("lists people by best fit, each with a name, fit label and stage", async () => {
    renderPeople();
    const links = await screen.findAllByRole("link", { name: /Haddad|Nair|Berg|Moreau/ });
    expect(links.map((l) => l.textContent)).toEqual(["Amira Haddad", "Priya Nair", "Jonas Berg", "Lucas Moreau"]);
    expect(within(card("Amira Haddad")).getByRole("img", { name: "Strong fit, 86 out of 100" })).toBeInTheDocument();
    expect(within(card("Lucas Moreau")).getByRole("combobox", { name: "Stage for Lucas Moreau" })).toHaveValue("rejected");
  });

  it("moves someone to a new stage and can undo it", async () => {
    const user = userEvent.setup();
    renderPeople();
    await screen.findByRole("link", { name: "Jonas Berg" });

    await user.selectOptions(screen.getByRole("combobox", { name: "Stage for Jonas Berg" }), "shortlisted");
    expect(api.updateStage).toHaveBeenLastCalledWith(3, "shortlisted");
    expect(await screen.findByText("Moved Jonas to Shortlisted.")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Undo" }));
    await waitFor(() => expect(api.updateStage).toHaveBeenLastCalledWith(3, "new"));
    expect(api.updateStage).toHaveBeenCalledTimes(2);
    // Undoing doesn't announce itself with another Undo.
    expect(screen.queryByRole("button", { name: "Undo" })).not.toBeInTheDocument();
  });

  it("explains a failed save without losing the list", async () => {
    vi.mocked(api.updateStage).mockRejectedValueOnce(new Error("Stage change not allowed"));
    const user = userEvent.setup();
    renderPeople();
    await screen.findByRole("link", { name: "Jonas Berg" });
    await user.selectOptions(screen.getByRole("combobox", { name: "Stage for Jonas Berg" }), "hired");
    expect(await screen.findByRole("alert")).toHaveTextContent(/That didn't save/);
    expect(screen.getByRole("link", { name: "Jonas Berg" })).toBeInTheDocument();
  });

  it("filters by stage view from the URL", async () => {
    renderPeople("/app/jobs/6/candidates?view=closed");
    expect(await screen.findByRole("link", { name: "Lucas Moreau" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Amira Haddad" })).not.toBeInTheDocument();
  });

  it("finds people by skill", async () => {
    const user = userEvent.setup();
    renderPeople();
    await screen.findByRole("link", { name: "Amira Haddad" });
    await user.type(screen.getByRole("searchbox", { name: "Search people in this role" }), "design systems");
    await waitFor(() => expect(screen.queryByRole("link", { name: "Amira Haddad" })).not.toBeInTheDocument());
    expect(screen.getByRole("link", { name: "Priya Nair" })).toBeInTheDocument();
  });

  it("says plainly when someone stopped at the basics check", async () => {
    vi.mocked(api.listCandidates).mockResolvedValue([
      makeCandidate({ id: 9, filename: "mei_chen_cv.pdf", score_status: "filtered_out", overall_score: null, job_match_pct: null }),
    ]);
    renderPeople();
    const mei = await screen.findByRole("link", { name: "Mei Chen" });
    const row = within(mei.closest("li")!);
    expect(row.getByText("Outside the basics")).toBeInTheDocument();
    expect(row.getByText("Not fully assessed")).toBeInTheDocument();
    expect(row.queryByText("Not assessed yet")).not.toBeInTheDocument();
  });
});

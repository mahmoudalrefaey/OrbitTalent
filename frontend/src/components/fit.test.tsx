import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { FitBadge, FitRingLarge, candidateFit, fitBand, notAssessedText } from "./fit";

describe("fitBand", () => {
  it.each([
    [100, "strong"],
    [80, "strong"],
    [79, "good"],
    [65, "good"],
    [64, "partial"],
    [45, "partial"],
    [44, "early"],
    [0, "early"],
  ])("%d is %s", (score, band) => {
    expect(fitBand(score)).toBe(band);
  });
});

describe("candidateFit", () => {
  it("prefers the overall score and rounds it", () => {
    expect(candidateFit({ overall_score: 85.6, job_match_pct: 40 })).toBe(86);
  });
  it("falls back to the job-match percentage, then to nothing", () => {
    expect(candidateFit({ overall_score: null, job_match_pct: 51.2 })).toBe(51);
    expect(candidateFit({ overall_score: null, job_match_pct: null })).toBeNull();
  });
});

describe("FitBadge", () => {
  it("always pairs the number with a plain-language label", () => {
    render(<FitBadge value={86} />);
    expect(screen.getByRole("img", { name: "Strong fit, 86 out of 100" })).toBeInTheDocument();
  });

  it("says when someone hasn't been assessed instead of showing a zero", () => {
    render(<FitBadge value={null} />);
    expect(screen.getByText("Not assessed yet")).toBeInTheDocument();
    expect(screen.queryByText(/out of 100/)).not.toBeInTheDocument();
  });
});

describe("FitRingLarge", () => {
  it("exposes the band and score to screen readers", () => {
    render(<FitRingLarge value={52} />);
    expect(screen.getByRole("img", { name: "Partial fit, 52 out of 100" })).toBeInTheDocument();
  });
});

describe("notAssessedText", () => {
  it.each([
    ["pending", "Not assessed yet"],
    ["processing", "Not assessed yet"],
    ["filtered_out", "Not fully assessed"],
    ["failed", "Couldn't assess"],
  ] as const)("%s reads %s", (status, text) => {
    expect(notAssessedText(status)).toBe(text);
  });

  it("is what an unscored badge and ring say", () => {
    render(
      <>
        <FitBadge value={null} emptyText={notAssessedText("filtered_out")} />
        <FitRingLarge value={null} emptyText={notAssessedText("filtered_out")} />
      </>
    );
    expect(screen.getByText("Not fully assessed")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Not fully assessed" })).toHaveTextContent("not fully assessed");
  });
});

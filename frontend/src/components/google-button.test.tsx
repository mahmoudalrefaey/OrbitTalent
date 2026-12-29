import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

const renderButton = async () => {
  vi.resetModules();
  const [{ GoogleButton }, { ThemeProvider }] = await Promise.all([import("./google-button"), import("./theme-provider")]);
  render(<ThemeProvider><GoogleButton text="signin_with" onToken={() => {}} /></ThemeProvider>);
};

describe("GoogleButton without a client ID", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("shows nothing and never loads Google's script", async () => {
    vi.stubEnv("VITE_GOOGLE_CLIENT_ID", "");
    await renderButton();
    expect(screen.queryByText(/use your email/)).toBeNull();
    expect(document.querySelector('script[src*="accounts.google.com"]')).toBeNull();
  });

  it("loads the script once there is one", async () => {
    vi.stubEnv("VITE_GOOGLE_CLIENT_ID", "test.apps.googleusercontent.com");
    await renderButton();
    expect(document.querySelector('script[src="https://accounts.google.com/gsi/client?hl=en"]')).not.toBeNull();
  });
});

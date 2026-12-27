import type { ReactElement, ReactNode } from "react";
import { render } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router";
import { ToastProvider } from "@/components/toast";

/**
 * Renders `ui` inside the providers the app uses (react-query, router, toasts).
 * `path` is the route pattern (e.g. "/app/jobs/:jobId/insights") and `url` the
 * address to start at, so pages can read their params.
 */
export function renderWithProviders(
  ui: ReactElement,
  { url = "/", path = "*", extraRoutes }: { url?: string; path?: string; extraRoutes?: ReactNode } = {}
) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } },
  });
  return {
    client,
    ...render(
      <QueryClientProvider client={client}>
        <ToastProvider>
          <MemoryRouter initialEntries={[url]}>
            <Routes>
              <Route path={path} element={ui} />
              {extraRoutes}
            </Routes>
          </MemoryRouter>
        </ToastProvider>
      </QueryClientProvider>
    ),
  };
}

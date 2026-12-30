import React from "react";
import ReactDOM from "react-dom/client";
import { createBrowserRouter, RouterProvider } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import App from "./App";
import { ThemeProvider } from "./components/theme-provider";
import { AuthProvider } from "./context/auth";
import { PageErrorBoundary } from "./components/page-error";
import { ToastProvider } from "./components/toast";
import "./styles.css";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 10_000, retry: 1, refetchOnWindowFocus: false },
  },
});

// One route for everything: App keeps the real ones. This kind of router lets a page ask before
// someone leaves with unsaved changes (useBlocker).
const router = createBrowserRouter([
  {
    path: "*",
    element: (
      <AuthProvider>
        <ToastProvider>
          <PageErrorBoundary>
            <App />
          </PageErrorBoundary>
        </ToastProvider>
      </AuthProvider>
    ),
  },
]);

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <RouterProvider router={router} />
      </ThemeProvider>
    </QueryClientProvider>
  </React.StrictMode>
);

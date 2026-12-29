import { Component, type ErrorInfo, type ReactNode } from "react";
import { AuthShell } from "@/components/auth-shell";
import { Button } from "@/components/ui/button";

/** Shows a way out instead of a blank page when a page can't be loaded or drawn. */
export class PageErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("a page could not be shown", error, info.componentStack);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <AuthShell
        title="This page didn't load"
        description="Your connection may have dropped, or we may have just updated Orbit Talent. Reloading usually fixes it."
      >
        <Button size="lg" className="w-full" onClick={() => window.location.reload()}>
          Reload the page
        </Button>
      </AuthShell>
    );
  }
}

import { Suspense } from "react";
import { Outlet } from "react-router-dom";
import { Skeleton } from "@/components/ui/misc";

/** An Outlet for lazily loaded pages: the surrounding layout stays put while a page's code loads. */
export function PageOutlet() {
  return (
    <Suspense
      fallback={
        <div role="status" aria-label="Loading" className="space-y-4">
          <Skeleton className="h-8 w-64" />
          <Skeleton className="h-40 w-full" />
        </div>
      }
    >
      <Outlet />
    </Suspense>
  );
}

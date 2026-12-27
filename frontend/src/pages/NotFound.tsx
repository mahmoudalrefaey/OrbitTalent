import { Link } from "react-router-dom";
import { buttonVariants } from "@/components/ui/button";
import { OrbitIllustration } from "@/components/feedback";
import { homeFor, useAuth } from "@/context/auth";

export default function NotFound() {
  const { user } = useAuth();
  return (
    <main id="main" className="flex min-h-screen flex-col items-center justify-center bg-background px-6 text-center">
      <OrbitIllustration className="h-28" />
      <p className="mt-6 text-caption text-muted-foreground">Page not found</p>
      <h1 className="mt-1 text-title-lg text-foreground">Lost in orbit</h1>
      <p className="mt-3 max-w-md text-body text-muted-foreground">
        This page drifted out of orbit. It may have moved, or the link might have a typo.
      </p>
      <Link to={user ? homeFor(user) : "/"} className={buttonVariants({ size: "lg", className: "mt-8" })}>
        {user ? (user.account_type === "candidate" ? "Go to My CVs" : "Go to Today") : "Go home"}
      </Link>
    </main>
  );
}

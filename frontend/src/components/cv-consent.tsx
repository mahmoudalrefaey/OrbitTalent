import { forwardRef, useId } from "react";
import { Link } from "react-router";

/** Quiet on purpose: grey and underlined, so it's there without competing with the page.
 *  Opens in a new tab, so a half-filled form isn't lost. */
export function PrivacyLink({ children }: { children: string }) {
  return (
    <Link to="/privacy" target="_blank" className="text-muted-foreground underline underline-offset-4 hover:text-foreground">
      {children}
      <span className="sr-only"> (opens in a new tab)</span>
    </Link>
  );
}

/** The one small link at the bottom of a page. */
export function PrivacyFooter() {
  return (
    <p className="mt-10 text-center text-caption">
      <PrivacyLink>Privacy</PrivacyLink>
    </p>
  );
}

interface Props {
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** The person tried to go on without ticking it: what to tell them. */
  problem?: string | null;
}

/** A job seeker's agreement to how their CV is used. What it says has to match /privacy. */
export const CvConsent = forwardRef<HTMLInputElement, Props>(function CvConsent({ checked, onChange, problem }, ref) {
  const id = useId();
  const error = !!problem && !checked;
  return (
    <div className="space-y-1 text-left">
      <label className="flex cursor-pointer items-start gap-2.5 text-caption text-muted-foreground">
        <input
          ref={ref}
          type="checkbox"
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
          aria-invalid={error}
          aria-describedby={error ? id : undefined}
          className="mt-px h-4 w-4 shrink-0 rounded-sm accent-[hsl(var(--primary-strong))] dark:[color-scheme:dark] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
        />
        <span>
          I&apos;m 18 or older and agree to the <PrivacyLink>privacy policy</PrivacyLink>.
        </span>
      </label>
      {error && (
        <p id={id} className="ps-6 text-caption text-danger">
          {problem}
        </p>
      )}
    </div>
  );
});

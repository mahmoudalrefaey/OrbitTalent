import { forwardRef, useId } from "react";
import { Link } from "react-router";

/** Opens in a new tab, so a half-filled form isn't lost. */
export function PrivacyLink({ children }: { children: string }) {
  return (
    <Link to="/privacy" target="_blank" className="font-medium text-link underline-offset-4 hover:underline">
      {children}
      <span className="sr-only"> (opens in a new tab)</span>
    </Link>
  );
}

interface Props {
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** The person tried to go on without ticking it. */
  missing: boolean;
}

/** A job seeker's agreement to how their CV is used. What it says has to match /privacy. */
export const CvConsent = forwardRef<HTMLInputElement, Props>(function CvConsent({ checked, onChange, missing }, ref) {
  const id = useId();
  const error = missing && !checked;
  return (
    <div className="space-y-2 text-left">
      <label className="flex cursor-pointer items-start gap-3 text-body text-foreground">
        <input
          ref={ref}
          type="checkbox"
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
          aria-invalid={error}
          aria-describedby={error ? id : undefined}
          className="mt-0.5 h-5 w-5 shrink-0 rounded-sm accent-[hsl(var(--primary-strong))] dark:[color-scheme:dark] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
        />
        <span>
          I&apos;m 18 or older, and I agree that Orbit Talent stores my CV in Ireland and checks its
          content with Google&apos;s AI, without my name or contact details.
        </span>
      </label>
      <div className="ps-8 text-caption">
        {error && <p id={id} className="mb-1 text-danger">Tick this box to continue.</p>}
        <PrivacyLink>How we use your data</PrivacyLink>
      </div>
    </div>
  );
});

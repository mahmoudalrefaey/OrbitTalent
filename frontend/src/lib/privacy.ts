import type { AccountType } from "@/api/client";

/**
 * The date of the privacy notice at /privacy. A job seeker's agreement is saved with this date,
 * so change it whenever the notice changes what people agree to.
 */
export const PRIVACY_VERSION = "2027-01-02";

/** The side a new person chose. A job seeker's choice always carries the notice they agreed to. */
export type AccountChoice =
  | { account_type: "hr" }
  | { account_type: "candidate"; cv_consent: string };

/** Only for a hiring team, or for a job seeker who ticked the box. */
export const choiceOf = (type: AccountType): AccountChoice =>
  type === "candidate" ? { account_type: type, cv_consent: PRIVACY_VERSION } : { account_type: type };

import { ComingNext } from "@/components/marketing/coming-next";
import { NEXT_SEEKER } from "@/components/marketing/examples";
import { SideEnd, SideOpening } from "@/components/marketing/page-parts";
import { FitCheck, FreeAndPrivate, MakeCv, Tailor } from "@/components/marketing/seeker-sections";
import { usePageMeta } from "@/lib/page-meta";

/** The home page for people looking for a job. */
export default function JobSeekers() {
  usePageMeta(
    "For job seekers · Orbit Talent",
    "Make a professional CV or check the one you have against any job. See what lines up and what's missing, and get better wording without inventing anything. Free, and your CVs stay private."
  );
  return (
    <>
      <SideOpening
        side="seeker"
        title="Know where you stand before you apply"
        text="Paste any job. Orbit Talent checks it against your CV, shows the proof it found and what's missing, then helps you say it better."
        action="Check my CV free"
        swap="I'm hiring instead"
        demo={<FitCheck />}
      />
      <MakeCv />
      <Tailor />
      <FreeAndPrivate />
      <ComingNext side="seeker" items={NEXT_SEEKER} title="What we're building for you next">
        None of this is live yet. It's what comes after today's CV maker, fit check and tailoring.
      </ComingNext>
      <SideEnd
        side="seeker"
        title="Got a job in mind? Check it now."
        text="Bring your CV, or make one here. Checking and tailoring are free."
        action="Check my CV free"
      />
    </>
  );
}

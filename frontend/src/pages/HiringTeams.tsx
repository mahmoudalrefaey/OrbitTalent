import { ComingNext } from "@/components/marketing/coming-next";
import { NEXT_HIRING } from "@/components/marketing/examples";
import { Board, Criteria, PileDemo, Toolbox } from "@/components/marketing/hiring-sections";
import { SideEnd, SideOpening } from "@/components/marketing/page-parts";
import { usePageMeta } from "@/lib/page-meta";

/** The home page for hiring teams. */
export default function HiringTeams() {
  usePageMeta(
    "For hiring teams · Orbit Talent",
    "Orbit Talent reads every CV you receive, turns it into a clear profile and explains in plain words how each person lines up with your role."
  );
  return (
    <>
      <SideOpening
        side="hiring"
        title="Find the people who fit, and see why"
        text="Orbit Talent reads every CV you receive, turns it into a clear profile and explains in plain words how each person lines up with your role."
        action="Get started free"
        swap="I'm looking for a job instead"
        demo={<PileDemo />}
      />
      <Criteria />
      <Board />
      <Toolbox />
      <ComingNext side="hiring" items={NEXT_HIRING} title="What we're building for hiring teams next">
        None of this is live yet.
      </ComingNext>
      <SideEnd
        side="hiring"
        title="Bring one role and a few CVs."
        text="See who fits, with the reasons why. Orbit Talent suggests and your team decides."
        action="Get started free"
      />
    </>
  );
}

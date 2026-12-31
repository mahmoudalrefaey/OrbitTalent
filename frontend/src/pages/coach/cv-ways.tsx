import type { ReactNode } from "react";
import { Link } from "react-router";
import { FileUp, PenLine } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { picture } from "./cv-maker/model";
import type { useCvUpload } from "./cv-upload";

/** The two ways to a CV, side by side and equal: make a new one, or upload the one you have. */
export function CvWays({ upload, className }: { upload: ReturnType<typeof useCvUpload>; className?: string }) {
  return (
    <div className={cn("grid gap-4 md:grid-cols-2", className)}>
      <Way
        id="way-make"
        title="Make a new CV"
        art={
          <>
            <Sheet className="-rotate-6 translate-x-7" design="classic" />
            <Sheet className="z-10" design="modern" />
            <Sheet className="-translate-x-7 rotate-6" design="tech" />
          </>
        }
        action={
          <Link to="/me/cvs/new" className={cn(buttonVariants({ size: "lg" }), "w-full sm:w-auto")}>
            <PenLine aria-hidden /> Make my CV
          </Link>
        }
      >
        Write it your way. We improve the wording and give you a professional design that hiring software (ATS) can read. Free.
      </Way>
      <Way
        id="way-upload"
        title="Upload the CV you have"
        art={
          <span className="flex h-[136px] w-24 flex-col gap-2 rounded-t-sm bg-white p-3 shadow-raised">
            <span className="h-2 w-14 rounded-full bg-[#17153B]" />
            <span className="h-1.5 rounded-full bg-[#E7E0D6]" />
            <span className="h-1.5 w-4/5 rounded-full bg-[#E7E0D6]" />
            <FileUp className="mx-auto mt-3 h-9 w-9 text-[#17153B]" strokeWidth={1.5} />
          </span>
        }
        action={
          <>
            {upload.input}
            <Button size="lg" className="w-full sm:w-auto" loading={upload.busy} onClick={upload.pick}>
              <FileUp aria-hidden /> Upload my CV
            </Button>
          </>
        }
      >
        PDF or Word, up to 5 MB. Check it against any job and get better wording in your own layout. Only you can see it. Free.
      </Way>
    </div>
  );
}

function Way({ id, title, art, action, children }: { id: string; title: string; art: ReactNode; action: ReactNode; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="flex flex-col overflow-hidden rounded-xl border border-border bg-card">
      <div aria-hidden className="flex h-32 items-start justify-center overflow-hidden bg-accent pt-5 sm:h-36">
        {art}
      </div>
      <div className="flex flex-1 flex-col items-start p-5 sm:p-6">
        <h2 id={id} className="text-title-md text-foreground">
          {title}
        </h2>
        <p className="mb-5 mt-1.5 text-body text-copy">{children}</p>
        <div className="mt-auto w-full">{action}</div>
      </div>
    </section>
  );
}

const Sheet = ({ design, className }: { design: Parameters<typeof picture>[0]; className: string }) => (
  <img src={picture(design, "en")} alt="" width={360} height={509} className={cn("relative h-auto w-[104px] rounded-sm bg-white shadow-raised", className)} />
);

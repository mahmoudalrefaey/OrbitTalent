import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { api, type CvChoices } from "@/api/client";
import { InlineAlert } from "@/components/feedback";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/misc";
import { cn, errorText } from "@/lib/utils";

/** The real CV, as it downloads. While a change is on its way, the last one stays. */
export function CvPages({ choices, waiting }: { choices: CvChoices; waiting: boolean }) {
  const { data, isFetching, isError, error, refetch } = useQuery({
    queryKey: ["cv-maker", "preview", choices],
    queryFn: ({ signal }) => api.previewMadeCV(choices, signal),
    placeholderData: keepPreviousData,
    refetchOnWindowFocus: false,
    // The words may have changed since, on another step or in the profile.
    refetchOnMount: "always",
    retry: false,
  });
  const busy = waiting || isFetching;
  if (isError)
    return (
      <InlineAlert
        tone="error"
        title="Your CV can't be shown"
        action={
          <Button size="sm" variant="secondary" loading={isFetching} onClick={() => void refetch()}>
            Try again
          </Button>
        }
      >
        {errorText(error)}
      </InlineAlert>
    );
  return (
    <div className="space-y-3">
      <p role="status" className="flex min-h-6 items-center gap-2 text-caption text-muted-foreground">
        {busy ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> {data ? "Updating your CV…" : "Making your CV…"}
          </>
        ) : (
          data && lengthOf(data.page_count)
        )}
      </p>
      {data && data.left_out.length > 0 && (
        <InlineAlert tone="warning" title="Some characters can't be printed">
          Left out: <span className="font-semibold">{data.left_out.join(" ")}</span>. Everything around them is there.
        </InlineAlert>
      )}
      {!data ? (
        <Skeleton className="aspect-[210/297] w-full rounded-sm" />
      ) : (
        <div aria-busy={busy} className={cn("space-y-4 transition-opacity duration-base", busy && "opacity-60")}>
          {data.pages.map((page, i) => (
            <img
              key={i}
              src={`data:image/png;base64,${page}`}
              alt={`Your CV, page ${i + 1} of ${data.page_count}`}
              width={910}
              height={1287}
              className="block h-auto w-full rounded-sm border border-border bg-white shadow-raised"
            />
          ))}
          {data.page_count > data.pages.length && (
            <p className="text-caption text-muted-foreground">The first {data.pages.length} pages are shown. The PDF has all {data.page_count}.</p>
          )}
        </div>
      )}
    </div>
  );
}

const lengthOf = (pages: number) =>
  pages === 1 ? "1 page" : pages === 2 ? "2 pages" : `${pages} pages. Most employers read one or two, so think about what you can leave out.`;

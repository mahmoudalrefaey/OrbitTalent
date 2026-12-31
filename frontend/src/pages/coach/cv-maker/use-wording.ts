import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, type Wording } from "@/api/client";
import { pollEvery } from "@/lib/poll";

const KEY = ["cv-maker", "wording"];
export const POLL = "cv-wording";
export const improving = (w?: Wording) => w?.status === "pending" || w?.status === "processing";

/** The words of the profile as AI improved them, and what the person chose. */
export function useWording() {
  const qc = useQueryClient();
  const { data, isError, refetch } = useQuery({
    queryKey: KEY,
    queryFn: api.wording,
    staleTime: 0,
    refetchInterval: (q) => pollEvery(POLL, improving(q.state.data)),
  });
  /** An answer to an older request must not overwrite this one. */
  async function show(now: Wording) {
    await qc.cancelQueries({ queryKey: KEY });
    qc.setQueryData(KEY, now);
  }
  return { wording: data, isError, refetch, show };
}

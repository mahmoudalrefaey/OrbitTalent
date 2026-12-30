import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, type CandidateProfile } from "@/api/client";
import { pollEvery } from "@/lib/poll";
import type { Sections } from "./model";

const KEY = ["my-profile"];
export const POLL = "profile-fill";
const reading = (p?: CandidateProfile) => p?.fill?.status === "pending" || p?.fill?.status === "processing";

/** The signed-in person's profile, and saving parts of it. */
export function useProfile() {
  const qc = useQueryClient();
  const { data: profile, isError, refetch } = useQuery({
    queryKey: KEY,
    queryFn: api.myProfile,
    refetchInterval: (q) => pollEvery(POLL, reading(q.state.data)),
  });

  /** An answer to an older request must not overwrite what was just saved. */
  async function show(now: CandidateProfile) {
    await qc.cancelQueries({ queryKey: KEY });
    qc.setQueryData(KEY, now);
    return now;
  }

  /** `change` gets the newest profile, so saving one part never brings back an old copy of another. */
  async function save(change: (now: CandidateProfile) => Partial<Sections>) {
    const now = qc.getQueryData<CandidateProfile>(KEY);
    if (!now) throw new Error("Your profile hasn't loaded yet. Try again in a moment.");
    return show(await api.saveProfile(change(now)));
  }

  const latest = () => qc.getQueryData<CandidateProfile>(KEY);

  return { profile, isError, refetch, show, save, latest };
}
export type ProfileStore = ReturnType<typeof useProfile>;

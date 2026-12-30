import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, type CandidateProfile } from "@/api/client";
import { Field } from "@/components/field";
import { InlineAlert, PageHeader } from "@/components/feedback";
import { useToast } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { Label, Skeleton } from "@/components/ui/misc";
import { Select } from "@/components/ui/select";
import { pollEvery, resetPolling } from "@/lib/poll";
import { errorText } from "@/lib/utils";
import { FillSection, type Chosen } from "./profile/fill";
import { ItemsSection } from "./profile/items";
import { FormSection, type SaveSection } from "./profile/section";
import { TagField } from "./profile/tag-field";

const KEY = ["my-profile"];
const POLL = "profile-fill";
const reading = (p?: CandidateProfile) => p?.fill?.status === "pending" || p?.fill?.status === "processing";

const WAYS = [
  ["remote", "Remote"],
  ["hybrid", "Hybrid"],
  ["onsite", "On-site"],
] as const;

export default function Profile() {
  const qc = useQueryClient();
  const toast = useToast();
  const [fillError, setFillError] = useState<string | null>(null);
  const { data: profile, isError, refetch } = useQuery({
    queryKey: KEY,
    queryFn: api.myProfile,
    refetchInterval: (q) => pollEvery(POLL, reading(q.state.data)),
  });
  const { data: cvs = [] } = useQuery({ queryKey: ["cvs"], queryFn: api.listCVs });

  /** An answer to an older request must not overwrite what was just saved. */
  async function show(now: CandidateProfile) {
    await qc.cancelQueries({ queryKey: KEY });
    qc.setQueryData(KEY, now);
  }

  const save: SaveSection = async (section, message) => {
    const now = await api.saveProfile(section);
    await show(now);
    toast({ tone: "success", message });
    return now;
  };

  const fill = useMutation({
    mutationFn: async (action: { cv: number } | { chosen: Chosen } | "discard") => {
      setFillError(null);
      if (action === "discard") {
        await api.discardProfileFill();
        return api.myProfile();
      }
      if ("cv" in action) {
        resetPolling(POLL);
        return api.fillProfile(action.cv);
      }
      return api.acceptProfileFill(action.chosen);
    },
    onSuccess: async (now, action) => {
      await show(now);
      if (action !== "discard" && "chosen" in action) toast({ tone: "success", message: "Added to your profile." });
    },
    onError: (e) => {
      setFillError(errorText(e));
      void refetch();
    },
  });

  const clear = useMutation({
    mutationFn: async () => {
      await api.clearProfile();
      return api.myProfile();
    },
    onSuccess: async (now) => {
      await show(now);
      toast({ tone: "success", message: "Your profile is empty." });
    },
    onError: (e) => toast({ tone: "error", message: errorText(e) }),
  });

  return (
    <div className="max-w-[720px] space-y-6">
      <PageHeader
        title="Profile"
        description="What's true about you, including what your CV leaves out. Everything is optional, and only you can see it."
      />

      {!profile ? (
        isError ? (
          <InlineAlert
            tone="error"
            title="Your profile didn't load"
            action={
              <Button size="sm" variant="secondary" onClick={() => refetch()}>
                Try again
              </Button>
            }
          >
            Check your connection and try again.
          </InlineAlert>
        ) : (
          <div className="space-y-6">
            <Skeleton className="h-40" />
            <Skeleton className="h-96" />
          </div>
        )
      ) : (
        <>
          <FillSection
            profile={profile}
            cvs={cvs}
            busy={fill.isPending}
            error={fillError}
            onFill={(cv) => fill.mutate({ cv })}
            onAccept={(chosen) => fill.mutate({ chosen })}
            onDiscard={() => fill.mutate("discard")}
          />

          <FormSection
            name="about"
            title="About you"
            message="About you is saved."
            saved={profile.about}
            save={save}
          >
            {(d, set, version) => (
              <>
                <Field
                  id="p-headline"
                  label="Headline"
                  placeholder="Backend engineer"
                  maxLength={200}
                  value={d.headline}
                  onChange={(headline) => set({ headline })}
                />
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field id="p-city" label="City" maxLength={200} value={d.city} onChange={(city) => set({ city })} />
                  <Field id="p-country" label="Country" autoComplete="country-name" maxLength={200} value={d.country} onChange={(country) => set({ country })} />
                  <Field id="p-phone" label="Phone" type="tel" autoComplete="tel" maxLength={40} value={d.phone} onChange={(phone) => set({ phone })} />
                </div>
                <TagField
                  key={`Links-${version}`}
                  label="Links"
                  placeholder="github.com/you"
                  maxLength={300}
                  hint="Up to 8. Press Enter to add each one."
                  value={d.links}
                  onChange={(links) => set({ links })}
                />
                <div className="space-y-1.5">
                  <Label htmlFor="p-summary">Short summary</Label>
                  <Textarea id="p-summary" rows={4} maxLength={2000} value={d.summary} onChange={(e) => set({ summary: e.target.value })} />
                </div>
              </>
            )}
          </FormSection>

          <ItemsSection list="work" items={profile.work} save={save} />
          <ItemsSection list="education" items={profile.education} save={save} />

          <FormSection name="skills" title="Skills" message="Skills are saved." saved={profile.skills} save={save}>
            {(d, set, version) => (
              <>
                <TagField key={`Skills-${version}`} label="Skills" commas hint="Put a comma between them, or press Enter." value={d.skills} onChange={(skills) => set({ skills })} />
                <TagField key={`Languages-${version}`} label="Languages" placeholder="Arabic (native)" value={d.languages} onChange={(languages) => set({ languages })} />
                <TagField key={`Certificates-${version}`} label="Certificates" value={d.certificates} onChange={(certificates) => set({ certificates })} />
              </>
            )}
          </FormSection>

          <ItemsSection list="projects" items={profile.projects} save={save} />

          <p className="text-caption text-muted-foreground">
            When you tailor a CV, Google&apos;s AI can use your work, education, skills and projects, without your name or
            contact details. It never sees the rest of your profile.
          </p>

          <FormSection
            name="wishes"
            title="What I'm looking for"
            description="Only for you. It isn't used for checks or tailoring."
            message="What I'm looking for is saved."
            saved={profile.wishes}
            save={save}
          >
            {(d, set, version) => (
              <>
                <TagField key={`Roles-${version}`} label="Roles" placeholder="Data engineer" value={d.roles} onChange={(roles) => set({ roles })} />
                <TagField key={`Places-${version}`} label="Places" placeholder="Cairo, Egypt" value={d.places} onChange={(places) => set({ places })} />
                <fieldset className="space-y-1.5">
                  <legend className="text-label text-foreground">Ways of working</legend>
                  <div className="flex flex-wrap gap-x-5 gap-y-2">
                    {WAYS.map(([value, label]) => (
                      <label key={value} className="flex min-h-9 cursor-pointer items-center gap-2 text-body text-foreground">
                        <input
                          type="checkbox"
                          checked={d.ways.includes(value)}
                          onChange={(e) =>
                            set({ ways: WAYS.map(([w]) => w).filter((w) => (w === value ? e.target.checked : d.ways.includes(w))) })
                          }
                          className="h-4 w-4 accent-[hsl(var(--primary-strong))] dark:[color-scheme:dark]"
                        />
                        {label}
                      </label>
                    ))}
                  </div>
                </fieldset>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="p-relocate">Open to moving</Label>
                    <Select
                      id="p-relocate"
                      className="w-full"
                      value={d.relocate}
                      onChange={(e) => set({ relocate: e.target.value as typeof d.relocate })}
                    >
                      <option value="">Not set</option>
                      <option value="yes">Yes</option>
                      <option value="no">No</option>
                    </Select>
                  </div>
                  <Field id="p-start" label="Can start" placeholder="In one month" maxLength={200} value={d.start} onChange={(start) => set({ start })} />
                </div>
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
                  <div className="col-span-2 sm:col-span-1">
                    <Field
                      id="p-salary"
                      label="Expected salary"
                      inputMode="numeric"
                      maxLength={9}
                      value={d.salary === null ? "" : String(d.salary)}
                      onChange={(v) => {
                        const digits = v.replace(/\D/g, "");
                        set({ salary: digits ? Number(digits) : null });
                      }}
                    />
                  </div>
                  <Field
                    id="p-currency"
                    label="Currency"
                    placeholder="EGP"
                    maxLength={3}
                    value={d.currency}
                    onChange={(v) => set({ currency: v.toUpperCase().replace(/[^A-Z]/g, "") })}
                  />
                  <div className="space-y-1.5">
                    <Label htmlFor="p-per">Per</Label>
                    <Select id="p-per" className="w-full" value={d.per} onChange={(e) => set({ per: e.target.value as typeof d.per })}>
                      <option value="month">Month</option>
                      <option value="year">Year</option>
                    </Select>
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="p-visa">Visa or work permit</Label>
                  <Textarea
                    id="p-visa"
                    rows={2}
                    maxLength={500}
                    className="min-h-[72px]"
                    value={d.visa}
                    onChange={(e) => set({ visa: e.target.value })}
                  />
                </div>
              </>
            )}
          </FormSection>

          <Button
            variant="quiet-danger"
            loading={clear.isPending}
            onClick={() => {
              if (window.confirm("Clear your whole profile? This can't be undone. Your CVs stay.")) clear.mutate();
            }}
          >
            Clear my profile
          </Button>
        </>
      )}
    </div>
  );
}

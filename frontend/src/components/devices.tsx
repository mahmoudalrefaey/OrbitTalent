import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Laptop, Smartphone } from "lucide-react";
import { ApiError, api, type Device } from "@/api/client";
import { useAuth } from "@/context/auth";
import { InlineAlert } from "@/components/feedback";
import { useToast } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/misc";
import { errorText } from "@/lib/utils";
import { daysAgo } from "@/lib/when";

const KEY = ["devices"];
const useDevices = () => useQuery({ queryKey: KEY, queryFn: api.devices });

const countries = new Intl.DisplayNames("en", { type: "region" });
const placeOf = (d: Device) => (d.country && countries.of(d.country)) || "Unknown location";
export const deviceName = (d: Pick<Device, "browser" | "system">) =>
  d.browser && d.system ? `${d.browser} on ${d.system}` : (d.browser ?? d.system ?? "Unknown device");

function DeviceIcon({ system, className }: { system: string | null; className: string }) {
  const Icon = system && ["iPhone", "iPad", "Android"].includes(system) ? Smartphone : Laptop;
  return <Icon className={className} strokeWidth={1.6} aria-hidden />;
}

export function useDevicesGist(): string {
  const { data } = useDevices();
  if (!data) return "Where you're signed in";
  return data.length === 1 ? "Only this device" : `${data.length} devices signed in`;
}

/** The first few devices, for the Settings tile. */
export function DevicesGlance() {
  const { data } = useDevices();
  const shown = data?.slice(0, 3) ?? [];
  const more = (data?.length ?? 0) - shown.length;
  return (
    <span className="block space-y-2">
      {shown.map((d) => (
        <span key={d.id} className="flex flex-wrap items-center gap-x-2.5 text-body text-copy">
          <DeviceIcon system={d.system} className="h-[18px] w-[18px] text-muted-foreground" />
          {deviceName(d)}
          {d.current && <span className="text-caption font-medium text-success">This device</span>}
        </span>
      ))}
      {more > 0 && <span className="block text-caption text-muted-foreground">and {more} more</span>}
    </span>
  );
}

/** Every device the person is signed in on, with a way to sign each one out. */
export function Devices() {
  const { data, error, isPending, refetch } = useDevices();
  const { logoutEverywhere } = useAuth();
  const toast = useToast();
  const qc = useQueryClient();
  const [leaving, setLeaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const signOut = useMutation({
    mutationFn: (d: Device) =>
      api.signOutDevice(d.id).catch((e) => {
        // Already signed out is what they wanted.
        if (!(e instanceof ApiError && e.status === 404)) throw e;
      }),
    onSuccess: (_, d) => {
      qc.setQueryData<Device[]>(KEY, (all) => all?.filter((x) => x.id !== d.id));
      toast({ tone: "success", message: `${deviceName(d)} is signed out.` });
    },
    onError: (e, d) => toast({ tone: "error", message: `${deviceName(d)} is still signed in. ${errorText(e)}` }),
  });

  async function everywhere() {
    setLeaving(true);
    setProblem(null);
    try {
      await logoutEverywhere();
    } catch (e) {
      setProblem(errorText(e));
    } finally {
      setLeaving(false);
    }
  }

  return (
    <div className="space-y-4">
      {isPending && (
        <div role="status" aria-label="Loading your devices" className="space-y-3">
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </div>
      )}
      {error && (
        <InlineAlert
          tone="error"
          title="We couldn't load your devices"
          action={<Button variant="secondary" size="sm" onClick={() => void refetch()}>Try again</Button>}
        >
          {errorText(error)}
        </InlineAlert>
      )}
      {data && (
        <ul aria-label="Signed-in devices" className="divide-y divide-border">
          {data.map((d) => (
            <li key={d.id} className="flex min-h-16 items-center gap-3.5 py-2.5 first:pt-0">
              <DeviceIcon system={d.system} className="h-6 w-6 shrink-0 text-muted-foreground" />
              <div className="min-w-0 flex-1">
                <p className="text-label font-semibold text-foreground">{deviceName(d)}</p>
                <p className="text-caption text-muted-foreground">
                  {placeOf(d)}
                  {!d.current && `, last active ${daysAgo(d.last_active)}`}
                </p>
              </div>
              {d.current ? (
                <span className="shrink-0 rounded-sm bg-success-tint px-2 py-1 text-caption font-medium text-success">This device</span>
              ) : (
                <Button
                  variant="ghost"
                  className="-mr-3"
                  aria-label={`Sign out ${deviceName(d)}`}
                  loading={signOut.isPending && signOut.variables.id === d.id}
                  onClick={() => signOut.mutate(d)}
                >
                  Sign out
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      <p className="max-w-prose text-caption text-muted-foreground">
        We estimate the country from the internet address, so a VPN changes it. A signed-out device can take up to an
        hour to notice.
      </p>
      {problem && (
        <InlineAlert tone="error" title="You're still signed in">
          {problem}
        </InlineAlert>
      )}
      <Button variant="secondary" loading={leaving} onClick={everywhere}>
        Sign out everywhere
      </Button>
    </div>
  );
}

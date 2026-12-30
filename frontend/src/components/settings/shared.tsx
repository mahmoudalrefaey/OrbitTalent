import { Download, KeyRound, Laptop, Palette, Trash2, UserRound } from "lucide-react";
import type { ReactNode } from "react";
import { DeleteAccount, NO_WAY_BACK } from "@/components/delete-account";
import { Devices, DevicesGlance, useDevicesGist } from "@/components/devices";
import { Account } from "@/components/settings/account";
import { Appearance, useAppearanceGist } from "@/components/settings/appearance";
import { MyData } from "@/components/settings/my-data";
import { Security } from "@/components/settings/security";
import type { Section } from "@/components/settings/settings-page";
import { initialsOf } from "@/components/user-menu";
import { useAuth } from "@/context/auth";

/** The sections that job seekers and hiring teams both have. Each side adds its own. */
export function useSharedSections(base: string, says: { account: string; data: ReactNode; deletes: ReactNode }) {
  const { user } = useAuth();
  const devices = useDevicesGist();
  const appearance = useAppearanceGist();
  const name = user?.name || "Your account";
  const email = user?.email ?? "";

  const account: Section = {
    id: "account",
    title: "Account",
    icon: UserRound,
    category: "you",
    about: says.account,
    gist: `${name}, ${email}`,
    body: <Account />,
    tile: (
      <>
        <span aria-hidden className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-card font-display text-title-md text-foreground">
          {initialsOf(user?.name ?? "", email)}
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="truncate font-display text-title-md text-foreground">{name}</h3>
          <p className="truncate text-body text-copy">{email}</p>
        </div>
        <span className="hidden text-label text-foreground sm:block">Edit account</span>
      </>
    ),
  };
  const security: Section = {
    id: "security",
    title: "Security",
    icon: KeyRound,
    category: "you",
    about: user?.google_only ? "How you sign in." : "Change your password. Your other devices are then signed out.",
    gist: user?.google_only ? "You sign in with Google" : "Change your password",
    body: <Security />,
  };
  const devicesSection: Section = {
    id: "devices",
    title: "Devices",
    icon: Laptop,
    category: "you",
    about: "Where you're signed in. If you see one you don't know, sign it out and change your password.",
    gist: devices,
    body: <Devices />,
    glance: <DevicesGlance />,
  };
  const look: Section = {
    id: "appearance",
    title: "Appearance",
    icon: Palette,
    category: "app",
    about: "Applies straight away, on this device.",
    gist: appearance,
    body: <Appearance base={base} />,
  };
  const data: Section = {
    id: "data",
    title: "My data",
    icon: Download,
    category: "data",
    about: says.data,
    gist: "Download a copy",
    body: <MyData />,
  };
  const remove: Section = {
    id: "delete",
    title: "Delete account",
    icon: Trash2,
    category: "data",
    about: (
      <>
        {says.deletes} {NO_WAY_BACK}
      </>
    ),
    gist: "Removes everything",
    body: <DeleteAccount />,
  };
  return { you: [account, security, devicesSection], look, data: [data, remove] };
}

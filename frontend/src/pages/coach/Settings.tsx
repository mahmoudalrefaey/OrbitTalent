import { CreditCard } from "lucide-react";
import { SettingsPage } from "@/components/settings/settings-page";
import { useSharedSections } from "@/components/settings/shared";
import { Meters, Subscription, useSubscriptionGist } from "@/components/settings/subscription";

const BASE = "/me/settings";

export default function Settings() {
  const { you, look, data } = useSharedSections(BASE, {
    account: "Your name and the email you sign in with. Only you see this.",
    data: "One ZIP file with your account details, your profile, your CVs, every assessment and every tailored version.",
    deletes: "This deletes your profile, your CVs, every assessment and tailored version, and your sign-in.",
  });
  const subscription = useSubscriptionGist();

  return (
    <SettingsPage
      base={BASE}
      sections={[
        ...you,
        look,
        {
          id: "subscription",
          title: "Subscription",
          icon: CreditCard,
          category: "app",
          about: "Your plan and what it includes.",
          gist: subscription,
          body: <Subscription />,
          glance: <Meters />,
        },
        ...data,
      ]}
    />
  );
}

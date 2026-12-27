import { useState } from "react";
import { useNavigate } from "react-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import { api } from "@/api/client";
import { useAuth } from "@/context/auth";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label, Progress } from "@/components/ui/misc";
import { InlineAlert, PageHeader } from "@/components/feedback";
import { errorText } from "@/lib/utils";
import { SignInDetailsCard } from "@/components/sign-in-details";

export default function Account() {
  const { user, logout } = useAuth();
  const nav = useNavigate();
  const { data: usage } = useQuery({ queryKey: ["coach-usage"], queryFn: api.coachUsage });
  const [confirm, setConfirm] = useState("");

  const remove = useMutation({
    mutationFn: api.deleteAccount,
    onSuccess: async () => {
      await logout();
      nav("/", { replace: true });
    },
  });

  return (
    <div className="space-y-8">
      <PageHeader title="Account" description={user?.email} />

      {usage && (
        <Card>
          <CardHeader>
            <CardTitle>This month's free allowance</CardTitle>
            <CardDescription>Resets on the 1st of each month.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <Meter label="CV checks" used={usage.assessments_used} limit={usage.assessments_limit} />
            <Meter label="Tailorings" used={usage.tailorings_used} limit={usage.tailorings_limit} />
          </CardContent>
        </Card>
      )}

      <SignInDetailsCard />

      <Card>
        <CardHeader>
          <CardTitle>Delete my account</CardTitle>
          <CardDescription>
            Permanently deletes your CVs, every assessment and tailored version, and your sign-in. This can't be undone.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (confirm === "DELETE") remove.mutate();
            }}
          >
            <div className="space-y-1.5">
              <Label htmlFor="confirm-delete" className="block">Type DELETE to confirm</Label>
              <Input
                id="confirm-delete"
                autoComplete="off"
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                className="max-w-xs"
              />
            </div>
            {remove.isError && (
              <InlineAlert tone="error" title="Your account wasn't deleted">
                {errorText(remove.error)}
              </InlineAlert>
            )}
            <Button type="submit" variant="danger" disabled={confirm !== "DELETE"} loading={remove.isPending}>
              Delete everything
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}

function Meter({ label, used, limit }: { label: string; used: number; limit: number }) {
  return (
    <div className="space-y-1">
      <div className="flex justify-between text-caption">
        <span className="text-muted-foreground">{label}</span>
        <span className="tabular font-medium text-foreground">
          {used} of {limit}
        </span>
      </div>
      <Progress value={limit ? (used / limit) * 100 : 0} label={label} />
    </div>
  );
}

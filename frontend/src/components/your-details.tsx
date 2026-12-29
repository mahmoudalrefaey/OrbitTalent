import { useState, type FormEvent } from "react";
import { useAuth } from "@/context/auth";
import { Field } from "@/components/field";
import { InlineAlert } from "@/components/feedback";
import { useToast } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { DETAIL_MAX, tidy } from "@/lib/details";
import { errorText } from "@/lib/utils";

/** The person's name and, for hiring teams, their role and company. */
export function YourDetailsCard() {
  const { user, saveDetails } = useAuth();
  const toast = useToast();
  const hiring = user?.account_type === "hr";
  const saved = { name: user?.name ?? "", role: user?.job_title ?? "", company: user?.workspace?.name ?? "" };
  const [name, setName] = useState(saved.name);
  const [role, setRole] = useState(saved.role);
  const [company, setCompany] = useState(saved.company);
  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const canRename = user?.workspace?.role === "admin";

  // Only what changed is sent, so an unchanged field can't undo an edit made elsewhere.
  const changes = {
    ...(tidy(name) !== saved.name && { name: tidy(name) }),
    ...(hiring && tidy(role) !== saved.role && { job_title: tidy(role) }),
    ...(hiring && canRename && tidy(company) !== saved.company && { company: tidy(company) }),
  };
  const nameError = submitted && !tidy(name) ? "Enter your name" : null;
  const companyError = submitted && canRename && !tidy(company) ? "Enter your company's name" : null;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setSubmitted(true);
    setError(null);
    if (changes.name === "" || changes.company === "") return;
    setSaving(true);
    try {
      await saveDetails(changes);
      setSubmitted(false);
      setName(tidy);
      setRole(tidy);
      setCompany(tidy);
      toast({ tone: "success", message: "Your details are saved." });
    } catch (err) {
      setError(errorText(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Your details</CardTitle>
        <CardDescription>
          {hiring ? "How you and your company appear in Orbit Talent." : "How you appear in Orbit Talent. Only you see this."}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={submit} noValidate className="max-w-sm space-y-4">
          <Field id="your-name" label="Name" autoComplete="name" maxLength={DETAIL_MAX} value={name} onChange={setName} error={nameError} />
          {hiring && (
            <>
              <Field
                id="your-role"
                label="Your role"
                autoComplete="organization-title"
                placeholder="Recruiter, Hiring Manager…"
                maxLength={DETAIL_MAX}
                value={role}
                onChange={setRole}
              />
              <Field
                id="your-company"
                label="Company"
                autoComplete="organization"
                maxLength={DETAIL_MAX}
                value={company}
                onChange={setCompany}
                error={companyError}
                readOnly={!canRename}
                hint={canRename ? undefined : "Only an admin can change this."}
              />
            </>
          )}
          {error && (
            <InlineAlert tone="error" title="Your details weren't saved">
              {error}
            </InlineAlert>
          )}
          <Button type="submit" variant="secondary" loading={saving} disabled={!Object.keys(changes).length}>
            Save changes
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

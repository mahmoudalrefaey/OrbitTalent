import { useState } from "react";
import { useParams } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Play, Plus, Trash2, Zap } from "lucide-react";
import {
  api,
  CANDIDATE_STAGES,
  REJECTION_REASONS,
  type AutomationRule,
  type CandidateStage,
  type RejectionReason,
} from "@/api/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Label } from "@/components/ui/misc";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/misc";
import { REJECTION_LABELS, STAGE_LABELS } from "@/components/common";
import { errorText } from "@/lib/utils";

const FIELDS = [
  { value: "overall_score", label: "Overall fit (0–100)" },
  { value: "experience_years", label: "Experience (yrs)" },
  { value: "country", label: "Country" },
  { value: "expected_salary", label: "Expected salary" },
];
const OPS = [
  { value: "lt", label: "is below" },
  { value: "lte", label: "is at most" },
  { value: "gt", label: "is above" },
  { value: "gte", label: "is at least" },
  { value: "eq", label: "is" },
  { value: "missing_count_gte", label: "missing must-have skills, at least" },
];

const labelOf = (list: { value: string; label: string }[], v: unknown) =>
  list.find((x) => x.value === v)?.label ?? String(v);

/** A saved rule in plain words, e.g. "If Overall fit (0–100) is below 45, shortlist". */
function describeRule(r: AutomationRule): string {
  const when = (r.trigger_json ?? [])
    .map((c) => `${labelOf(FIELDS, c.field)} ${labelOf(OPS, c.op)} ${String(c.value)}`)
    .join(" and ");
  const a = r.action_json;
  const then =
    a.type === "reject"
      ? `mark as not moving forward (${REJECTION_LABELS[a.reason as RejectionReason] ?? "no reason given"})`
      : a.type === "move"
      ? `move to ${STAGE_LABELS[a.stage as CandidateStage] ?? String(a.stage)}`
      : "shortlist";
  return `If ${when}, ${then}.`;
}

export default function Automation() {
  const { jobId } = useParams();
  const id = Number(jobId);
  const qc = useQueryClient();

  const { data: rules = [], isLoading } = useQuery({
    queryKey: ["automation", id],
    queryFn: () => api.listAutomationRules(id),
    enabled: !Number.isNaN(id),
  });

  const [name, setName] = useState("");
  const [field, setField] = useState("overall_score");
  const [op, setOp] = useState("lt");
  const [value, setValue] = useState("45");
  const [actionType, setActionType] = useState("reject");
  const [stage, setStage] = useState<CandidateStage>("shortlisted");
  const [reason, setReason] = useState("low_ai_score");
  const [createError, setCreateError] = useState("");

  const create = useMutation({
    mutationFn: () =>
      api.createAutomationRule({
        name: name || "Untitled rule",
        job_id: id,
        trigger_json: [
          {
            field,
            op,
            value: isNaN(Number(value)) ? value : Number(value),
          },
        ],
        action_json:
          actionType === "reject"
            ? { type: "reject", reason }
            : actionType === "move"
            ? { type: "move", stage }
            : { type: "shortlist" },
        enabled: true,
        priority: 0,
      }),
    onSuccess: () => {
      setName("");
      setCreateError("");
      qc.invalidateQueries({ queryKey: ["automation", id] });
    },
    onError: (e) => setCreateError(errorText(e)),
  });

  const del = useMutation({
    mutationFn: (rid: number) => api.deleteAutomationRule(rid),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["automation", id] }),
  });

  const [applyMsg, setApplyMsg] = useState("");
  const apply = useMutation({
    // rule_ids undefined → apply all enabled rules for this job.
    mutationFn: (rule_ids?: number[]) => api.applyAutomationRules(id, rule_ids),
    onSuccess: (res) => {
      setApplyMsg(
        res.applied === 0
          ? "No current candidates matched."
          : `Applied to ${res.applied} candidate${res.applied === 1 ? "" : "s"}.`
      );
      // Stages/rejections may have changed — refresh the candidates list.
      qc.invalidateQueries({ queryKey: ["candidates", id] });
    },
    onError: (e) => setApplyMsg(errorText(e)),
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="text-title-md text-foreground">Automation</h2>
          <p className="text-sm text-muted-foreground">
            Move people along automatically when they meet conditions you set. Rules run as soon as a CV has been read. Decisions about people deserve a second look, so check rules that mark someone as not moving forward.
          </p>
        </div>
        {rules.length > 0 && (
          <Button
            variant="secondary"
            onClick={() => apply.mutate(undefined)}
            disabled={apply.isPending}
            title="Run all enabled rules against current candidates"
          >
            <Play className="h-4 w-4" /> Apply all rules now
          </Button>
        )}
      </div>

      {applyMsg && (
        <Card>
          <CardContent className="py-3 text-sm text-muted-foreground sm:py-3">
            {applyMsg}
          </CardContent>
        </Card>
      )}

      {/* New rule */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">New rule</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div>
            <Label htmlFor="rule-name">Rule name</Label>
            <Input id="rule-name" value={name} onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Shortlist strong fits" />
          </div>

          <div className="flex flex-wrap items-end gap-2">
            <div>
              <Label htmlFor="rule-field">If</Label>
              <Select id="rule-field" value={field} onChange={(e) => setField(e.target.value)}>
                {FIELDS.map((f) => (
                  <option key={f.value} value={f.value}>{f.label}</option>
                ))}
              </Select>
            </div>
            <Select value={op} onChange={(e) => setOp(e.target.value)} aria-label="Comparison">
              {OPS.map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </Select>
            <div>
              <Label htmlFor="rule-value">Value</Label>
              <Input id="rule-value" className="w-28" value={value}
                onChange={(e) => setValue(e.target.value)} />
            </div>
          </div>

          <div className="flex flex-wrap items-end gap-2">
            <div>
              <Label htmlFor="rule-action">Then</Label>
              <Select id="rule-action" value={actionType} onChange={(e) => setActionType(e.target.value)}>
                <option value="reject">Mark as not moving forward</option>
                <option value="move">Move to stage</option>
                <option value="shortlist">Shortlist</option>
              </Select>
            </div>
            {actionType === "reject" && (
              <div>
                <Label htmlFor="rule-reason">Reason</Label>
                <Select id="rule-reason" value={reason} onChange={(e) => setReason(e.target.value)}>
                  {REJECTION_REASONS.map((r) => (
                    <option key={r} value={r}>{REJECTION_LABELS[r]}</option>
                  ))}
                </Select>
              </div>
            )}
            {actionType === "move" && (
              <div>
                <Label htmlFor="rule-stage">Stage</Label>
                <Select
                  id="rule-stage"
                  value={stage}
                  onChange={(e) => setStage(e.target.value as CandidateStage)}
                >
                  {CANDIDATE_STAGES.map((st) => (
                    <option key={st} value={st}>{STAGE_LABELS[st]}</option>
                  ))}
                </Select>
              </div>
            )}
            <Button onClick={() => create.mutate()} disabled={create.isPending}>
              <Plus className="h-4 w-4" /> Add rule
            </Button>
          </div>
          {createError && (
            <p className="text-sm text-danger" role="alert">
              That rule didn't save: {createError}
            </p>
          )}
        </CardContent>
      </Card>

      {/* Existing rules */}
      {isLoading ? (
        <Skeleton className="h-32 w-full rounded-lg" />
      ) : rules.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-sm text-muted-foreground sm:py-12">
            No rules yet. Add one above and it runs on every CV we read for this role.
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-2">
          {rules.map((r: AutomationRule) => (
            <Card key={r.id}>
              <CardContent className="flex items-center justify-between gap-3 p-4 sm:p-4">
                <div className="flex items-center gap-3">
                  <span className="rounded-lg bg-primary/10 p-2 text-primary">
                    <Zap className="h-4 w-4" />
                  </span>
                  <div>
                    <div className="font-medium">{r.name}</div>
                    <div className="text-xs text-muted-foreground">{describeRule(r)}</div>
                  </div>
                  {!r.enabled && <Badge variant="secondary">Paused</Badge>}
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => apply.mutate([r.id])}
                    disabled={apply.isPending || !r.enabled}
                    title={
                      r.enabled
                        ? "Apply this rule to current candidates"
                        : "Enable the rule to apply it"
                    }
                  >
                    <Play className="h-4 w-4" /> Apply
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    onClick={() => del.mutate(r.id)}
                    aria-label={`Delete rule ${r.name}`}
                  >
                    <Trash2 className="h-4 w-4 text-danger" />
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

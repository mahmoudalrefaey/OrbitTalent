import { useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Columns2, Download, Star, X } from "lucide-react";
import {
  CANDIDATE_STAGES,
  REJECTION_REASONS,
  type CandidateStage,
  type RejectionReason,
} from "@/api/client";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { STAGE_LABELS, REJECTION_LABELS } from "@/components/common";

interface Props {
  count: number;
  busy?: boolean;
  onClear: () => void;
  onMoveStage: (stage: CandidateStage) => void;
  onReject: (reason: RejectionReason) => void;
  onShortlist: () => void;
  onExport: () => void;
  /** Compare is only valid for 2–4 people; omit to hide the action. */
  onCompare?: () => void;
}

/** Sticky toolbar shown while people are selected. Sits above the mobile tab bar. */
export function BulkActionBar({
  count,
  busy,
  onClear,
  onMoveStage,
  onReject,
  onShortlist,
  onExport,
  onCompare,
}: Props) {
  const reduce = useReducedMotion();
  const canCompare = count >= 2 && count <= 4;
  const [stage, setStage] = useState<CandidateStage>("interview_scheduled");
  const [reason, setReason] = useState<RejectionReason>("recruiter_decision");
  const [closing, setClosing] = useState(false);

  return (
    <AnimatePresence>
      {count > 0 && (
        <motion.div
          role="region"
          aria-label={`${count} selected`}
          initial={reduce ? { opacity: 0 } : { y: 24, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={reduce ? { opacity: 0 } : { y: 24, opacity: 0 }}
          transition={{ duration: 0.2, ease: [0.2, 0, 0, 1] }}
          className="fixed inset-x-3 bottom-[76px] z-40 mx-auto max-w-5xl rounded-lg border border-border bg-card p-3 shadow-modal lg:bottom-6 lg:left-[calc(var(--menu-w)+24px)]"
        >
          {!closing ? (
            // The close button sits outside the wrapping row so it stays top-right
            // instead of dropping onto a line of its own when space runs out.
            <div className="flex items-start gap-2">
              <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                <span className="mr-1 text-label font-semibold text-foreground" aria-live="polite">
                  {count} selected
                </span>

                <div className="flex items-center gap-1">
                  <Select
                    value={stage}
                    onChange={(e) => setStage(e.target.value as CandidateStage)}
                    className="h-9 text-label"
                    aria-label="Move selected people to"
                  >
                    {CANDIDATE_STAGES.filter((s) => s !== "rejected").map((s) => (
                      <option key={s} value={s}>
                        {STAGE_LABELS[s]}
                      </option>
                    ))}
                  </Select>
                  <Button size="sm" variant="secondary" disabled={busy} onClick={() => onMoveStage(stage)}>
                    Move
                  </Button>
                </div>

                <Button size="sm" variant="secondary" disabled={busy} onClick={onShortlist}>
                  <Star aria-hidden /> Shortlist
                </Button>

                {onCompare && (
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={busy || !canCompare}
                    onClick={onCompare}
                    title={canCompare ? "Compare side by side" : "Select 2 to 4 people to compare"}
                  >
                    <Columns2 aria-hidden /> Compare
                  </Button>
                )}

                <Button size="sm" variant="ghost" disabled={busy} onClick={onExport}>
                  <Download aria-hidden /> Export
                </Button>

                <Button size="sm" variant="quiet-danger" disabled={busy} onClick={() => setClosing(true)}>
                  Not moving forward…
                </Button>
              </div>
              <Button size="icon-sm" variant="ghost" onClick={onClear} aria-label="Clear selection" className="shrink-0">
                <X aria-hidden />
              </Button>
            </div>
          ) : (
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <div className="min-w-0 flex-1">
                <p className="text-label font-semibold text-foreground">
                  Mark {count} {count === 1 ? "person" : "people"} as not moving forward?
                </p>
                <p className="text-caption text-muted-foreground">
                  The reason is for your team only. Candidates never see it.
                </p>
              </div>
              <Select
                value={reason}
                onChange={(e) => setReason(e.target.value as RejectionReason)}
                className="h-9 text-label"
                aria-label="Reason"
              >
                {REJECTION_REASONS.map((r) => (
                  <option key={r} value={r}>
                    {REJECTION_LABELS[r]}
                  </option>
                ))}
              </Select>
              <div className="flex gap-2">
                <Button size="sm" variant="ghost" onClick={() => setClosing(false)}>
                  Cancel
                </Button>
                <Button
                  size="sm"
                  variant="danger"
                  loading={busy}
                  onClick={() => {
                    onReject(reason);
                    setClosing(false);
                  }}
                >
                  Confirm
                </Button>
              </div>
            </div>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

"use client";

import { useActionState, useState } from "react";
import { moveStageAction, type MoveState } from "./postings/[id]/actions";
import { stageLabel } from "@/lib/vocabulary";

/** One step forward, or out. 0005 refuses anything else. */
const NEXT: Record<string, string | null> = {
  applied: "screening",
  screening: "interview",
  interview: "offer",
  offer: "hired",
  hired: null,
  rejected: null,
  withdrawn: null,
};

export const isClosedStage = (s: string) =>
  s === "rejected" || s === "withdrawn" || s === "hired";

/**
 * The two buttons every application has, wherever it is shown: one step
 * forward, or end it with a reason the candidate is told. The same rule as
 * the pipeline's — ranking never changes what you may do — and the same
 * server action, so the database decides what is legal.
 */
export function StageActions({
  applicationId,
  who,
  stage,
}: {
  applicationId: string;
  who: string;
  stage: string;
}) {
  const [state, action, pending] = useActionState<MoveState, FormData>(moveStageAction, null);
  const [ending, setEnding] = useState(false);
  const next = NEXT[stage];

  if (isClosedStage(stage)) {
    return <p className="readout cand-closed">Closed. A terminal stage is terminal.</p>;
  }

  return (
    <div className="cand-act">
      {next && (
        <form action={action}>
          <input type="hidden" name="applicationId" value={applicationId} />
          <input type="hidden" name="who" value={who} />
          <input type="hidden" name="to" value={next} />
          <button className="btn btn-accent" type="submit" disabled={pending}>
            Move to {stageLabel(next).toLowerCase()}
          </button>
        </form>
      )}
      {ending ? (
        <form action={action} className="cand-end">
          <input type="hidden" name="applicationId" value={applicationId} />
          <input type="hidden" name="who" value={who} />
          <input type="hidden" name="to" value="rejected" />
          <input name="reason" placeholder="Why — they are told this" required autoFocus />
          <button className="btn btn-quiet" type="submit" disabled={pending}>Send it</button>
        </form>
      ) : (
        <button type="button" className="btn btn-quiet" onClick={() => setEnding(true)}>
          End it
        </button>
      )}
      {state && (
        <p className="readout" data-bad={"ok" in state ? undefined : true} role="status">
          {"ok" in state ? state.ok : state.error}
        </p>
      )}
    </div>
  );
}

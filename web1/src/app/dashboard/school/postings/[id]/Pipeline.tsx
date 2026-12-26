"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { moveStageAction, type MoveState } from "./actions";
import { stageLabel } from "@/lib/vocabulary";

type Row = {
  applicationId: string;
  candidateId: string;
  candidateName: string;
  headline: string | null;
  stage: string;
  profileCompleteness: number;
  yearsExperience: number;
  rankable: boolean;
  notRankableReason: string | null;
  aiRankScore: number | null;
  schoolOwesResponse: boolean;
  /** ISO timestamp. */
  appliedAt: string;
};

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

/**
 * The pipeline for one role.
 *
 * Two things this screen says that the schema enforces and a recruiter would
 * otherwise have to be told twice. Rule 6: somebody below the threshold is
 * not scored low, they are held out of the ordering and shown separately —
 * never dropped. And rule 7: ranking changes order and nothing else, so every
 * candidate here has the same two buttons whatever their score.
 */
export function Pipeline({
  rows,
  canMove,
  postingId,
  ranking,
  canEdit,
}: {
  rows: Row[];
  canMove: boolean;
  postingId: string;
  /** Whether the school asked for candidates to be ordered by the criteria. */
  ranking: boolean;
  /** Whether the role can still be edited, and by this person. */
  canEdit: boolean;
}) {
  const [sort, setSort] = useState<"score" | "date">("score");
  const [explain, setExplain] = useState(false);
  const [state, action, pending] = useActionState<MoveState, FormData>(moveStageAction, null);
  const [ending, setEnding] = useState<string | null>(null);

  if (!rows.length) {
    return (
      <section className="dash-section">
        <p className="queue-clear">
          Nobody has applied yet. Nothing is wrong — a role reaches candidates
          through their own searches, and that takes a few days.
        </p>
      </section>
    );
  }

  const byDate = [...rows].sort((a, b) => a.appliedAt.localeCompare(b.appliedAt));
  // Best match first: scored people by score (the server already ordered
  // them), then everybody without a score in the order they applied — held
  // out of the ordering, never dropped.
  const best = [...rows.filter((r) => r.rankable), ...byDate.filter((r) => !r.rankable)];
  const list = ranking && sort === "score" ? best : byDate;
  const shared = { action, pending, canMove, ending, setEnding, postingId };

  return (
    <>
      {state && (
        <section className="dash-section" style={{ paddingBottom: 0 }}>
          <p className="note" data-bad={"ok" in state ? undefined : true} role="status">
            {"ok" in state ? state.ok : state.error}
          </p>
        </section>
      )}

      <section className="dash-section" aria-labelledby="all-cands">
        <div className="dash-head">
          <h2 id="all-cands">Everyone who applied</h2>
          <span className="readout">{rows.length}</span>
        </div>

        <div className="pl-view" role="group" aria-label="Sort candidates">
          <span className="readout">Sort by</span>
          <div className="seg">
            <button type="button" data-on={(ranking && sort === "score") || undefined}
                    aria-pressed={ranking && sort === "score"}
                    onClick={() => (ranking ? setSort("score") : setExplain(true))}>
              Best match first
            </button>
            <button type="button" data-on={!(ranking && sort === "score") || undefined}
                    aria-pressed={!(ranking && sort === "score")}
                    onClick={() => { setSort("date"); setExplain(false); }}>
              Earliest applicant first
            </button>
          </div>
        </div>

        {!ranking && explain && (
          <p className="note pl-explain" role="status">
            <strong>There is nothing to match on yet.</strong> Ordering is
            switched off for this role, so candidates have no score and are
            listed by when they applied. To see the best matches first, edit
            the role, choose what matters most and turn on &ldquo;Order
            candidates by these criteria&rdquo; — the platform will then score
            everyone against it.{" "}
            {canEdit && (
              <Link href={`/dashboard/school/postings/${postingId}/edit`}>Edit this role &rarr;</Link>
            )}
          </p>
        )}

        <p className="pl-sub">
          {ranking && sort === "score"
            ? "Best match first. People without a score follow, in the order they applied — nobody is hidden, and everyone has the same buttons whatever their score."
            : ranking
              ? "In the order they applied, whatever their score."
              : "In the order they applied — the first to apply at the top."}
        </p>

        <Group rows={list} {...shared} showScore={ranking} />
      </section>
    </>
  );
}

function Group({
  rows,
  action,
  pending,
  canMove,
  ending,
  setEnding,
  postingId,
  showScore,
}: {
  showScore: boolean;
  postingId: string;
  rows: Row[];
  action: (f: FormData) => void;
  pending: boolean;
  canMove: boolean;
  ending: string | null;
  setEnding: (id: string | null) => void;
}) {
  return (
    <div className="panel panel-rows">
      {rows.map((r, i) => {
        const next = NEXT[r.stage];
        const closed = r.stage === "rejected" || r.stage === "withdrawn" || r.stage === "hired";
        const scored = r.rankable && r.aiRankScore !== null;
        return (
          <article key={r.applicationId} className="cand-row"
                   data-owed={r.schoolOwesResponse || undefined}
                   data-closed={closed || undefined}>
            {showScore ? (
              <span className="cand-score" data-unranked={scored ? undefined : true}>
                <b>{scored ? r.aiRankScore : "—"}</b>
                <span className="readout">{scored ? "score" : "unscored"}</span>
              </span>
            ) : (
              <span className="cand-score" data-unranked>
                <b>{i + 1}</b>
                <span className="readout">applied</span>
              </span>
            )}

            <div className="cand-body">
              <span className="cand-who">
                <Link
                  className="cand-link"
                  href={`/dashboard/school/candidates/${r.candidateId}?from=${postingId}`}
                >
                  {r.candidateName}
                </Link>
                <span className="chip chip-stage" data-stage={r.stage}>
                  {stageLabel(r.stage)}
                </span>
                {r.schoolOwesResponse && (
                  <span className="chip chip-caution">owes an answer</span>
                )}
              </span>
              {r.headline && <p className="cand-headline">{r.headline}</p>}

              <dl className="cand-facts">
                <div>
                  <dt className="readout">Applied</dt>
                  <dd className="num">{appliedOn(r.appliedAt)}</dd>
                </div>
                <div>
                  <dt className="readout">Experience</dt>
                  <dd className="num">{r.yearsExperience} years</dd>
                </div>
                <div>
                  <dt className="readout">Profile</dt>
                  <dd className="num">{r.profileCompleteness}% complete</dd>
                </div>
                {/* Only when there is no score. The column already carries
                    the number, and repeating it here read as two different
                    figures that happened to match. What is worth a fact is
                    the REASON there is none, because one of the two is
                    something the candidate can fix and the other is not. */}
                {!scored && (
                  <div>
                    <dt className="readout">Why unscored</dt>
                    <dd>
                      {r.notRankableReason === "awaiting_ranking"
                        ? "not scored yet — nothing they can do"
                        : "profile below the threshold"}
                    </dd>
                  </div>
                )}
              </dl>
            </div>

            {canMove && !closed ? (
              <div className="cand-act">
                {next && (
                  <form action={action}>
                    <input type="hidden" name="applicationId" value={r.applicationId} />
                    <input type="hidden" name="who" value={r.candidateName} />
                    <input type="hidden" name="to" value={next} />
                    <button className="btn btn-accent" type="submit" disabled={pending}>
                      Move to {stageLabel(next).toLowerCase()}
                    </button>
                  </form>
                )}
                {ending === r.applicationId ? (
                  <form action={action} className="cand-end">
                    <input type="hidden" name="applicationId" value={r.applicationId} />
                    <input type="hidden" name="who" value={r.candidateName} />
                    <input type="hidden" name="to" value="rejected" />
                    <input
                      name="reason"
                      placeholder="Why — they are told this"
                      required
                      autoFocus
                    />
                    <button className="btn btn-quiet" type="submit" disabled={pending}>
                      Send it
                    </button>
                  </form>
                ) : (
                  <button
                    type="button"
                    className="btn btn-quiet"
                    onClick={() => setEnding(r.applicationId)}
                  >
                    End it
                  </button>
                )}
              </div>
            ) : closed ? (
              <p className="readout cand-closed">
                Closed. A terminal stage is terminal.
              </p>
            ) : null}
          </article>
        );
      })}
    </div>
  );
}

function appliedOn(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? iso.slice(0, 10)
    : d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

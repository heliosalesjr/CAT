"use client";

import Link from "next/link";
import { useState } from "react";
import { stageLabel } from "@/lib/vocabulary";
import { StageActions } from "../../StageActions";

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
  criterionScores: unknown;
  criterionNotes: unknown;
  schoolOwesResponse: boolean;
  /** ISO timestamp. */
  appliedAt: string;
};

type Criterion = { id: string; label: string };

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
  topCriteria,
}: {
  rows: Row[];
  canMove: boolean;
  postingId: string;
  /** Whether the school asked for candidates to be ordered by the criteria. */
  ranking: boolean;
  /** Whether the role can still be edited, and by this person. */
  canEdit: boolean;
  /** The two heaviest criteria, heaviest first. */
  topCriteria: Criterion[];
}) {
  const [sort, setSort] = useState<"score" | "date">("score");
  const [explain, setExplain] = useState(false);

  if (!rows.length) {
    return (
      <section className="dash-section">
        <p className="queue-clear">
          Nobody has applied yet. Nothing is wrong — a posting reaches candidates
          through their own searches, and that takes a few days.
        </p>
      </section>
    );
  }

  const byDate = [...rows].sort((a, b) => a.appliedAt.localeCompare(b.appliedAt));
  // Best match first: by score alone, whatever the stage, ties going to who
  // applied first. Then everybody without a score in the order they applied —
  // held out of the ordering, never dropped.
  const best = [
    ...byDate.filter((r) => r.rankable).sort((a, b) => (b.aiRankScore ?? 0) - (a.aiRankScore ?? 0)),
    ...byDate.filter((r) => !r.rankable),
  ];
  const list = ranking && sort === "score" ? best : byDate;
  const shared = { canMove, postingId };

  return (
    <>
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
            switched off for this posting, so candidates have no score and are
            listed by when they applied. To see the best matches first, edit
            the posting, choose what matters most and turn on &ldquo;Order
            candidates by these criteria&rdquo; — the platform will then score
            everyone against it.{" "}
            {canEdit && (
              <Link href={`/dashboard/school/postings/${postingId}/edit`}>Edit this posting &rarr;</Link>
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

        <Group rows={list} {...shared} showScore={ranking} topCriteria={topCriteria} />
      </section>
    </>
  );
}

function Group({
  rows,
  canMove,
  postingId,
  showScore,
  topCriteria,
}: {
  showScore: boolean;
  topCriteria: Criterion[];
  postingId: string;
  rows: Row[];
  canMove: boolean;
}) {
  return (
    <div className="panel panel-rows">
      {rows.map((r, i) => {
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

              {showScore && scored && <Why row={r} criteria={topCriteria} />}
            </div>

            {canMove ? (
              <StageActions applicationId={r.applicationId} who={r.candidateName} stage={r.stage} />
            ) : closed ? (
              <p className="readout cand-closed">Closed. A terminal stage is terminal.</p>
            ) : null}
          </article>
        );
      })}
    </div>
  );
}

/**
 * Why they sit where they do: the notes of the two heaviest criteria, read
 * from the score each time so that reordering changes the reasons with it.
 */
function Why({ row, criteria }: { row: Row; criteria: Criterion[] }) {
  const scores = (row.criterionScores ?? {}) as Record<string, number>;
  const notes = (row.criterionNotes ?? {}) as Record<string, string>;
  return (
    <ul className="cand-why">
      {criteria.map(({ id, label }) => {
        const score = scores[id];
        if (score === undefined) return null;
        const tone = score >= 70 ? "reason" : score < 55 ? "concern" : "neutral";
        return (
          <li key={id} data-tone={tone}>
            <span className="readout">
              {tone === "reason" ? "Reason" : tone === "concern" ? "Concern" : "Note"} · {label}
            </span>{" "}
            {notes[id]}
          </li>
        );
      })}
    </ul>
  );
}

function appliedOn(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? iso.slice(0, 10)
    : d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

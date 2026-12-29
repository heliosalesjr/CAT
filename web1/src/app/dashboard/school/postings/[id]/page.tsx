import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import type { Metadata } from "next";
import { permissionsFor, schoolUserHas } from "@/lib/db/actors";
import { campusesAt } from "@/lib/db/school-profile";
import { MoveCampus } from "./MoveCampus";
import { applicationsForPosting, type PostingApplication } from "@/lib/db/applications";
import { criteriaCatalog, postingById, postingHistory } from "@/lib/db/postings";
import { currentActor } from "@/lib/session";
import { signInPath } from "@/lib/next-path";
import { Pipeline } from "./Pipeline";
import { STAGE_LABEL } from "@/lib/vocabulary";

export const metadata: Metadata = { title: "Pipeline — Class Act Talent" };
export const dynamic = "force-dynamic";

/** "26 Dec 2026" — the day, in the reader's language of months, not a timestamp. */
function niceDate(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? iso.slice(0, 10)
    : d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

const STATUS_WORD: Record<string, string> = {
  posted: "Live",
  draft: "Draft",
  on_hold: "Paused",
  closed: "Closed",
  archived: "Archived",
};

/** The order a pipeline runs in, for working out how far anybody has got. */
const ORDER = ["applied", "screening", "interview", "offer", "hired"] as const;

export default async function PostingPage({
  params,
  searchParams,
}: PageProps<"/dashboard/school/postings/[id]">) {
  const { id } = await params;
  const { saved } = (await searchParams) as { saved?: string };

  const actor = await currentActor();
  if (!actor) redirect(signInPath(`/dashboard/school/postings/${id}`));
  if (actor.type !== "school_user") redirect("/dashboard/teacher");
  // Unconfirmed at this school means no permissions at all, and nothing about
  // it to read. The dashboard is where that is explained.
  if ((await permissionsFor(actor.id)).length === 0) redirect("/dashboard/school");

  const posting = await postingById(id);
  // Not an authorisation check dressed as a lookup: a posting at another
  // school is simply not this person's to see, and saying "not found" tells
  // them nothing about whether it exists.
  if (!posting || posting.schoolId !== actor.schoolId) notFound();

  const [rows, canMove, canPost, campuses, history, catalog] = await Promise.all([
    applicationsForPosting(id),
    schoolUserHas(actor.id, "move_stage"),
    schoolUserHas(actor.id, "post_jobs"),
    campusesAt(actor.schoolId),
    postingHistory(id),
    criteriaCatalog(),
  ]);

  // The two that weigh most, among those still in the catalog: what each
  // candidate's "why" is read from.
  const topCriteria = posting.rankingCriteria
    .flatMap((c) => catalog.filter((k) => k.id === c))
    .slice(0, 2)
    .map((k) => ({ id: k.id, label: k.shortLabel }));

  const owed = rows.filter((r) => r.schoolOwesResponse).length;
  const furthest = ORDER.reduce(
    (best, stage) => (rows.some((r) => r.stage === stage) ? stage : best),
    null as (typeof ORDER)[number] | null,
  );

  return (
    <main className="dash-wrap">
      <header className="dash-top">
        <div className="dash-ident">
          <Link href="/dashboard/school/postings" className="readout pf-back">
            &larr; Back to your job postings
          </Link>
          <h1>{posting.title}</h1>
          <span className="readout">
            <span className={`chip chip-${posting.status === "posted" ? "positive" : "neutral"}`}>
              {STATUS_WORD[posting.status] ?? posting.status}
            </span>
            {" · "}
            {posting.rankingCriteria.length} ranking criteria,{" "}
            {posting.aiRankingEnabled ? "ordering on" : "ordering off"}
            {posting.applyByDate && ` · closes ${posting.applyByDate}`}
          </span>
          {history && (
            <span className="readout pf-history">
              Created {niceDate(history.createdAt)}
              {history.createdBy && <> by {history.createdBy}</>}
              {history.editedAt && (
                <>
                  {" · "}Last edited {niceDate(history.editedAt)}
                  {history.editedBy && <> by {history.editedBy}</>}
                </>
              )}
            </span>
          )}
          {saved && <p className="note" role="status">Changes saved. Candidates see them now.</p>}
          <MoveCampus
            postingId={String(posting.id)}
            campusId={posting.campusId}
            mayMove={canPost}
            campuses={campuses.map((c) => ({
              id: String(c.id),
              name: String(c.name),
              city: c.city,
            }))}
          />
        </div>
        {canPost && (posting.status === "posted" || posting.status === "on_hold" || posting.status === "draft") && (
          <div className="dash-top-acts">
            <Link href={`/dashboard/school/postings/${id}/edit`} className="btn btn-quiet">
              {posting.status === "draft" ? "Edit and publish" : "Edit this posting"}
            </Link>
          </div>
        )}
      </header>

      {rows.length > 0 && (
        <section className="dash-section" aria-label="Summary">
          <div className="strip">
            <div>
              <span className="label">Applications</span>
              <span className="fig">{rows.length}</span>
              <p className="strip-sub">
                {posting.openingsAvailable > 1
                  ? `for ${posting.openingsAvailable} openings`
                  : "for one opening"}
              </p>
            </div>
            <div data-bad={owed > 0 || undefined}>
              <span className="label">Waiting on you</span>
              <span className="fig">{owed}</span>
              <p className="strip-sub">
                {owed === 0 ? "everyone has had a reply" : "have not heard back yet"}
              </p>
            </div>
            <div>
              <span className="label">Furthest stage</span>
              <span className="fig" style={{ fontSize: 28 }}>
                {furthest ? STAGE_LABEL[furthest] : "—"}
              </span>
              <p className="strip-sub">{reach(rows, furthest)}</p>
            </div>
          </div>
        </section>
      )}

      {!canMove && (
        <section className="dash-section" style={{ paddingBottom: 0 }}>
          <p className="note">
            Your role does not include moving candidates through the pipeline,
            so this is read-only for you. You can still see everybody.
          </p>
        </section>
      )}

      <Pipeline
        rows={rows.map((r) => ({ ...r, appliedAt: r.appliedAt ? new Date(r.appliedAt).toISOString() : "" }))}
        canMove={canMove}
        postingId={id}
        ranking={posting.aiRankingEnabled}
        topCriteria={topCriteria}
        canEdit={canPost && (posting.status === "posted" || posting.status === "on_hold")}
      />
    </main>
  );
}

/** How many people are at the furthest point anybody has reached. */
function reach(rows: PostingApplication[], furthest: string | null): string {
  if (!furthest) return "nobody has moved yet";
  const n = rows.filter((r) => r.stage === furthest).length;
  return `${n} ${n === 1 ? "person is" : "people are"} there`;
}

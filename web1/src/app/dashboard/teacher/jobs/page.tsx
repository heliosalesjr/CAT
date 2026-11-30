import Link from "next/link";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { openPostings, whyCannotApply, applicationsForCandidate } from "@/lib/db/applications";
import { locationsOf } from "@/lib/db/postings";
import { query } from "@/lib/db/client";
import type { SchoolsRow } from "@/lib/db/schema";
import { currentActor } from "@/lib/session";
import { signInPath } from "@/lib/next-path";
import { JobList } from "./JobList";

export const metadata: Metadata = { title: "Open roles — Class Act Talent" };
export const dynamic = "force-dynamic";

const money = (min: number | null, max: number | null) =>
  min && max ? `$${min.toLocaleString()}–$${max.toLocaleString()}`
  : min ? `from $${min.toLocaleString()}`
  : max ? `up to $${max.toLocaleString()}`
  : null;

export default async function JobsPage() {
  const actor = await currentActor();
  if (!actor) redirect(signInPath("/dashboard/teacher/jobs"));
  if (actor.type !== "candidate") redirect("/dashboard/school");

  const [postings, mine] = await Promise.all([
    openPostings(),
    applicationsForCandidate(actor.id),
  ]);

  const schools = await query<SchoolsRow>(
    `SELECT * FROM schools WHERE id = ANY($1)`,
    [[...new Set(postings.map((p) => p.schoolId))]],
  );
  const schoolById = new Map(schools.map((s) => [s.id, s]));

  // Where a role is comes from its campus, not from the school's registered
  // address: a school with two campuses has one address and two cities, and
  // the city is the thing somebody is deciding to move to.
  const whereBy = await locationsOf(postings.map((p) => p.id));

  // Asked per role rather than guessed: the reason is a sentence from the
  // database, and the candidate reads the same words the rule is written in.
  const jobs = await Promise.all(
    postings.map(async (p) => {
      const s = schoolById.get(p.schoolId);
      return {
        id: p.id,
        title: p.title,
        schoolName: s?.name ?? "A school",
        where: (() => {
          const at = whereBy.get(p.id);
          const place = [at?.city ?? s?.city, at?.country ?? s?.country]
            .filter(Boolean)
            .join(", ");
          // The campus name only earns its place when the school has more
          // than one — "Seoul campus · Seoul, South Korea" is noise.
          return at?.schoolHasCampuses && at.campusName && at.campusName !== at.city
            ? `${at.campusName} · ${place}`
            : place;
        })(),
        roleFamily: p.roleFamily,
        subjects: p.subjects,
        specialisms: p.specialisms,
        // Gross is what the school budgeted and net is what the candidate
        // takes home; where a school stated both, both are shown, because
        // comparing a Seoul gross against a Bogotá net is the mistake this
        // field exists to prevent.
        salary: [
          money(p.salaryMinUsd, p.salaryMaxUsd),
          money(p.salaryNetMinUsd, p.salaryNetMaxUsd),
        ]
          .map((v, i) => (v ? `${v} ${i === 0 ? "gross" : "net"}` : null))
          .filter(Boolean)
          .join(" · ") || null,
        startDate: p.startDate,
        applyBy: p.applyByDate,
        blocked: await whyCannotApply(actor.id, p.id),
      };
    }),
  );

  return (
    <main className="dash-wrap">
      <header className="dash-top">
        <div className="dash-ident">
          <Link href="/dashboard/teacher" className="readout pf-back">
            &larr; Back to your dashboard
          </Link>
          <h1>Open roles</h1>
          <span className="readout">
            {jobs.length} live · you have applied to {mine.length}
          </span>
        </div>
      </header>

      <section className="dash-section">
        <JobList jobs={jobs} />
      </section>

      {mine.length > 0 && (
        <section className="dash-section">
          <div className="dash-head">
            <h2>Where your applications stand</h2>
          </div>
          <ul className="panel panel-rows">
            {mine.map((a) => (
              <li key={a.applicationId} className="lrow"
                  data-state={a.stage === "rejected" || a.stage === "withdrawn"
                    ? "quiet" : "live"}>
                <span className="lrow-body">
                  <span className="lrow-title">
                    {a.title}
                    <span className="chip chip-neutral">{a.stage}</span>
                  </span>
                  <span className="lrow-meta">{a.schoolName}</span>
                  {a.notRankableReason === "awaiting_ranking" && (
                    <span className="lrow-note">
                      Not scored yet — nothing for you to do.
                    </span>
                  )}
                  {a.notRankableReason === "profile_incomplete" && (
                    <span className="lrow-note">
                      Your profile is below the ranking threshold, so you are
                      shown separately rather than ordered.
                    </span>
                  )}
                  {a.rejectionReason && (
                    <span className="lrow-note">{a.rejectionReason}</span>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}

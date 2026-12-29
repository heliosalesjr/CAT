import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import type { Metadata } from "next";
import { candidateApplicationsAt, candidateForSchool } from "@/lib/db/applications";
import { degreesFor } from "@/lib/db/candidates";
import { permissionsFor, schoolUserHas } from "@/lib/db/actors";
import { StageActions } from "../../StageActions";
import { currentActor } from "@/lib/session";
import { signInPath } from "@/lib/next-path";
import { stageLabel } from "@/lib/vocabulary";

export const metadata: Metadata = { title: "Candidate — Class Act Talent" };
export const dynamic = "force-dynamic";

/** Ids here are text (`tch_0001`), not UUIDs: only refuse what cannot be one. */
const ID = /^[\w-]{1,64}$/;

/** "american_curriculum" → "American curriculum". */
const words = (v: string) => {
  const t = v.replace(/_/g, " ");
  return t.charAt(0).toUpperCase() + t.slice(1);
};

/**
 * A candidate, as the school they applied to sees them.
 *
 * Reachable only through an application: `candidateForSchool` returns null for
 * anyone who has not applied here, and that becomes a 404 rather than a
 * refusal, so the page cannot be used to learn who is on the platform.
 * Documents are deliberately not here — opening one is logged by name, and
 * that belongs on its own screen.
 */
export default async function CandidatePage({
  params,
  searchParams,
}: PageProps<"/dashboard/school/candidates/[id]">) {
  const { id } = await params;
  const { from } = await searchParams;

  const actor = await currentActor();
  if (!actor) redirect(signInPath(`/dashboard/school/candidates/${id}`));
  if (actor.type !== "school_user") redirect("/dashboard/teacher");
  // Unconfirmed at this school means no permissions at all, and nothing about
  // it to read. The dashboard is where that is explained.
  if ((await permissionsFor(actor.id)).length === 0) redirect("/dashboard/school");
  if (!ID.test(id)) notFound();

  const [c, apps] = await Promise.all([
    candidateForSchool(actor.schoolId, id),
    candidateApplicationsAt(actor.schoolId, id),
  ]);
  if (!c) notFound();
  const [degrees, canMove] = await Promise.all([degreesFor(id), schoolUserHas(actor.id, "move_stage")]);

  // Back to the pipeline they came from — but only one that is theirs to go
  // back to, so `?from=` cannot point the link somewhere else.
  const origin =
    (typeof from === "string" && apps.find((a) => a.postingId === from)) || apps[0];

  const place = [c.currentCity, c.currentCountry].filter(Boolean).join(", ");
  const facts: [string, string | null][] = [
    ["Experience", `${c.yearsExperience} years`],
    ["In their subject", c.yearsInSubject != null ? `${c.yearsInSubject} years` : null],
    ["Leadership", c.leadershipYears > 0 ? `${c.leadershipYears} years` : null],
    ["Available from", c.availableFrom],
    ["Currently at", [c.currentSchool, place].filter(Boolean).join(" · ") || null],
    ["Teaching certificate", c.holdsTeachingCertificate ? "Holds one" : null],
    ["Teaching abroad", c.firstTimeInternational ? "Would be their first time" : null],
  ];
  const lists: [string, string[]][] = [
    ["Subjects", [...c.subjects, ...c.specialisms].map(words)],
    ["Grade levels", c.gradeLevels.map(words)],
    ["Curricula", c.curriculumExperience.map(words)],
    ["Regions worked", c.regionsWorked.map(words)],
    ["Languages", c.languages.map(words)],
    ["Coaching", c.coachingCapable ? c.coachingActivities.map(words) : []],
  ];

  return (
    <main className="dash-wrap">
      <header className="dash-top">
        <div className="dash-ident">
          {origin && (
            <Link href={`/dashboard/school/postings/${origin.postingId}`} className="readout pf-back">
              &larr; Back to {origin.title}
            </Link>
          )}
          <h1>{c.name}</h1>
          {c.headline && <span className="cand-headline">{c.headline}</span>}
        </div>
      </header>

      <section className="dash-section" aria-label="Applications to your school">
        <span className="label">Applications to your school</span>
        <div className="panel panel-rows" style={{ marginTop: 12 }}>
          {apps.map((a) => (
            <article key={a.applicationId} className="cand-app-row">
              <Link href={`/dashboard/school/postings/${a.postingId}`} className="cand-app">
                <span className="cand-app-title">{a.title}</span>
                <span className="chip chip-stage" data-stage={a.stage}>
                  {stageLabel(a.stage)}
                </span>
                <span className="readout">
                  {a.aiRankScore != null ? `score ${a.aiRankScore}` : "unscored"} · applied{" "}
                  {a.appliedAt.toISOString().slice(0, 10)}
                </span>
              </Link>
              {canMove && (
                <StageActions applicationId={a.applicationId} who={c.name} stage={a.stage} />
              )}
            </article>
          ))}
        </div>
      </section>

      {c.shortBio && (
        <section className="dash-section" aria-label="About">
          <span className="label">About</span>
          <p className="body measure" style={{ marginTop: 12 }}>{c.shortBio}</p>
        </section>
      )}

      <section className="dash-section" aria-label="Background">
        <span className="label">Background</span>
        <dl className="cand-profile">
          {facts.filter(([, v]) => v).map(([k, v]) => (
            <div key={k}>
              <dt className="readout">{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
          {degrees.length > 0 && (
            <div>
              <dt className="readout">Education</dt>
              <dd>
                {degrees.map((d) => (
                  <span key={`${d.level}-${d.field}`} style={{ display: "block" }}>
                    {words(d.level)}{d.field ? ` — ${d.field}` : ""}
                  </span>
                ))}
              </dd>
            </div>
          )}
          {lists.filter(([, v]) => v.length).map(([k, v]) => (
            <div key={k}>
              <dt className="readout">{k}</dt>
              <dd className="cand-tags">
                {v.map((t) => <span key={t} className="chip chip-outline">{t}</span>)}
              </dd>
            </div>
          ))}
        </dl>
        {(c.introVideoUrl || c.linkedinUrl) && (
          <p className="cand-links">
            {c.introVideoUrl && <a className="link" href={c.introVideoUrl} target="_blank" rel="noopener noreferrer">Intro video</a>}
            {c.linkedinUrl && <a className="link" href={c.linkedinUrl} target="_blank" rel="noopener noreferrer">LinkedIn</a>}
          </p>
        )}
      </section>
    </main>
  );
}

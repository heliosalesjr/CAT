import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import type { Metadata } from "next";
import { schoolUserHas } from "@/lib/db/actors";
import { practiceOptions } from "@/lib/db/candidates";
import { campusesAt } from "@/lib/db/school-profile";
import { applicationCountFor, criteriaCatalog, planAllowsRanking, postingById } from "@/lib/db/postings";
import { one } from "@/lib/db/client";
import type { SchoolsRow } from "@/lib/db/schema";
import { currentActor } from "@/lib/session";
import { signInPath } from "@/lib/next-path";
import type { PostingDraft } from "@/lib/posting-fields";
import { PostingForm } from "../../new/PostingForm";

export const metadata: Metadata = { title: "Edit a job posting — Class Act Talent" };
export const dynamic = "force-dynamic";

export default async function EditPostingPage({
  params,
  searchParams,
}: PageProps<"/dashboard/school/postings/[id]/edit">) {
  const { id } = await params;
  const { copied } = (await searchParams) as { copied?: string };

  const actor = await currentActor();
  if (!actor) redirect(signInPath(`/dashboard/school/postings/${id}/edit`));
  if (actor.type !== "school_user") redirect("/dashboard/teacher");

  const posting = await postingById(id);
  if (!posting || posting.schoolId !== actor.schoolId) notFound();
  // A draft is editable in full; a live or paused role within limits (below).
  // Closed and archived roles are history and are read in their pipeline.
  const live = posting.status === "posted" || posting.status === "on_hold";
  if (posting.status !== "draft" && !live) redirect(`/dashboard/school/postings/${id}`);

  const [school, mayPost, criteria, subjects, specialisms, rankingAllowed, campuses, applied, mayRank] =
    await Promise.all([
      one<SchoolsRow>(`SELECT * FROM schools WHERE id = $1`, [actor.schoolId]),
      schoolUserHas(actor.id, "post_jobs"),
      criteriaCatalog(),
      practiceOptions("subject"),
      practiceOptions("specialism"),
      planAllowsRanking(actor.schoolId),
      campusesAt(actor.schoolId),
      live ? applicationCountFor(id) : Promise.resolve(0),
      schoolUserHas(actor.id, "edit_ranking_criteria"),
    ]);
  if (!mayPost) redirect("/dashboard/school/postings/new"); // says why

  const verified = school.verificationStatus === "verified";
  const initial: PostingDraft = {
    title: posting.title,
    alternateTitles: posting.alternateTitles,
    roleFamily: posting.roleFamily,
    subjects: posting.subjects,
    specialisms: posting.specialisms,
    campusId: posting.campusId,
    division: posting.division,
    academicYear: posting.academicYear,
    gradeLevels: posting.gradeLevels,
    curriculumRequired: posting.curriculumRequired,
    employmentType: posting.employmentType,
    likelihood: posting.likelihood,
    applyByDate: posting.applyByDate,
    startDate: posting.startDate,
    openingsAvailable: posting.openingsAvailable,
    contractLengthYears: posting.contractLengthYears,
    minYearsExperience: posting.minYearsExperience,
    excludedNationalities: posting.excludedNationalities,
    coverLetterRequired: posting.coverLetterRequired,
    salaryMinUsd: posting.salaryMinUsd,
    salaryMaxUsd: posting.salaryMaxUsd,
    salaryNetMinUsd: posting.salaryNetMinUsd,
    salaryNetMaxUsd: posting.salaryNetMaxUsd,
    housing: posting.housing,
    housingStipendUsd: posting.housingStipendUsd,
    dependentTuitionCovered: posting.dependentTuitionCovered,
    rankingCriteria: posting.rankingCriteria,
    aiRankingEnabled: posting.aiRankingEnabled,
  };

  return (
    <main className="dash-wrap">
      <header className="dash-top">
        <div className="dash-ident">
          <Link
            href={live ? `/dashboard/school/postings/${id}` : "/dashboard/school/postings?tab=drafts"}
            className="readout pf-back"
          >
            &larr; {live ? "Back to the pipeline" : "Back to your drafts"}
          </Link>
          <h1>{live ? "Edit this posting" : "Edit a draft"}</h1>
          <span className="readout">{school.name}</span>
        </div>
      </header>

      {copied && (
        <p className="note" style={{ marginBottom: 20 }}>
          This is a copy. Everything the school wrote came across; the closing
          and start dates did not, so a deadline from last time cannot publish
          itself. Check the academic year too.
        </p>
      )}
      {live && (
        <p className="note" style={{ marginBottom: 20 }}>
          This posting is {posting.status === "posted" ? "live" : "paused"}, so
          changes show to candidates as soon as you save.
          {applied > 0 && (
            <>
              {" "}{applied} {applied === 1 ? "person has" : "people have"} applied, so what
              decides who can apply — kind of post, subjects, grades, curricula,
              employment, minimum experience, nationalities and the cover letter —
              is locked. Pay, dates, openings and the text can still change.
            </>
          )}
          {!mayRank && " Your role cannot change how candidates are ranked."}
        </p>
      )}
      {!verified && !live && (
        <p className="note" style={{ marginBottom: 20 }}>
          {school.name} is still waiting on us to verify it, so this posting can
          be saved but <strong>not published</strong> yet.
        </p>
      )}

      <PostingForm
        postingId={id}
        initial={initial}
        criteria={criteria.map((c) => ({
          id: c.id,
          label: c.label,
          shortLabel: c.shortLabel,
          description: c.description,
          measuredFrom: c.measuredFrom,
        }))}
        subjectOptions={subjects.map((o) => ({ id: o.id, label: o.label }))}
        specialismOptions={specialisms.map((o) => ({ id: o.id, label: o.label }))}
        canPublish={verified}
        live={live ? { lockEligibility: applied > 0, canEditCriteria: mayRank } : undefined}
        rankingAllowed={rankingAllowed}
        campuses={campuses.map((c) => ({
          id: String(c.id),
          name: String(c.name),
          city: c.city,
        }))}
      />
    </main>
  );
}

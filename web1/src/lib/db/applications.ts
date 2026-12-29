import "server-only";
import { query, scalar } from "./client.ts";
import type {
  ApplicationStage,
  CandidateApplicationsRow,
  Camelize,
  JobPostingsRow,
  PostingApplicationsRow,
} from "./schema.ts";

/**
 * Applying, and moving along.
 *
 * Both writes go through SQL functions from 0022, which is where the rules
 * live: who may move a pipeline, whether a work permit blocks an application,
 * which of the two not-rankable reasons a new application carries. Nothing
 * here decides any of that.
 *
 * The views type as nullable because Postgres cannot prove otherwise through
 * a view; these signatures narrow what the tables behind them guarantee.
 */

export type CandidateApplication = Omit<
  Camelize<CandidateApplicationsRow>,
  "applicationId" | "postingId" | "title" | "schoolName" | "stage"
> & {
  applicationId: string;
  postingId: string;
  title: string;
  schoolName: string;
  stage: ApplicationStage;
};

export type PostingApplication = Omit<
  Camelize<PostingApplicationsRow>,
  | "applicationId" | "candidateId" | "candidateName" | "stage"
  | "profileCompleteness" | "yearsExperience" | "rankable" | "schoolOwesResponse"
> & {
  applicationId: string;
  candidateId: string;
  candidateName: string;
  stage: ApplicationStage;
  // NOT NULL on `candidates` and `applications`; the view reports them
  // nullable because Postgres cannot prove otherwise through one.
  profileCompleteness: number;
  yearsExperience: number;
  rankable: boolean;
  schoolOwesResponse: boolean;
};

/** Live roles a candidate could apply to, newest first. */
export async function openPostings(limit = 50) {
  return query<JobPostingsRow>(
    `SELECT * FROM job_postings
     WHERE status = 'posted' AND deleted_at IS NULL
     ORDER BY posted_at DESC NULLS LAST
     LIMIT $1`,
    [limit],
  );
}

/**
 * NULL when they can apply, a sentence when they cannot. Asked before the
 * button is drawn, so nobody is refused after the fact.
 */
export async function whyCannotApply(
  candidateId: string,
  postingId: string,
): Promise<string | null> {
  return scalar<string | null>(`SELECT why_cannot_apply($1, $2)`, [candidateId, postingId]);
}

export async function applyToPosting(input: {
  candidateId: string;
  postingId: string;
  coverLetter?: boolean;
}): Promise<string> {
  return scalar<string>(`SELECT apply_to_posting($1, $2, $3)`, [
    input.candidateId,
    input.postingId,
    input.coverLetter ?? false,
  ]);
}

export async function applicationsForCandidate(
  candidateId: string,
): Promise<CandidateApplication[]> {
  return (await query<CandidateApplicationsRow>(
    `SELECT * FROM candidate_applications
     WHERE candidate_id = $1
     ORDER BY applied_at DESC`,
    [candidateId],
  )) as CandidateApplication[];
}

export async function applicationsForPosting(
  postingId: string,
): Promise<PostingApplication[]> {
  return (await query<PostingApplicationsRow>(
    `SELECT * FROM posting_applications
     WHERE job_posting_id = $1
     ORDER BY stage_rank(stage) DESC, ai_rank_score DESC NULLS LAST, applied_at`,
    [postingId],
  )) as PostingApplication[];
}

export async function moveApplicationStage(input: {
  schoolUserId: string;
  applicationId: string;
  to: ApplicationStage;
  reason?: string;
}): Promise<ApplicationStage> {
  return scalar<ApplicationStage>(`SELECT move_application_stage($1, $2, $3, $4)`, [
    input.schoolUserId,
    input.applicationId,
    input.to,
    input.reason ?? null,
  ]);
}

export type OwedApplication = {
  applicationId: string;
  postingId: string;
  postingTitle: string;
  candidateId: string;
  candidateName: string;
  subjects: string[];
  specialisms: string[];
  yearsExperience: number;
  stage: ApplicationStage;
  appliedAt: Date;
  rankable: boolean;
  notRankableReason: string | null;
  /** Whole days since they applied, counted by the database. */
  daysWaiting: number;
};

/**
 * Everybody across the school who is waiting to hear something.
 *
 * `school_owes_response` is set true when the application arrives and false by
 * `move_application_stage()` — moving IS the response — so this is not a
 * derived guess, it is the flag the pipeline itself maintains. Oldest first,
 * because the number that matters to a candidate is how long they have been
 * waiting, and the dashboard should surface the person who has waited longest
 * rather than the one who applied most recently.
 */
/**
 * How many people are waiting, which is not the same as how many the list
 * above returns. The dashboard used to count the rows it had fetched and say
 * "12 people" to a school with forty — a number that is wrong in the
 * direction that matters, because it is the number somebody decides whether
 * to worry about.
 */
export async function applicationsOwedCount(schoolId: string): Promise<number> {
  return scalar<number>(
    `SELECT count(*)::int FROM posting_applications
     WHERE school_id = $1 AND school_owes_response`,
    [schoolId],
  );
}

export async function applicationsOwedResponse(
  schoolId: string,
  limit = 12,
): Promise<OwedApplication[]> {
  return query<{
    application_id: string;
    posting_id: string;
    posting_title: string;
    candidate_id: string;
    candidate_name: string;
    subjects: string[];
    specialisms: string[];
    years_experience: number;
    stage: ApplicationStage;
    applied_at: Date;
    rankable: boolean;
    not_rankable_reason: string | null;
    days_waiting: number;
  }>(
    // How long they have waited is computed here rather than in the page:
    // the row is already ordered by it, the clock is the transaction's, and
    // a component that reads `Date.now()` while rendering is not a function
    // of its props.
    `SELECT a.application_id, a.job_posting_id AS posting_id, p.title AS posting_title,
            a.candidate_id, a.candidate_name, a.subjects, a.specialisms, a.years_experience, a.stage, a.applied_at,
            a.rankable, a.not_rankable_reason,
            EXTRACT(DAY FROM now() - a.applied_at)::int AS days_waiting
     FROM   posting_applications a
     JOIN   job_postings p ON p.id = a.job_posting_id
     WHERE  a.school_id = $1 AND a.school_owes_response
     ORDER  BY a.applied_at
     LIMIT  $2`,
    [schoolId, limit],
  ) as Promise<OwedApplication[]>;
}

/**
 * A candidate as a school may see them — and only a school one of whose
 * postings they applied to. The `EXISTS` is the whole authorisation: for any
 * other school this returns null, which the page renders as "not found" so
 * it says nothing about whether the person exists.
 *
 * Columns are named one by one, never `c.*`. Date of birth and gender are
 * protected characteristics and kept off the school's side on purpose (0024),
 * and household, nationality and salary expectation are not this page's to
 * decide either: adding any of them here should be a reviewable line.
 */
export type CandidateForSchool = {
  id: string;
  name: string;
  headline: string | null;
  shortBio: string | null;
  currentSchool: string | null;
  currentCity: string | null;
  currentCountry: string | null;
  languages: string[];
  subjects: string[];
  specialisms: string[];
  gradeLevels: string[];
  curriculumExperience: string[];
  regionsWorked: string[];
  yearsExperience: number;
  yearsInSubject: number | null;
  leadershipYears: number;
  firstTimeInternational: boolean;
  coachingCapable: boolean;
  coachingActivities: string[];
  availableFrom: string | null;
  holdsTeachingCertificate: boolean;
  introVideoUrl: string | null;
  linkedinUrl: string | null;
  profileCompleteness: number;
};

export async function candidateForSchool(
  schoolId: string,
  candidateId: string,
): Promise<CandidateForSchool | null> {
  const rows = await query<CandidateForSchool>(
    `SELECT c.id,
            btrim(concat_ws(' ', c.first_name, c.last_name)) AS name,
            c.headline, c.short_bio, c.current_school, c.current_city, c.current_country,
            c.languages, c.subjects, c.specialisms, c.grade_levels,
            c.curriculum_experience, c.regions_worked,
            c.years_experience, c.years_in_subject, c.leadership_years,
            c.first_time_international, c.coaching_capable, c.coaching_activities,
            c.available_from, c.holds_teaching_certificate,
            c.intro_video_url, c.linkedin_url, c.profile_completeness
     FROM   candidates c
     WHERE  c.id = $1 AND c.deleted_at IS NULL
       AND  EXISTS (SELECT 1 FROM applications a
                    WHERE a.candidate_id = c.id AND a.school_id = $2)`,
    [candidateId, schoolId],
  );
  return rows[0] ?? null;
}

/** Their applications to this school, newest first — where they are in each. */
export async function candidateApplicationsAt(schoolId: string, candidateId: string) {
  return query<{
    applicationId: string;
    postingId: string;
    title: string;
    stage: ApplicationStage;
    appliedAt: Date;
    aiRankScore: number | null;
  }>(
    `SELECT a.id AS application_id, a.job_posting_id AS posting_id, p.title,
            a.stage, a.applied_at, a.ai_rank_score
     FROM   applications a
     JOIN   job_postings p ON p.id = a.job_posting_id
     WHERE  a.school_id = $1 AND a.candidate_id = $2
     ORDER  BY a.applied_at DESC`,
    [schoolId, candidateId],
  );
}

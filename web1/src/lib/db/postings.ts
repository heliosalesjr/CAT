import "server-only";
import { one, query, scalar } from "./client.ts";
import type { Camelize, CriteriaCatalogRow, JobPostingsRow } from "./schema.ts";
import type { PostingInput } from "../posting-fields.ts";

export type Posting = Camelize<JobPostingsRow>;
export type Criterion = Camelize<CriteriaCatalogRow>;

/**
 * Job postings.
 *
 * Nothing here checks whether the author may post, whether the school is
 * verified, or whether the criteria are real. All three are triggers — 0021
 * for the first two, 0004 for the third — because there will be a second way
 * to create a posting (a duplicate button, an importer) and a check living in
 * this file would not be on that path.
 */

/** The ten, in the order the picker should offer them. */
export async function criteriaCatalog(): Promise<Criterion[]> {
  return query<CriteriaCatalogRow>(
    `SELECT * FROM criteria_catalog WHERE active ORDER BY sort_order, id`,
  );
}

export async function postingsForSchool(schoolId: string): Promise<Posting[]> {
  return query<JobPostingsRow>(
    `SELECT * FROM job_postings
     WHERE school_id = $1 AND deleted_at IS NULL
     ORDER BY CASE status WHEN 'posted' THEN 0 WHEN 'draft' THEN 1 ELSE 2 END,
              created_at DESC`,
    [schoolId],
  );
}

/** A role as the roles page lists it: the row, plus what is happening in it. */
export type ListedPosting = Posting & {
  /** Still in the pipeline: applied, screening, interview or offer. */
  openCount: number;
  /** Of those, how many have never had an answer. */
  owedCount: number;
  hiredTotal: number;
};

export async function postingsForList(schoolId: string): Promise<ListedPosting[]> {
  return query<JobPostingsRow & { open_count: number; owed_count: number; hired_total: number }>(
    `SELECT p.*,
            (SELECT count(*)::int FROM applications a
              WHERE a.job_posting_id = p.id
                AND a.stage IN ('applied','screening','interview','offer')) AS open_count,
            (SELECT count(*)::int FROM applications a
              WHERE a.job_posting_id = p.id AND a.school_owes_response)      AS owed_count,
            (SELECT count(*)::int FROM applications a
              WHERE a.job_posting_id = p.id AND a.stage = 'hired')           AS hired_total
     FROM   job_postings p
     WHERE  p.school_id = $1 AND p.deleted_at IS NULL
     ORDER  BY p.created_at DESC`,
    [schoolId],
  ) as unknown as Promise<ListedPosting[]>;
}

/**
 * One SQL function holds the lifecycle (0036): who may, which moves are legal,
 * and — on closing — answering everybody still in the pipeline. Returns how
 * many candidates that answered.
 */
export async function setPostingStatus(
  actorSchoolUserId: string,
  postingId: string,
  to: "posted" | "on_hold" | "closed" | "archived" | "draft",
): Promise<number> {
  return scalar<number>(`SELECT set_posting_status($1, $2, $3::job_posting_status)`, [
    actorSchoolUserId,
    postingId,
    to,
  ]);
}

/**
 * Rewrites a DRAFT. Only a draft: a role that has been live has candidates
 * reading it, and changing what it says under them is a different feature.
 * The `status = 'draft'` and the school are in the WHERE, so a posting that is
 * not an editable draft of this school simply matches nothing.
 *
 * Choosing "publish" flips the status in the same statement, which is where
 * the verified-school trigger (0021) gets its say.
 */
export async function updateDraftPosting(input: {
  id: string;
  schoolId: string;
  updatedById: string;
  aiRankingEnabled: boolean;
  posting: PostingInput;
}): Promise<Posting | null> {
  const p = input.posting;
  const rows = await query<JobPostingsRow>(
    `UPDATE job_postings SET
       title = $3, role_family = $4, subjects = $5, specialisms = $6,
       division = $7, grade_levels = $8, curriculum_required = $9,
       employment_type = $10, academic_year = $11, status = $12,
       likelihood = $13, apply_by_date = $14, start_date = $15,
       contract_length_years = $16, openings_available = $17,
       min_years_experience = $18, excluded_nationalities = $19,
       cover_letter_required = $20, salary_min_usd = $21, salary_max_usd = $22,
       salary_net_min_usd = $23, salary_net_max_usd = $24, housing = $25,
       housing_stipend_usd = $26, dependent_tuition_covered = $27,
       alternate_titles = $28, ranking_criteria = $29, ai_ranking_enabled = $30,
       campus_id = COALESCE($31, campus_id),
       ranking_criteria_updated_by_id = $32,
       posted_at = CASE WHEN $12 = 'posted'::job_posting_status THEN now() ELSE posted_at END
     WHERE id = $1 AND school_id = $2 AND status = 'draft' AND deleted_at IS NULL
     RETURNING *`,
    [
      input.id, input.schoolId, p.title, p.roleFamily, p.subjects, p.specialisms,
      p.division, p.gradeLevels, p.curriculumRequired, p.employmentType,
      p.academicYear, p.status, p.likelihood, p.applyByDate, p.startDate,
      p.contractLengthYears, p.openingsAvailable, p.minYearsExperience,
      p.excludedNationalities, p.coverLetterRequired, p.salaryMinUsd, p.salaryMaxUsd,
      p.salaryNetMinUsd, p.salaryNetMaxUsd, p.housing, p.housingStipendUsd,
      p.dependentTuitionCovered, p.alternateTitles, p.rankingCriteria,
      input.aiRankingEnabled, p.campusId, input.updatedById,
    ],
  );
  if (rows[0] && p.status === "posted") {
    await query(
      `INSERT INTO audit_log (actor_type, actor_id, action, entity_type, entity_id,
                              school_id, before, after)
       VALUES ('school_user', $1, 'posting.status_changed', 'job_posting', $2, $3,
               '{"status":"draft"}'::jsonb, '{"status":"posted"}'::jsonb)`,
      [input.updatedById, input.id, input.schoolId],
    );
  }
  return rows[0] ?? null;
}

/**
 * Fields that decide who may apply or how they are read. Once anybody has
 * applied they are fixed: changing "must hold IB" under a person who applied
 * on the strength of it would be changing the rules of a game in progress.
 */
export const ELIGIBILITY_FIELDS = [
  "roleFamily", "subjects", "specialisms", "gradeLevels", "curriculumRequired",
  "employmentType", "minYearsExperience", "excludedNationalities", "coverLetterRequired",
] as const;

export type PostingHistory = {
  createdAt: string;
  createdBy: string | null;
  editedAt: string | null;
  editedBy: string | null;
};

/**
 * Who wrote a role and who last changed it, for the line under its title.
 * "Edited" comes from the audit log (0011 and `updateLivePosting`), so it is
 * only shown when somebody is on record for it.
 */
export async function postingHistory(postingId: string): Promise<PostingHistory | null> {
  const rows = await query<{
    created_at: string; created_by: string | null;
    edited_at: string | null; edited_by: string | null;
  }>(
    `SELECT to_char(p.created_at, 'YYYY-MM-DD"T"HH24:MI:SSOF') AS created_at,
            nullif(btrim(concat_ws(' ', cu.first_name, cu.last_name)), '') AS created_by,
            to_char(e.at, 'YYYY-MM-DD"T"HH24:MI:SSOF') AS edited_at,
            nullif(btrim(concat_ws(' ', eu.first_name, eu.last_name)), '') AS edited_by
     FROM job_postings p
     LEFT JOIN school_users cu ON cu.id = p.created_by_id
     LEFT JOIN LATERAL (
       SELECT actor_id, at FROM audit_log
       WHERE entity_type = 'job_posting' AND entity_id = p.id
         AND action = 'job_posting.edited'
       ORDER BY at DESC LIMIT 1
     ) e ON true
     LEFT JOIN school_users eu ON eu.id = e.actor_id
     WHERE p.id = $1`,
    [postingId],
  );
  return rows[0] ?? null;
}

/** Everybody who has ever applied, in any stage. */
export async function applicationCountFor(postingId: string): Promise<number> {
  return scalar<number>(`SELECT count(*)::int FROM applications WHERE job_posting_id = $1`, [postingId]);
}

/**
 * Saving changes to a role that is live or paused. Status is not touched —
 * Pause and Close have their own door — and `posted_at` stays, so it does not
 * jump back to the top of the candidates' list. What changed is written to
 * the audit log by name, before and after.
 */
export async function updateLivePosting(input: {
  before: Posting;
  schoolId: string;
  updatedById: string;
  aiRankingEnabled: boolean;
  posting: PostingInput;
}): Promise<Posting | null> {
  const p = input.posting;
  const id = input.before.id;
  const rows = await query<JobPostingsRow>(
    `UPDATE job_postings SET
       title = $3, role_family = $4, subjects = $5, specialisms = $6,
       division = $7, grade_levels = $8, curriculum_required = $9,
       employment_type = $10, academic_year = $11,
       likelihood = $12, apply_by_date = $13, start_date = $14,
       contract_length_years = $15, openings_available = $16,
       min_years_experience = $17, excluded_nationalities = $18,
       cover_letter_required = $19, salary_min_usd = $20, salary_max_usd = $21,
       salary_net_min_usd = $22, salary_net_max_usd = $23, housing = $24,
       housing_stipend_usd = $25, dependent_tuition_covered = $26,
       alternate_titles = $27, ranking_criteria = $28, ai_ranking_enabled = $29,
       campus_id = COALESCE($30, campus_id),
       ranking_criteria_updated_by_id = $31
     WHERE id = $1 AND school_id = $2 AND status IN ('posted','on_hold') AND deleted_at IS NULL
     RETURNING *`,
    [
      id, input.schoolId, p.title, p.roleFamily, p.subjects, p.specialisms,
      p.division, p.gradeLevels, p.curriculumRequired, p.employmentType,
      p.academicYear, p.likelihood, p.applyByDate, p.startDate,
      p.contractLengthYears, p.openingsAvailable, p.minYearsExperience,
      p.excludedNationalities, p.coverLetterRequired, p.salaryMinUsd, p.salaryMaxUsd,
      p.salaryNetMinUsd, p.salaryNetMaxUsd, p.housing, p.housingStipendUsd,
      p.dependentTuitionCovered, p.alternateTitles, p.rankingCriteria,
      input.aiRankingEnabled, p.campusId, input.updatedById,
    ],
  );
  const after = rows[0];
  if (!after) return null;

  const was: Record<string, unknown> = {};
  const now: Record<string, unknown> = {};
  for (const k of Object.keys(after) as (keyof Posting)[]) {
    if (["updatedAt", "previousRankingCriteria", "rankingCriteriaUpdatedAt", "rankingCriteriaUpdatedById"].includes(k)) continue;
    if (JSON.stringify(input.before[k]) !== JSON.stringify(after[k])) {
      was[k] = input.before[k];
      now[k] = after[k];
    }
  }
  if (Object.keys(now).length > 0) {
    await query(
      `INSERT INTO audit_log (actor_type, actor_id, action, entity_type, entity_id,
                              school_id, before, after)
       VALUES ('school_user', $1, 'job_posting.edited', 'job_posting', $2, $3, $4::jsonb, $5::jsonb)`,
      [input.updatedById, id, input.schoolId, JSON.stringify(was), JSON.stringify(now)],
    );
  }
  return after;
}

/** A new draft from an existing role (0037). Returns the new id. */
export async function duplicatePosting(
  actorSchoolUserId: string,
  postingId: string,
): Promise<string> {
  return scalar<string>(`SELECT duplicate_posting($1, $2)`, [actorSchoolUserId, postingId]);
}

export async function postingById(id: string): Promise<Posting | null> {
  const rows = await query<JobPostingsRow>(
    `SELECT * FROM job_postings WHERE id = $1 AND deleted_at IS NULL`,
    [id],
  );
  return rows[0] ?? null;
}

/** Whether this school's plan lets a posting turn ranking on at all. */
export async function planAllowsRanking(schoolId: string): Promise<boolean> {
  return scalar<boolean>(
    `SELECT COALESCE((SELECT p.ai_ranking_enabled FROM schools s
                      JOIN plans p ON p.id = s.plan_id WHERE s.id = $1), false)`,
    [schoolId],
  );
}

export async function createPosting(input: {
  schoolId: string;
  createdById: string;
  aiRankingEnabled: boolean;
  posting: PostingInput;
}): Promise<Posting> {
  const p = input.posting;
  return one<JobPostingsRow>(
    `INSERT INTO job_postings (
       school_id, created_by_id, title, role_family, subjects, specialisms,
       division, grade_levels, curriculum_required, employment_type,
       academic_year, status, likelihood, apply_by_date, start_date,
       contract_length_years, openings_available, min_years_experience,
       excluded_nationalities, cover_letter_required,
       salary_min_usd, salary_max_usd, salary_net_min_usd, salary_net_max_usd,
       housing, housing_stipend_usd, dependent_tuition_covered,
       alternate_titles, ranking_criteria, ai_ranking_enabled, campus_id,
       posted_at
     ) VALUES (
       $1, $2, $3, $4, $5, $6,
       $7, $8, $9, $10,
       $11, $12, $13, $14, $15,
       $16, $17, $18,
       $19, $20,
       $21, $22, $23, $24,
       $25, $26, $27,
       -- $31 (campus) may be null, and null means "the school's default":
       -- that is what a school with one campus sends, because the form never
       -- asked. 0032 fills it in and 0030 refuses one belonging to another
       -- school, so neither is this query's business.
       $28, $29, $30, $31,
       CASE WHEN $12 = 'posted'::job_posting_status THEN now() END
     ) RETURNING *`,
    [
      input.schoolId,          // $1
      input.createdById,       // $2
      p.title,                 // $3
      p.roleFamily,            // $4
      p.subjects,              // $5
      p.specialisms,           // $6
      p.division,              // $7
      p.gradeLevels,           // $8
      p.curriculumRequired,    // $9
      p.employmentType,        // $10
      p.academicYear,          // $11
      p.status,                // $12
      p.likelihood,            // $13
      p.applyByDate,           // $14
      p.startDate,             // $15
      p.contractLengthYears,   // $16
      p.openingsAvailable,     // $17
      p.minYearsExperience,    // $18
      p.excludedNationalities, // $19
      p.coverLetterRequired,   // $20
      p.salaryMinUsd,          // $21
      p.salaryMaxUsd,          // $22
      p.salaryNetMinUsd,       // $23
      p.salaryNetMaxUsd,       // $24
      p.housing,               // $25
      p.housingStipendUsd,     // $26
      p.dependentTuitionCovered, // $27
      p.alternateTitles,       // $28
      p.rankingCriteria,       // $29
      input.aiRankingEnabled,  // $30
      p.campusId,              // $31
    ],
  );
}

/* ------------------------------------------------- what the dashboard reads */

export type PostingWithPipeline = {
  id: string;
  title: string;
  status: string;
  roleFamily: string;
  applied: number;
  screening: number;
  interview: number;
  offer: number;
  hired: number;
  closed: number;
  owedResponse: number;
};

/**
 * Every role at a school with its pipeline counted, in one query.
 *
 * One query rather than one per posting: a dashboard that fires a query per
 * row is the thing that feels fine on seed data and falls over on a school
 * with forty roles. The counts come from the applications themselves rather
 * than from `application_count`, because that counter is kept by trigger for
 * the posting as a whole and says nothing about where people are.
 */
export async function postingsWithPipeline(schoolId: string): Promise<PostingWithPipeline[]> {
  const rows = await query<{
    id: string;
    title: string;
    status: string;
    role_family: string;
    applied: string;
    screening: string;
    interview: string;
    offer: string;
    hired: string;
    closed: string;
    owed_response: string;
  }>(
    `SELECT p.id, p.title, p.status::text, p.role_family::text,
            count(a.*) FILTER (WHERE a.stage = 'applied')   AS applied,
            count(a.*) FILTER (WHERE a.stage = 'screening') AS screening,
            count(a.*) FILTER (WHERE a.stage = 'interview') AS interview,
            count(a.*) FILTER (WHERE a.stage = 'offer')     AS offer,
            count(a.*) FILTER (WHERE a.stage = 'hired')     AS hired,
            count(a.*) FILTER (WHERE a.stage IN ('rejected','withdrawn')) AS closed,
            count(a.*) FILTER (WHERE a.school_owes_response) AS owed_response
     FROM   job_postings p
     LEFT   JOIN applications a ON a.job_posting_id = p.id
     WHERE  p.school_id = $1 AND p.deleted_at IS NULL
     GROUP  BY p.id, p.title, p.status, p.role_family, p.created_at
     ORDER  BY CASE p.status WHEN 'posted' THEN 0 WHEN 'draft' THEN 1 ELSE 2 END,
               p.created_at DESC`,
    [schoolId],
  );

  const n = (v: string | null) => Number(v ?? 0);
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    status: r.status,
    roleFamily: r.roleFamily,
    applied: n(r.applied),
    screening: n(r.screening),
    interview: n(r.interview),
    offer: n(r.offer),
    hired: n(r.hired),
    closed: n(r.closed),
    owedResponse: n(r.owedResponse),
  }));
}

/* ------------------------------------------------------------- where a role is */

export type PostingLocation = {
  postingId: string;
  campusName: string | null;
  city: string | null;
  country: string | null;
  schoolHasCampuses: boolean;
};

/**
 * Where each of these roles actually is, from `posting_locations` (0030).
 *
 * Asked for a list of postings in one query rather than per row: the open
 * roles screen shows fifty of them, and fifty round trips to learn fifty
 * cities is the kind of thing that only hurts once there are real schools.
 */
export async function locationsOf(postingIds: string[]): Promise<Map<string, PostingLocation>> {
  if (!postingIds.length) return new Map();
  const rows = await query<{
    posting_id: string;
    campus_name: string | null;
    city: string | null;
    country: string | null;
    school_has_campuses: boolean;
  }>(
    `SELECT posting_id, campus_name, city, country, school_has_campuses
     FROM   posting_locations WHERE posting_id = ANY($1)`,
    [postingIds],
  );
  return new Map(rows.map((r) => [r.postingId, r as PostingLocation]));
}

/** Moving a role to another campus. Every rule is in the function (0035). */
export async function setPostingCampus(
  actorSchoolUserId: string,
  postingId: string,
  campusId: string,
): Promise<string> {
  return scalar<string>(`SELECT job_posting_set_campus($1, $2, $3)`, [
    actorSchoolUserId,
    postingId,
    campusId,
  ]);
}

/**
 * The words the product uses for things the database names.
 *
 * Every one of these was written out four or five times, once per screen,
 * and they had already drifted: the same role was "Principal" on one screen
 * and "a principal" on another, and two of the five stage maps stopped at
 * `offer` while the others knew about `hired`. A map copied per file is a
 * map that disagrees with itself the first time somebody adds a value.
 *
 * No `server-only` here on purpose: the client screens need these words as
 * much as the server actions do, and nothing in this file reaches a database.
 */

import type { ApplicationStage, SchoolUserRole } from "./db/schema.ts";

/* ----------------------------------------------------------------- roles */

/** A role as a label: a column heading, a chip, a dropdown option. */
export const ROLE_TITLE: Record<SchoolUserRole, string> = {
  hr: "HR",
  principal: "Principal",
  coordinator: "Coordinator",
};

/**
 * A role inside a sentence — "Ada is now HR", "Bo is now a coordinator".
 *
 * A second form rather than a second copy: "HR" takes no article and the
 * other two do, which is why the label map cannot simply be dropped into
 * prose. The two exist for different jobs and say so.
 */
export function roleInSentence(role: SchoolUserRole | string): string {
  return role === "hr" ? "HR" : `a ${(ROLE_TITLE[role as SchoolUserRole] ?? role).toLowerCase()}`;
}

/* ---------------------------------------------------------------- stages */

/**
 * Every stage, including the three an application ends on. A screen that
 * only draws the four live ones iterates its own list — see `ACTIVE` on the
 * school dashboard — rather than this map, so nothing here has to be left
 * out to keep a legend short.
 */
export const STAGE_LABEL: Record<ApplicationStage, string> = {
  applied: "Applied",
  screening: "Screening",
  interview: "Interview",
  offer: "Offer",
  hired: "Hired",
  rejected: "Not taken forward",
  withdrawn: "Withdrawn",
};

/**
 * The same map, for the callers that hold a plain string — the sample
 * bundle types a stage as `string`, and four screens were each carrying
 * their own `?? stage` fallback for it.
 */
export function stageLabel(stage: string): string {
  return STAGE_LABEL[stage as ApplicationStage] ?? stage;
}

/* ----------------------------------------------------------- permissions */

/** What each permission lets somebody do, in the person's own terms. */
export const PERMISSION_WORD: Record<string, string> = {
  view_salary: "See salary on a posting",
  post_jobs: "Create job postings",
  manage_users: "Administer the team",
  view_documents: "Read candidate documents",
  move_stage: "Move an application along",
  send_feedback: "Send feedback to a candidate",
  manage_billing: "Handle billing",
  edit_ranking_criteria: "Set the ranking criteria",
  edit_school: "Edit the school page",
};

/* ------------------------------------------------------- who somebody is */

/**
 * The line under a name: "Mathematics teacher · 8 years". Composed from the
 * profile, so it is never stale and reads the same for everybody. It replaced
 * the typed headline, which the form stopped asking for in 0024. Null when the
 * profile says neither.
 */
export function profileLine(p: {
  subjects?: string[] | null;
  specialisms?: string[] | null;
  yearsExperience?: number | null;
}): string | null {
  const what = p.subjects?.length
    ? `${p.subjects.slice(0, 2).join(" and ")} teacher`
    : p.specialisms?.slice(0, 2).join(" and ");
  const years = p.yearsExperience
    ? `${p.yearsExperience} year${p.yearsExperience === 1 ? "" : "s"}`
    : null;
  return [what, years].filter(Boolean).join(" · ") || null;
}

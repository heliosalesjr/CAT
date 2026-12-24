import type { Curriculum, EmploymentType, JobPostingStatus, Likelihood, RoleFamily } from "./db/schema.ts";
import { CURRICULA, GRADE_LEVELS } from "./profile-fields.ts";

/**
 * What a school fills in to open a role, described once — the form renders
 * from this and the action parses from it, the same arrangement the candidate
 * profile uses and for the same reason.
 *
 * Deliberately not here: screening questions. They are a list of objects with
 * their own types, and a repeater UI for them is a feature of its own rather
 * than a field on this form. The column keeps its empty-array default.
 *
 * No "server-only": the client renders from this file.
 */

export type PostingProblem = { field: string; message: string };

export const ROLE_FAMILIES: { value: RoleFamily; label: string; blurb: string }[] = [
  {
    value: "teacher",
    label: "Classroom teaching",
    blurb: "Matched on subjects, curricula and grade levels.",
  },
  {
    value: "administrator",
    label: "Leadership",
    blurb: "Coordinator, head of department, head of school. Leadership years weigh heavily.",
  },
  {
    value: "support_staff",
    label: "Student support or specialist",
    blurb: "Counselling, learning support, library, nursing, admissions. Matched on specialism.",
  },
];

export const EMPLOYMENT_TYPES: { value: EmploymentType; label: string }[] = [
  { value: "full_time", label: "Full time" },
  { value: "part_time", label: "Part time" },
  { value: "substitute", label: "Substitute" },
];

export const LIKELIHOODS: { value: Likelihood; label: string; blurb: string }[] = [
  { value: "definite", label: "Definite", blurb: "The post exists and is funded." },
  { value: "probable", label: "Probable", blurb: "Expected, not yet confirmed." },
  { value: "possible", label: "Possible", blurb: "Depends on enrolment or a resignation." },
];

/** 0035's enum. A stipend is not "no housing", which is what it used to be. */
export const HOUSING = [
  { value: "provided", label: "The school houses you", blurb: "An apartment or house, arranged and paid for." },
  { value: "stipend", label: "A housing allowance", blurb: "You find your own; the school pays towards it." },
  { value: "none", label: "No housing", blurb: "Neither, and the salary stands alone." },
] as const;

export const DIVISIONS = [
  { value: "early_years", label: "Early years" },
  { value: "elementary", label: "Elementary" },
  { value: "middle", label: "Middle" },
  { value: "high", label: "High" },
  { value: "school_wide", label: "School-wide" },
] as const;

export { CURRICULA, GRADE_LEVELS };

/**
 * Position is priority, and the weights come from position alone:
 *
 *   w(i) = (N - i + 1) / (N(N+1)/2)
 *
 * Five criteria give 33/27/20/13/7; three give 50/33/17. The form shows these
 * live as the recruiter reorders, because a list of five where the first is
 * worth five times the last is not obvious from looking at it.
 */
export function criterionWeights(count: number): number[] {
  const denominator = (count * (count + 1)) / 2;
  return Array.from({ length: count }, (_, i) =>
    Math.round(((count - i) / denominator) * 100),
  );
}

export const MIN_CRITERIA = 3;
export const MAX_CRITERIA = 5;

/* ------------------------------------------------------------------ parsing */

export type PostingInput = {
  title: string;
  roleFamily: RoleFamily;
  subjects: string[];
  specialisms: string[];
  division: string | null;
  gradeLevels: string[];
  curriculumRequired: Curriculum[];
  employmentType: EmploymentType;
  academicYear: string | null;
  likelihood: Likelihood;
  applyByDate: string | null;
  startDate: string | null;
  contractLengthYears: number | null;
  openingsAvailable: number;
  minYearsExperience: number;
  excludedNationalities: string[];
  coverLetterRequired: boolean;
  salaryMinUsd: number | null;
  salaryMaxUsd: number | null;
  dependentTuitionCovered: number;
  rankingCriteria: string[];
  /** Names for one role, so the other one finds it. `title` is the one shown. */
  alternateTitles: string[];
  housing: "none" | "provided" | "stipend";
  housingStipendUsd: number | null;
  /** Take-home, which is what a teacher compares; the pair above is gross. */
  salaryNetMinUsd: number | null;
  salaryNetMaxUsd: number | null;
  status: JobPostingStatus;
  /**
   * Which campus the role is at. Null means the school's default, which is
   * what a school with one campus always sends — the form does not ask them.
   * That the campus belongs to this school is the database's to check (0030),
   * not this parser's: it would need a query to know.
   */
  campusId: string | null;
};

/**
 * A saved role, as the form wants it back: plain strings and numbers, so it
 * crosses from the server page to the client form without a Date in sight.
 */
export type PostingDraft = {
  title: string;
  alternateTitles: string[];
  roleFamily: RoleFamily;
  subjects: string[];
  specialisms: string[];
  campusId: string | null;
  division: string | null;
  academicYear: string | null;
  gradeLevels: string[];
  curriculumRequired: string[];
  employmentType: EmploymentType;
  likelihood: Likelihood;
  applyByDate: string | null;
  startDate: string | null;
  openingsAvailable: number;
  contractLengthYears: number | null;
  minYearsExperience: number;
  excludedNationalities: string[];
  coverLetterRequired: boolean;
  salaryMinUsd: number | null;
  salaryMaxUsd: number | null;
  salaryNetMinUsd: number | null;
  salaryNetMaxUsd: number | null;
  housing: "none" | "provided" | "stipend";
  housingStipendUsd: number | null;
  dependentTuitionCovered: number;
  rankingCriteria: string[];
  aiRankingEnabled: boolean;
};

/* ------------------------------------------------------------- how far along */

/** The fields progress reads: a saved role, whichever shape carries them. */
export type DraftFields = {
  roleFamily: string;
  subjects: string[];
  specialisms: string[];
  rankingCriteria: string[];
  gradeLevels: string[];
  curriculumRequired: string[];
  division: string | null;
  academicYear: string | null;
  applyByDate: string | null;
  startDate: string | null;
  contractLengthYears: number | null;
  salaryMinUsd: number | null;
  salaryMaxUsd: number | null;
  salaryNetMinUsd: number | null;
  salaryNetMaxUsd: number | null;
};

export type DraftProgress = {
  /** 0–100. */
  percent: number;
  /** What is still empty, heaviest first, in the words the form uses. */
  missing: string[];
  /** What stops it being published: the strict rules in `parsePostingForm`. */
  blocking: string[];
};

/**
 * How much of a draft is written, and what stops it going live.
 *
 * Two different questions. `blocking` is the publish rules, the same ones
 * `parsePostingForm` applies when somebody presses Publish: a teaching role
 * needs a subject, a support role a specialism, and every role three to five
 * ranking criteria. `percent` is how much a candidate will have to go on.
 *
 * A draft can be saved with only a title (0038), so the title and the kind of
 * post are the floor (two points) and everything else is earned. The salary
 * range counts double because it is what a candidate filters on first. Housing,
 * tuition, openings and minimum experience are not counted: their empty value
 * is a real answer ("none", 0), so an untouched one is not a gap.
 */
export function draftProgress(d: DraftFields): DraftProgress {
  const needsSubject = d.roleFamily === "teacher" || d.roleFamily === "support_staff";
  const hasSubject =
    d.roleFamily === "support_staff"
      ? d.specialisms.length > 0 || d.subjects.length > 0
      : d.subjects.length > 0;
  const subjectLabel = d.roleFamily === "support_staff" ? "A specialism" : "A subject";
  const criteriaOk = d.rankingCriteria.length >= MIN_CRITERIA;

  const items: { label: string; weight: number; done: boolean }[] = [
    ...(needsSubject ? [{ label: subjectLabel, weight: 2, done: hasSubject }] : []),
    { label: "Ranking criteria", weight: 2, done: criteriaOk },
    { label: "Salary range", weight: 2, done: d.salaryMinUsd != null || d.salaryMaxUsd != null },
    { label: "Applications close", weight: 1, done: !!d.applyByDate },
    { label: "Start date", weight: 1, done: !!d.startDate },
    { label: "Curricula", weight: 1, done: d.curriculumRequired.length > 0 },
    { label: "Grade levels", weight: 1, done: d.gradeLevels.length > 0 },
    { label: "Contract length", weight: 1, done: d.contractLengthYears != null },
    { label: "Take-home pay", weight: 1, done: d.salaryNetMinUsd != null || d.salaryNetMaxUsd != null },
    { label: "Academic year", weight: 1, done: !!d.academicYear },
    { label: "Division", weight: 1, done: !!d.division },
  ];
  const FLOOR = 2;
  const total = FLOOR + items.reduce((n, i) => n + i.weight, 0);
  const got = FLOOR + items.filter((i) => i.done).reduce((n, i) => n + i.weight, 0);
  return {
    percent: Math.round((got / total) * 100),
    missing: items.filter((i) => !i.done).map((i) => i.label),
    blocking: [
      ...(needsSubject && !hasSubject ? [subjectLabel.toLowerCase()] : []),
      ...(!criteriaOk ? ["three or more ranking criteria"] : []),
    ],
  };
}

export type ParsedPosting =
  | { ok: true; input: PostingInput }
  | { ok: false; problems: PostingProblem[] };

const ROLE_FAMILY_VALUES = new Set(ROLE_FAMILIES.map((r) => r.value as string));
const EMPLOYMENT_VALUES = new Set(EMPLOYMENT_TYPES.map((e) => e.value as string));
const LIKELIHOOD_VALUES = new Set(LIKELIHOODS.map((l) => l.value as string));
const DIVISION_VALUES = new Set(DIVISIONS.map((d) => d.value as string));
const CURRICULUM_VALUES = new Set(CURRICULA.map((c) => c.value as string));
const GRADE_VALUES = new Set(GRADE_LEVELS.map((g) => g.value as string));

/**
 * Shape only. The catalog of subjects and the catalog of criteria are the
 * database's to police — 0017 and 0004 both refuse an unknown value — and
 * re-listing either here would be a second copy to drift.
 */
export function parsePostingForm(form: FormData): ParsedPosting {
  const problems: PostingProblem[] = [];
  const str = (name: string) => String(form.get(name) ?? "").trim();
  const list = (name: string) =>
    [...new Set(form.getAll(name).filter((v): v is string => typeof v === "string" && v !== ""))];

  // Publishing is the strict path; saving a draft asks for a title and for
  // everything written to be well formed, and nothing else. A draft is allowed
  // to be unfinished — that is what it is for (0038).
  const publishing = str("status") === "posted";

  const title = str("title");
  if (!title) problems.push({ field: "title", message: "is required" });
  if (title.length > 200) problems.push({ field: "title", message: "is too long" });

  const roleFamily = str("roleFamily");
  if (!ROLE_FAMILY_VALUES.has(roleFamily)) {
    problems.push({ field: "roleFamily", message: "pick what kind of post this is" });
  }

  const whole = (name: string, label: string, min: number, fallback: number | null) => {
    const raw = str(name);
    if (!raw) return fallback;
    const n = Number(raw);
    if (!Number.isInteger(n) || n < min) {
      problems.push({ field: name, message: `${label} must be a whole number, ${min} or more` });
      return fallback;
    }
    return n;
  };

  const date = (name: string) => {
    const raw = str(name);
    if (!raw) return null;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(raw) || Number.isNaN(Date.parse(raw))) {
      problems.push({ field: name, message: "is not a date" });
      return null;
    }
    return raw;
  };

  const applyByDate = date("applyByDate");
  const startDate = date("startDate");
  if (applyByDate && startDate && applyByDate > startDate) {
    problems.push({
      field: "applyByDate",
      message: "closes after the role starts — candidates could apply to a post already filled",
    });
  }

  const salaryMinUsd = whole("salaryMinUsd", "The salary floor", 0, null);
  const salaryMaxUsd = whole("salaryMaxUsd", "The salary ceiling", 0, null);
  if (salaryMinUsd !== null && salaryMaxUsd !== null && salaryMaxUsd < salaryMinUsd) {
    problems.push({ field: "salaryMaxUsd", message: "is below the figure you start at" });
  }

  const campusId = str("campusId") || null;

  // Names for one role. The displayed title is excluded so a posting cannot
  // list itself twice, and a blank row somebody added and left is dropped.
  const alternateTitles = [
    ...new Set(
      form
        .getAll("alternateTitles")
        .filter((v): v is string => typeof v === "string")
        .map((v) => v.trim())
        .filter((v) => v !== "" && v.toLowerCase() !== title.toLowerCase()),
    ),
  ];
  if (alternateTitles.some((t) => t.length > 200)) {
    problems.push({ field: "alternateTitles", message: "one of these is too long" });
  }

  const housingRaw = str("housing") || "none";
  const housing = (["none", "provided", "stipend"] as const).includes(
    housingRaw as "none" | "provided" | "stipend",
  )
    ? (housingRaw as "none" | "provided" | "stipend")
    : "none";
  // The amount only exists for the answer it belongs to: the database has the
  // same CHECK, and leaving a stale figure behind a changed answer is how a
  // posting ends up promising money nobody meant to offer.
  const housingStipendUsd = housing === "stipend"
    ? whole("housingStipendUsd", "The housing allowance", 0, null)
    : null;
  if (housing === "stipend" && housingStipendUsd === null && str("housingStipendUsd")) {
    // whole() already named the problem.
  }

  const salaryNetMinUsd = whole("salaryNetMinUsd", "The take-home floor", 0, null);
  const salaryNetMaxUsd = whole("salaryNetMaxUsd", "The take-home ceiling", 0, null);
  if (salaryNetMinUsd !== null && salaryNetMaxUsd !== null && salaryNetMaxUsd < salaryNetMinUsd) {
    problems.push({ field: "salaryNetMaxUsd", message: "is below the figure you start at" });
  }

  const rankingCriteria = list("rankingCriteria");
  if (rankingCriteria.length > MAX_CRITERIA) {
    problems.push({
      field: "rankingCriteria",
      message: `pick at most ${MAX_CRITERIA}`,
    });
  } else if (publishing && rankingCriteria.length < MIN_CRITERIA) {
    problems.push({
      field: "rankingCriteria",
      message: `pick between ${MIN_CRITERIA} and ${MAX_CRITERIA} to publish, in the order that matters to you`,
    });
  }

  const subjects = list("subjects");
  const specialisms = list("specialisms");
  if (publishing && roleFamily === "support_staff" && !specialisms.length && !subjects.length) {
    problems.push({
      field: "specialisms",
      message: "a student-support role needs a specialism, or nobody can be matched to it",
    });
  }
  if (publishing && roleFamily === "teacher" && !subjects.length) {
    problems.push({ field: "subjects", message: "a teaching role needs at least one subject" });
  }

  const division = str("division");
  if (division && !DIVISION_VALUES.has(division)) {
    problems.push({ field: "division", message: "is not a division" });
  }

  const curriculumRequired = list("curriculumRequired");
  for (const c of curriculumRequired) {
    if (!CURRICULUM_VALUES.has(c)) {
      problems.push({ field: "curriculumRequired", message: `unknown curriculum: ${c}` });
    }
  }
  const gradeLevels = list("gradeLevels");
  for (const g of gradeLevels) {
    if (!GRADE_VALUES.has(g)) {
      problems.push({ field: "gradeLevels", message: `unknown grade level: ${g}` });
    }
  }

  const employmentType = str("employmentType") || "full_time";
  if (!EMPLOYMENT_VALUES.has(employmentType)) {
    problems.push({ field: "employmentType", message: "is not an employment type" });
  }
  const likelihood = str("likelihood") || "definite";
  if (!LIKELIHOOD_VALUES.has(likelihood)) {
    problems.push({ field: "likelihood", message: "is not a likelihood" });
  }

  const status = publishing ? "posted" : "draft";
  const openingsAvailable = whole("openingsAvailable", "Openings", 1, 1) ?? 1;
  const minYearsExperience = whole("minYearsExperience", "Minimum experience", 0, 0) ?? 0;
  const contractLengthYears = whole("contractLengthYears", "The contract length", 1, null);
  const dependentTuitionCovered = whole("dependentTuitionCovered", "Tuition covered", 0, 0) ?? 0;

  if (problems.length) return { ok: false, problems };

  return {
    ok: true,
    input: {
      title,
      roleFamily: roleFamily as RoleFamily,
      subjects,
      specialisms,
      division: division || null,
      gradeLevels,
      curriculumRequired: curriculumRequired as Curriculum[],
      employmentType: employmentType as EmploymentType,
      academicYear: str("academicYear") || null,
      likelihood: likelihood as Likelihood,
      applyByDate,
      startDate,
      contractLengthYears,
      openingsAvailable,
      minYearsExperience,
      // One text box, "separate with commas": each comma is a nationality.
      // getAll() alone returned the whole string as a single entry.
      excludedNationalities: [
        ...new Set(
          form
            .getAll("excludedNationalities")
            .filter((v): v is string => typeof v === "string")
            .flatMap((v) => v.split(","))
            .map((v) => v.trim())
            .filter(Boolean),
        ),
      ],
      coverLetterRequired: form.get("coverLetterRequired") === "on",
      salaryMinUsd,
      salaryMaxUsd,
      alternateTitles,
      housing,
      housingStipendUsd,
      salaryNetMinUsd,
      salaryNetMaxUsd,
      dependentTuitionCovered,
      rankingCriteria,
      status: status as JobPostingStatus,
      campusId,
    },
  };
}

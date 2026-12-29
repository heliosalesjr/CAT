import { COUNTRY_CHOICES } from "./countries.ts";
import type { CandidateDegree, CandidatePatch } from "./db/candidates.ts";
import type { RoleFamily } from "./db/schema.ts";

/**
 * What a candidate may edit, described once.
 *
 * The form renders from this and the server action parses from it, which is
 * the only way the two stay in step: a field added to the screen and not to
 * the parser would silently fail to save, and a field parsed but not rendered
 * is dead code nobody notices. It is the same reason completeness is one
 * breakdown read by both the screen and the ranking.
 *
 * No "server-only" here — the client renders from this file too. It holds no
 * secrets and reaches no database.
 */

export type FieldKind =
  /** One line of text. */
  | "text"
  /** Several lines of it. */
  | "longtext"
  /** A web address, checked against the host the field names. */
  | "url"
  /** A whole number. */
  | "number"
  /** Money, whole USD. */
  | "money"
  /** A calendar date, 'YYYY-MM-DD'. */
  | "date"
  /** Yes or no. */
  | "bool"
  /** Free list — the person types their own values. */
  | "tags"
  /** A list chosen from the country list. */
  | "countries"
  /** A list chosen from the catalog in 0017. */
  | "subjects"
  | "specialisms"
  /** A list chosen from a database enum. */
  | "curricula"
  | "grades"
  | "continents"
  /** One value from a database enum. */
  | "degree"
  /** One value from the field's own `choices`. */
  | "select"
  /**
   * The email of another candidate's account, which the save resolves to
   * `partner_candidate_id`. A second field whose name is not a column, and
   * for a reason as good as the first: what the person types is not what the
   * column holds, and turning one into the other needs the database, which
   * the parser does not have.
   */
  | "partner"
  /**
   * Every degree held, highest first. The one field here that is not a
   * column: 0023 made it a table, so the parser returns it beside the patch
   * the way role families are returned, and `setDegrees` writes it.
   */
  | "degrees";

export type ProfileField = {
  /**
   * camelCase, and must be in `EDITABLE` in db/candidates.ts — except
   * `degrees`, which is a table rather than a column and is saved by its own
   * call. Nothing else may be added to that exception without a reason as
   * good: the rule is what keeps a rendered field from silently not saving.
   */
  name: keyof CandidatePatch | "degrees" | "partnerEmail";
  label: string;
  kind: FieldKind;
  hint?: string;
  max?: number;
  /** For `url`: the only host this field accepts, subdomains included. */
  host?: string;
  /** For `select`: the values the column accepts, in the order to show them. */
  choices?: readonly { value: string; label: string }[];
  /**
   * Answerable, but not asked for. An optional field is left out of the
   * section's count and is never marked "not answered", because a counter
   * that can never reach its total is a counter nobody believes. It is not
   * the same as unimportant: it still saves, and it still shows.
   */
  optional?: true;
  /**
   * Asked only when another field holds this answer. The form stops
   * rendering it and stops counting it; the parser clears it, so what the
   * screen stopped asking is not still stored from last time.
   */
  shownWhen?: { field: string; is: boolean };
};

export type ProfileSection = {
  id: string;
  title: string;
  blurb: string;
  fields: ProfileField[];
};

/**
 * 0025's enum. Six, because Antarctica has no schools — and the question is
 * now continents rather than the free text that produced "Brazil", "USA" and
 * "Any region" in the same column as "East Asia".
 */
export const CONTINENTS = [
  { value: "Africa", label: "Africa" },
  { value: "Asia", label: "Asia" },
  { value: "Europe", label: "Europe" },
  { value: "North America", label: "North America" },
  { value: "South America", label: "South America" },
  { value: "Oceania", label: "Oceania" },
] as const;

/** 0024's enum. "Prefer not to say" is an answer, not an absence. */
export const GENDERS = [
  { value: "woman", label: "Woman" },
  { value: "man", label: "Man" },
  { value: "non_binary", label: "Non-binary" },
  { value: "prefer_not_to_say", label: "Prefer not to say" },
] as const;

/**
 * The sections and the copy come from the mockup this replaces — they were
 * written with the co-founder and say things no schema can: that work permits
 * turn on nationality, that leadership years are weighed above classroom
 * years for coordinator posts, that a salary expectation is never shown to a
 * school as a number.
 */
export const PROFILE_SECTIONS: ProfileSection[] = [
  {
    id: "you",
    title: "You",
    blurb: "What a school sees first, and how they reach you.",
    fields: [
      { name: "firstName", label: "First name", kind: "text", max: 80 },
      { name: "lastName", label: "Last name", kind: "text", max: 80 },
      {
        name: "shortBio",
        label: "Short bio",
        kind: "longtext",
        max: 1200,
        hint: "A few sentences in your own words: what you teach or lead, how you work, and what you are looking for next. This is what a school reads once your name is in front of them.",
      },
      {
        name: "dateOfBirth",
        label: "Date of birth",
        kind: "date",
        hint: "Asked because several countries in this market cap the age a work permit can be issued at. It is never shown to a school alongside your application.",
      },
      {
        name: "gender",
        label: "Gender",
        kind: "select",
        choices: GENDERS,
        hint: "Schools report on staff composition and some housing is assigned on it. Answering is up to you, and it is not part of what a school sees when choosing a shortlist.",
      },
      {
        name: "holdsTeachingCertificate",
        label: "I hold a teaching certificate",
        kind: "bool",
        hint: "Add the certificate itself under Documents below — a school checks the document, not the tick. It counts towards your profile only if you are looking for a classroom post.",
      },
      {
        name: "nationality",
        label: "Nationality",
        kind: "select",
        choices: COUNTRY_CHOICES,
        hint: "Work permits turn on this. Some postings exclude nationalities for permit reasons, and you are told before you apply.",
      },
      {
        name: "nationalities",
        label: "All passports held",
        kind: "countries",
        hint: "A second passport often changes which countries can hire you.",
      },
      { name: "languages", label: "Languages", kind: "tags" },
      {
        name: "linkedinUrl",
        label: "LinkedIn",
        kind: "url",
        host: "linkedin.com",
        max: 300,
        optional: true,
        hint: "Your profile page — linkedin.com/in/your-name. Leave it empty if you do not use LinkedIn; nothing here asks for it.",
      },
      {
        name: "personalWebsiteUrl",
        label: "Personal website",
        kind: "url",
        max: 300,
        optional: true,
        hint: "A portfolio, a classroom blog, anything you would want read.",
      },
    ],
  },
  {
    id: "where",
    title: "Where you are, where you'd go",
    blurb: "Regional experience is one of the ten ranking criteria.",
    fields: [
      { name: "currentSchool", label: "Current school", kind: "text", max: 200 },
      { name: "currentCity", label: "City", kind: "text", max: 100 },
      { name: "currentCountry", label: "Country", kind: "select", choices: COUNTRY_CHOICES },
      { name: "currentSchoolStartedOn", label: "There since", kind: "date" },
      {
        name: "currentSchoolEndsOn",
        label: "Contract ends",
        kind: "date",
        hint: "What your contract says, which is not always the date you put above as available from — a school reads the two together.",
      },
      {
        name: "regionsWorked",
        label: "Continents you have worked in",
        kind: "continents",
        hint: "One of the ten ranking criteria compares this against where the school is.",
      },
      {
        name: "preferredRegions",
        label: "Continents you would move to",
        kind: "continents",
        hint: "Ticking all six is the same as saying anywhere.",
      },
    ],
  },
  {
    id: "teaching",
    title: "What you do",
    blurb:
      "The single biggest factor in whether a school's ranking puts you near the top. Leadership and student-support jobs are read from the same fields.",
    fields: [
      {
        name: "subjects",
        label: "Subjects you teach",
        kind: "subjects",
        hint: "Chosen from one list so that a Mathematics posting finds you — a school typing “Maths” and you typing “Mathematics” would never match.",
      },
      {
        name: "specialisms",
        label: "Specialism, if your work is not a taught subject",
        kind: "specialisms",
        hint: "Counselling, learning support, library, nursing, admissions. Leave empty if you teach a subject.",
      },
      {
        name: "curriculumExperience",
        label: "Curricula",
        kind: "curricula",
        hint: "Schools filter hard on this, including for jobs outside the classroom — a counsellor at an IB school is expected to know the programme.",
      },
      { name: "gradeLevels", label: "Grade levels", kind: "grades" },
      { name: "yearsExperience", label: "Years in the profession", kind: "number" },
      { name: "yearsInSubject", label: "Years in your specialism", kind: "number" },
      {
        name: "leadershipYears",
        label: "Years leading a team",
        kind: "number",
        hint: "Coordination or department-head time. Counted separately because coordinator jobs weigh it above classroom years.",
      },
      { name: "coachingCapable", label: "I can coach or run an activity", kind: "bool" },
      {
        name: "coachingActivities",
        label: "Coaching and activities",
        kind: "tags",
        shownWhen: { field: "coachingCapable", is: true },
      },
    ],
  },
  {
    id: "quals",
    title: "Qualifications",
    blurb: "Backed by the documents below. Both have to agree.",
    fields: [
      {
        name: "degrees",
        label: "Degrees",
        kind: "degrees",
        hint: "All of them, highest first. A school ranks on the highest one, "
            + "and reads the rest.",
      },
    ],
  },
  {
    id: "package",
    title: "Package and family",
    blurb: "Never shown to schools as a number. It filters which jobs reach you.",
    fields: [
      { name: "salaryExpectationMinUsd", label: "Salary expectation, from", kind: "money" },
      { name: "salaryExpectationMaxUsd", label: "to", kind: "money" },
      {
        name: "partnerRelocating",
        label: "A partner moving with me",
        kind: "bool",
      },
      {
        name: "partnerEmail",
        label: "Your partner's Class Act Talent account",
        kind: "partner",
        max: 320,
        optional: true,
        shownWhen: { field: "partnerRelocating", is: true },
        hint: "If they are looking too, the address they signed up with. Schools hiring couples see the two applications together — it is one of the few things that moves a package.",
      },
      {
        name: "children",
        label: "Children moving with you",
        kind: "number",
        hint: "Decides whether a package covering two tuitions is viable for you. Counted apart from a partner, because the two cost a school different things.",
      },
      { name: "availableFrom", label: "Available from", kind: "date" },
      { name: "firstTimeInternational", label: "This would be my first post abroad", kind: "bool" },
    ],
  },
];

export const ALL_FIELDS: ProfileField[] = PROFILE_SECTIONS.flatMap((s) => s.fields);

/** Enum options the form offers. Values are what the columns accept. */
export const DEGREES = [
  { value: "bachelors", label: "Bachelor's" },
  { value: "masters", label: "Master's" },
  { value: "doctorate", label: "Doctorate" },
] as const;

export const CURRICULA = [
  { value: "IB_PYP", label: "IB PYP" },
  { value: "IB_MYP", label: "IB MYP" },
  { value: "IB_DP", label: "IB DP" },
  { value: "IB_CP", label: "IB CP" },
  { value: "Cambridge_IGCSE", label: "Cambridge IGCSE" },
  { value: "Cambridge_A_Level", label: "Cambridge A Level" },
  { value: "AP", label: "AP" },
  { value: "US_Common_Core", label: "US Common Core" },
  { value: "British_National", label: "British National" },
  { value: "Australian", label: "Australian" },
] as const;

export const GRADE_LEVELS = [
  { value: "early_years", label: "Early years" },
  { value: "elementary", label: "Elementary" },
  { value: "middle", label: "Middle" },
  { value: "high", label: "High" },
] as const;

export const ROLE_FAMILY_LABELS: Record<RoleFamily, string> = {
  teacher: "Classroom teaching",
  administrator: "Leadership",
  support_staff: "Student support and specialist jobs",
};

/* ------------------------------------------------------------------ parsing */

export type FieldProblem = { field: string; message: string };

/**
 * What the save action answers. Declared here rather than in the action so
 * that the client component does not have to import a "use server" module to
 * know the shape of its own form state.
 */
export type ProfileSaveState =
  | { status: "saved"; completeness: number; at: number }
  | { status: "invalid"; problems: FieldProblem[] }
  | { status: "error"; message: string }
  | null;

export type ParsedProfile = {
  patch: CandidatePatch;
  families: RoleFamily[] | null;
  /**
   * The address typed into the partner field, for the save to resolve into
   * `partner_candidate_id`. Null when this submission did not carry it;
   * empty string when it was cleared, which unlinks.
   */
  partnerEmail: string | null;
  /** Null when this submission did not carry the list, so it stands. */
  degrees: CandidateDegree[] | null;
  problems: FieldProblem[];
};

/** One row of the editor, as the browser holds it: both halves are strings. */
export type DegreeEntry = { level: string; field: string };

/** Highest first. The enum's order is the catalog's order, so this is it. */
const DEGREE_RANK = new Map(DEGREES.map((d, i) => [d.value as string, i]));

export const byDegreeRank = (a: DegreeEntry, b: DegreeEntry) =>
  (DEGREE_RANK.get(b.level) ?? -1) - (DEGREE_RANK.get(a.level) ?? -1);

const CURRICULUM_VALUES = new Set(CURRICULA.map((c) => c.value as string));
const GRADE_VALUES = new Set(GRADE_LEVELS.map((g) => g.value as string));
const CONTINENT_VALUES = new Set(CONTINENTS.map((c) => c.value as string));
const DEGREE_VALUES = new Set(DEGREES.map((d) => d.value as string));
const FAMILY_VALUES = new Set<string>(["teacher", "administrator", "support_staff"]);

/**
 * Form values into a patch the data layer will accept.
 *
 * Only the keys the form actually sent are included, so saving one section
 * cannot blank out another — which matters because this profile is filled in
 * over many sittings and half of it is empty most of the time.
 *
 * Catalog values are NOT validated here. `practice_catalog` is the authority
 * and the trigger in 0017 refuses anything outside it; re-listing the
 * vocabulary in TypeScript would be a second copy to drift. What this does
 * check is the shape: a number that is a number, a date that is a date, an
 * enum value that the column will accept.
 */
export function parseProfileForm(form: FormData): ParsedProfile {
  const patch: Record<string, unknown> = {};
  const problems: FieldProblem[] = [];

  for (const f of ALL_FIELDS) {
    const name = f.name as string;
    // `sent` marks which fields this submission is responsible for. A checkbox
    // that is off sends nothing, so the form posts a companion marker.
    const present = form.has(name) || form.has(`${name}__sent`);
    if (!present) continue;

    const raw = form.get(name);
    const str = typeof raw === "string" ? raw.trim() : "";

    switch (f.kind) {
      case "text":
      case "longtext": {
        if (f.max && str.length > f.max) {
          problems.push({ field: name, message: `is longer than ${f.max} characters` });
          break;
        }
        patch[name] = str || null;
        break;
      }
      case "url": {
        if (!str) {
          patch[name] = null;
          break;
        }
        if (f.max && str.length > f.max) {
          problems.push({ field: name, message: `is longer than ${f.max} characters` });
          break;
        }
        const url = profileUrl(str, f.host);
        if (!url) {
          problems.push({
            field: name,
            message: f.host === "linkedin.com"
              ? "should be the address of your LinkedIn profile, like linkedin.com/in/your-name"
              : f.host
                ? `should be an address at ${f.host}`
                : "is not a web address",
          });
          break;
        }
        patch[name] = url;
        break;
      }
      case "number":
      case "money": {
        if (!str) {
          patch[name] = null;
          break;
        }
        const n = Number(str);
        if (!Number.isInteger(n) || n < 0) {
          problems.push({ field: name, message: "must be a whole number, zero or more" });
          break;
        }
        patch[name] = n;
        break;
      }
      case "date": {
        if (!str) {
          patch[name] = null;
          break;
        }
        if (!/^\d{4}-\d{2}-\d{2}$/.test(str) || Number.isNaN(Date.parse(str))) {
          problems.push({ field: name, message: "is not a date" });
          break;
        }
        patch[name] = str;
        break;
      }
      case "bool": {
        patch[name] = form.get(name) === "on" || form.get(name) === "true";
        break;
      }
      case "countries":
      case "tags": {
        patch[name] = splitTags(form.getAll(name));
        break;
      }
      case "subjects":
      case "specialisms": {
        patch[name] = uniqueStrings(form.getAll(name));
        break;
      }
      case "curricula": {
        patch[name] = pickFrom(form.getAll(name), CURRICULUM_VALUES, name, problems);
        break;
      }
      case "grades": {
        patch[name] = pickFrom(form.getAll(name), GRADE_VALUES, name, problems);
        break;
      }
      case "continents": {
        patch[name] = pickFrom(form.getAll(name), CONTINENT_VALUES, name, problems);
        break;
      }
      case "select": {
        if (!str) {
          patch[name] = null;
          break;
        }
        if (!f.choices?.some((c) => c.value === str)) {
          problems.push({ field: name, message: "is not one of the answers offered" });
          break;
        }
        patch[name] = str;
        break;
      }
      // Not a column either: resolved against the database by the save.
      case "partner":
        break;
      case "degree": {
        if (!str) {
          patch[name] = null;
          break;
        }
        if (!DEGREE_VALUES.has(str)) {
          problems.push({ field: name, message: "is not one of the degrees offered" });
          break;
        }
        patch[name] = str;
        break;
      }
      // Not a column, so it writes nothing into the patch — see `degrees`
      // below, which the save applies through setDegrees.
      case "degrees":
        break;
    }
  }

  // What the form stopped asking, the save stops storing. The screen hides
  // the activities when somebody says they do not coach; this is what makes
  // that true of the row as well, rather than leaving last year's answer
  // behind a question nobody is being shown.
  // Undefined means this submission did not carry the question, so nothing
  // is assumed from its absence.
  if (patch.coachingCapable === false) patch.coachingActivities = [];
  // Same rule, same reason: saying no partner is moving unlinks the partner,
  // rather than leaving a link behind a question that is no longer shown.
  if (patch.partnerRelocating === false) patch.partnerCandidateId = null;

  // A date the column would accept and a person would not. The CHECK in 0024
  // only catches a mistyped century, because "eighteen years ago" moves with
  // the calendar and a CHECK constraint cannot.
  if (typeof patch.dateOfBirth === "string") {
    const years = (Date.now() - Date.parse(patch.dateOfBirth)) / 31_557_600_000;
    if (years < 18) {
      problems.push({ field: "dateOfBirth", message: "would make you under eighteen" });
    } else if (years > 100) {
      problems.push({ field: "dateOfBirth", message: "is further back than a working life" });
    }
  }

  // The salary pair is the one cross-field rule, and the database has the
  // same CHECK — this exists so the person is told which field to fix rather
  // than shown a constraint name.
  const min = patch.salaryExpectationMinUsd;
  const max = patch.salaryExpectationMaxUsd;
  if (typeof min === "number" && typeof max === "number" && max < min) {
    problems.push({
      field: "salaryExpectationMaxUsd",
      message: "is below the figure you start at",
    });
  }

  const degrees = form.has("degrees__sent") ? parseDegrees(form, problems) : null;

  const partnerEmail = form.has("partnerEmail")
    ? String(form.get("partnerEmail") ?? "").trim().toLowerCase()
    : null;
  if (partnerEmail && !/^[^@\s]+@[^@\s.]+\.[^@\s]+$/.test(partnerEmail)) {
    problems.push({ field: "partnerEmail", message: "is not an email address" });
  }

  const families = form.has("roleFamilies__sent")
    ? [
        ...new Set(
          form
            .getAll("roleFamilies")
            .filter((v): v is string => typeof v === "string" && FAMILY_VALUES.has(v)),
        ),
      ].map((v) => v as RoleFamily)
    : null;

  if (families && families.length === 0) {
    problems.push({ field: "roleFamilies", message: "pick at least one kind of post" });
  }

  return { patch: patch as CandidatePatch, families, degrees, partnerEmail, problems };
}

/**
 * The list arrives as two parallel arrays, one entry per row of the editor.
 * Parallel rather than one encoded string because a field is free text and
 * would have to be escaped against whatever separator was chosen, and the
 * first person to put a comma in "Education, Policy and Leadership" would
 * find a degree they did not enter.
 *
 * Sorted here as well as in the browser: the order is the enum's, and an
 * order the server does not impose is an order a hand-built POST can break.
 */
function parseDegrees(form: FormData, problems: FieldProblem[]): CandidateDegree[] {
  const levels = form.getAll("degrees__level");
  const fields = form.getAll("degrees__field");
  const rows: DegreeEntry[] = [];

  for (let i = 0; i < levels.length; i++) {
    const level = typeof levels[i] === "string" ? (levels[i] as string).trim() : "";
    const raw = fields[i];
    const field = typeof raw === "string" ? raw.trim() : "";

    // An empty row is somebody who pressed add and changed their mind.
    if (!level && !field) continue;
    if (!level) {
      problems.push({ field: "degrees", message: `— say which degree ${field} is` });
      continue;
    }
    if (!DEGREE_VALUES.has(level)) {
      problems.push({ field: "degrees", message: "is not one of the degrees offered" });
      continue;
    }
    if (field.length > 200) {
      problems.push({ field: "degrees", message: "— a field of study is longer than 200 characters" });
      continue;
    }
    // The same degree in the same field twice is what the unique index in
    // 0023 refuses; saying so here names the row instead of the constraint.
    if (rows.some((r) => r.level === level && r.field.toLowerCase() === field.toLowerCase())) {
      problems.push({ field: "degrees", message: "lists the same degree twice" });
      continue;
    }
    rows.push({ level, field });
  }

  return rows
    .sort(byDegreeRank)
    .map((r) => ({ level: r.level as CandidateDegree["level"], field: r.field || null }));
}

/**
 * A profile address, or nothing.
 *
 * People paste what their browser shows them, which is `linkedin.com/in/me`
 * as often as the full address, so a missing scheme is added rather than
 * refused. What is not guessed at is the host or the shape: a company page,
 * a feed link or the site's front door are all valid URLs and none of them
 * is the person, which is the whole reason the field exists.
 */
function profileUrl(raw: string, host?: string): string | null {
  let url: URL;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;

  const at = url.hostname.toLowerCase().replace(/^www\./, "");
  if (host && at !== host && !at.endsWith(`.${host}`)) return null;

  // `/in/` is a member profile and `/pub/` is the one it replaced. Everything
  // else at this host is a company, a job, a post or the homepage.
  if (host === "linkedin.com" && !/^\/(in|pub)\/[^/]+/.test(url.pathname)) return null;

  const path = url.pathname.replace(/\/+$/, "");
  return `${url.protocol}//${url.hostname}${path}`;
}

function splitTags(values: FormDataEntryValue[]): string[] {
  const out: string[] = [];
  for (const v of values) {
    if (typeof v !== "string") continue;
    // Typed as a list, so both separators people reach for work.
    for (const part of v.split(/[,\n]/)) {
      const t = part.trim();
      if (t && !out.includes(t)) out.push(t);
    }
  }
  return out;
}

function uniqueStrings(values: FormDataEntryValue[]): string[] {
  return [
    ...new Set(values.filter((v): v is string => typeof v === "string" && v.trim() !== "")),
  ];
}

function pickFrom(
  values: FormDataEntryValue[],
  allowed: Set<string>,
  field: string,
  problems: FieldProblem[],
): string[] {
  const out: string[] = [];
  for (const v of values) {
    if (typeof v !== "string" || !v) continue;
    if (!allowed.has(v)) {
      problems.push({ field, message: `has a value this field does not offer: ${v}` });
      continue;
    }
    if (!out.includes(v)) out.push(v);
  }
  return out;
}

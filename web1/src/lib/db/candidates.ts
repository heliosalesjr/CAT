import "server-only";
import { maybeOne, query, scalar, tx, txQuery } from "./client.ts";
import type {
  Camelize,
  CandidatesRow,
  DocumentStatus,
  DocumentType,
  DocumentsWithExpiryRow,
  ReferenceRelationship,
  ReferenceStatus,
  ReferencesWithWaitingRow,
  HighestDegree,
  PracticeKind,
  PracticeOptionsRow,
  RoleFamily,
} from "./schema.ts";

/** The row as the app sees it: camelCase, and nothing renamed by hand. */
export type Candidate = Camelize<CandidatesRow>;

/* The three types below exist because of one quirk of introspection: a VIEW
   reports every column nullable, since Postgres cannot prove otherwise through
   it. These say what the columns behind the views actually guarantee. */

export type PracticeOption = { id: string; kind: PracticeKind; label: string };

export type CandidateDocument = Omit<Camelize<DocumentsWithExpiryRow>, "id" | "type" | "status">
  & { id: string; type: DocumentType; status: DocumentStatus };

export type CandidateReference =
  Omit<Camelize<ReferencesWithWaitingRow>, "id" | "refereeName" | "relationship" | "status">
  & { id: string; refereeName: string; relationship: ReferenceRelationship; status: ReferenceStatus };

export async function candidateById(id: string): Promise<Candidate | null> {
  return maybeOne<CandidatesRow>(
    `SELECT * FROM candidates WHERE id = $1 AND deleted_at IS NULL`,
    [id],
  );
}

export async function candidateByIdentity(authUserId: string): Promise<Candidate | null> {
  return maybeOne<CandidatesRow>(
    `SELECT * FROM candidates WHERE auth_user_id = $1 AND deleted_at IS NULL`,
    [authUserId],
  );
}

/* ------------------------------------------------------ who moves with them */

/**
 * The candidate behind an address, for the partner link in the profile.
 *
 * Deliberately narrow: an id or nothing. The caller is one person saying who
 * their partner is, so it has no business handing back a profile — and the
 * answer it does give already tells them whether an address has an account
 * here, which is a thing to weigh before using this anywhere else.
 */
export async function candidateIdByEmail(email: string): Promise<string | null> {
  const row = await maybeOne<{ id: string }>(
    `SELECT id FROM candidates
     WHERE lower(email) = lower($1) AND deleted_at IS NULL`,
    [email],
  );
  return row?.id ?? null;
}

/** The address a candidate's partner link points at, for the form to show. */
export async function partnerEmailFor(candidateId: string): Promise<string | null> {
  const row = await maybeOne<{ email: string | null }>(
    `SELECT p.email FROM candidates c
     JOIN candidates p ON p.id = c.partner_candidate_id
     WHERE c.id = $1`,
    [candidateId],
  );
  return row?.email ?? null;
}

/* ------------------------------------------------------- what they hold */

/** One line of the list in 0023. `field` is null until they say what it was in. */
export type CandidateDegree = { level: HighestDegree; field: string | null };

/**
 * Highest first, which is the enum's own order — see 0023. The pair on
 * `candidates` is the first row of this, kept there by a trigger, so a caller
 * that only wants the top one should keep reading the column.
 */
export async function degreesFor(candidateId: string): Promise<CandidateDegree[]> {
  const rows = await query<{ level: HighestDegree; field: string | null }>(
    `SELECT level, field FROM candidate_degrees
     WHERE candidate_id = $1 ORDER BY level DESC, created_at, id`,
    [candidateId],
  );
  return rows.map((r) => ({ level: r.level, field: r.field }));
}

/**
 * The form sends the whole list and this replaces it, the same shape as
 * setRoleFamilies and for the same reason: a patch of a list cannot express
 * a removal. One transaction, because the delete and the insert each move
 * `highest_degree` through the trigger and a half-applied change would leave
 * the pair — and so `profile_completeness` — reading a degree that is gone.
 *
 * Rows go in in the order given so that two degrees at the same level keep
 * the order the person put them in; `created_at` and `id` break the tie.
 */
export async function setDegrees(
  candidateId: string,
  degrees: readonly CandidateDegree[],
): Promise<void> {
  await tx(async (c) => {
    await c.query(`DELETE FROM candidate_degrees WHERE candidate_id = $1`, [candidateId]);
    for (const d of degrees) {
      await c.query(
        `INSERT INTO candidate_degrees (candidate_id, level, field) VALUES ($1, $2, $3)`,
        [candidateId, d.level, d.field],
      );
    }
  });
}

/* --------------------------------------------------------- what they want */

export async function roleFamiliesFor(candidateId: string): Promise<RoleFamily[]> {
  const rows = await query<{ role_family: RoleFamily }>(
    `SELECT role_family FROM candidate_role_families
     WHERE candidate_id = $1 ORDER BY role_family`,
    [candidateId],
  );
  return rows.map((r) => r.roleFamily);
}

/**
 * Decision 3 lets a candidate want more than one kind of post, so the form
 * sends the whole set and this replaces it. Inside a transaction because the
 * delete and the insert together move `profile_completeness` — the trigger in
 * 0018 fires on each, and a half-applied change would show a wrong number.
 */
export async function setRoleFamilies(
  candidateId: string,
  families: readonly RoleFamily[],
): Promise<void> {
  await tx(async (c) => {
    await c.query(`DELETE FROM candidate_role_families WHERE candidate_id = $1`, [candidateId]);
    if (families.length) {
      await c.query(
        `INSERT INTO candidate_role_families (candidate_id, role_family)
         SELECT $1, unnest($2::role_family[])`,
        [candidateId, families],
      );
    }
  });
}

/* ----------------------------------------------------------- the form patch */

/**
 * What a candidate may change about themselves, as an explicit allow-list.
 *
 * It is a list and not "every column" on purpose. `profile_completeness` is
 * written by a trigger, the document and reference counters are written by
 * other triggers, `auth_user_id` is identity and `premium_member` is billing.
 * A patch naming any of them is a bug or an attack, and either way the answer
 * is the same: it is not in this array, so it never reaches the SQL.
 */
const EDITABLE = [
  // `headline` is no longer asked for — 0024 replaced the question with
  // `short_bio` — but the column is still written by nothing and read by the
  // pipeline, so it stays editable rather than becoming unreachable.
  "first_name", "last_name", "headline", "avatar_url", "intro_video_url", "linkedin_url",
  "current_school", "current_school_started_on", "current_school_ends_on",
  "current_city", "current_country", "timezone",
  "holds_teaching_certificate",
  "nationality", "nationalities", "languages",
  "short_bio", "date_of_birth", "gender", "personal_website_url",
  "subjects", "specialisms", "grade_levels", "curriculum_experience",
  "regions_worked", "preferred_regions",
  // highest_degree and degree_field are NOT here: 0023 derives both from
  // candidate_degrees, and a direct write would be overwritten by the next
  // change to the list without ever saying so. Go through setDegrees.
  "years_experience", "years_in_subject", "leadership_years",
  "first_time_international", "coaching_capable", "coaching_activities",
  // `dependents` is NOT here: 0024 derives it from the two below, and a
  // direct write would be overwritten by the trigger on the way in.
  "partner_relocating", "children", "partner_candidate_id", "available_from",
  "salary_expectation_min_usd", "salary_expectation_max_usd",
  "profile_visibility", "email",
] as const;

type EditableColumn = (typeof EDITABLE)[number];

/** camelCase in, snake_case out — the same mapping the client does on the way back. */
export type CandidatePatch = Partial<
  Pick<Candidate, Extract<keyof Candidate, SnakeKeysToCamel<EditableColumn>>>
>;

type SnakeKeysToCamel<S extends string> = S extends `${infer H}_${infer T}`
  ? `${H}${Capitalize<SnakeKeysToCamel<T>>}`
  : S;

const snake = (k: string) => k.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);

/**
 * Saves one step of the multi-page form. Only the keys present are touched,
 * so step 2 cannot blank out what step 1 collected — which matters because
 * the row is created half-empty by design and filled across three or four
 * screens.
 *
 * Returns the row as the database left it, completeness recomputed, so the
 * screen shows the number the ranking will use rather than its own guess.
 */
export async function updateCandidate(
  id: string,
  patch: CandidatePatch,
): Promise<Candidate> {
  const allowed = new Set<string>(EDITABLE);
  const sets: string[] = [];
  const params: unknown[] = [id];

  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) continue;
    const column = snake(key);
    if (!allowed.has(column)) {
      throw new Error(`candidate field is not editable: ${key}`);
    }
    params.push(value);
    // The column name is never interpolated from input — it came out of
    // EDITABLE, which is a literal in this file.
    sets.push(`${column} = $${params.length}`);
  }

  if (!sets.length) {
    const current = await candidateById(id);
    if (!current) throw new Error(`no such candidate: ${id}`);
    return current;
  }

  const rows = await query<CandidatesRow>(
    `UPDATE candidates SET ${sets.join(", ")}
     WHERE id = $1 AND deleted_at IS NULL
     RETURNING *`,
    params,
  );
  if (rows.length !== 1) throw new Error(`no such candidate: ${id}`);
  return rows[0];
}

/**
 * Creates the row that step one of signup produces. Everything else is
 * nullable by design, so a profile exists from the first screen and the
 * candidate can come back to it.
 */
export async function createCandidate(input: {
  authUserId: string;
  email: string;
  firstName: string;
  lastName: string;
  timezone: string;
}): Promise<Candidate> {
  return tx(async (c) => {
    const rows = await txQuery<CandidatesRow>(
      c,
      `INSERT INTO candidates (auth_user_id, email, first_name, last_name, timezone)
       VALUES ($1, $2, $3, $4, $5) RETURNING *`,
      [input.authUserId, input.email, input.firstName, input.lastName, input.timezone],
    );
    return rows[0];
  });
}

/* ------------------------------------------------------------ completeness */

export type CompletenessLine = {
  field: string;
  weight: number;
  present: boolean;
  readsInto: string;
};

/**
 * Rule 6's number, itemised. The form reads this rather than counting its own
 * fields, so "a photograph is the gap" is the same arithmetic the ranking
 * uses — they cannot disagree, because there is only one of them.
 */
export async function completenessBreakdown(
  candidateId: string,
): Promise<CompletenessLine[]> {
  const rows = await query<{
    field: string;
    weight: number;
    present: boolean;
    reads_into: string;
  }>(
    `SELECT field, weight, present, reads_into
     FROM   candidate_completeness_breakdown($1)
     ORDER  BY present, weight DESC`,
    [candidateId],
  );
  return rows;
}

/** Whether rule 6 lets this profile be ranked at all, threshold and all. */
export async function isRankable(candidateId: string): Promise<boolean> {
  return scalar<boolean>(`SELECT candidate_is_rankable($1)`, [candidateId]);
}

/** Separate from completeness on purpose — decision 11. Paperwork, 0-100. */
export async function readiness(candidateId: string): Promise<number> {
  return scalar<number>(`SELECT candidate_readiness($1)`, [candidateId]);
}

/* ---------------------------------------------------------------- the picker */

/**
 * What the tags input offers. Reading it from the catalog is what stops
 * "Maths" and "Mathematics" both existing — the trigger in 0017 refuses the
 * write, but a picker that only ever offers catalogued values means nobody
 * meets that error in the first place.
 */
/**
 * What the tags input offers. Reading it from the catalog is what stops
 * "Maths" and "Mathematics" both existing — the trigger in 0017 refuses the
 * write, but a picker that only ever offers catalogued values means nobody
 * meets that error in the first place.
 *
 * The return type is written out rather than taken from the generated row.
 * Postgres reports every column of a VIEW as nullable because it cannot prove
 * otherwise through one, so `PracticeOptionsRow` has `id: string | null` while
 * the column behind it is a primary key. Narrowing it here, once, with the
 * reason stated, beats a `?? ""` at every call site.
 */
export async function practiceOptions(kind?: PracticeKind): Promise<PracticeOption[]> {
  const rows = kind
    ? await query<PracticeOptionsRow>(`SELECT * FROM practice_options WHERE kind = $1`, [kind])
    : await query<PracticeOptionsRow>(`SELECT * FROM practice_options`);
  return rows as PracticeOption[];
}

/* --------------------------------------------------------- the two panels */

/**
 * Read through the views, not the tables: `daysUntilExpiry` and `daysWaiting`
 * were stored values in the bundle, computed on its generation date and wrong
 * on every other day, so 0007 and 0008 made them derived.
 */
export async function documentsFor(candidateId: string): Promise<CandidateDocument[]> {
  return (await query<DocumentsWithExpiryRow>(
    `SELECT * FROM documents_with_expiry
     WHERE candidate_id = $1 AND deleted_at IS NULL
     ORDER BY type`,
    [candidateId],
  )) as CandidateDocument[];
}

export async function referencesFor(candidateId: string): Promise<CandidateReference[]> {
  return (await query<ReferencesWithWaitingRow>(
    `SELECT * FROM references_with_waiting
     WHERE candidate_id = $1
     ORDER BY requested_at`,
    [candidateId],
  )) as CandidateReference[];
}

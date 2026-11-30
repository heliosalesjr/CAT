import "server-only";
import { query, scalar, tx, txQuery } from "./client.ts";
import type { Camelize, SchoolCampusesRow, SchoolsRow } from "./schema.ts";

export type Campus = Camelize<SchoolCampusesRow>;
export type School = Camelize<SchoolsRow>;

/**
 * What the school page may change.
 *
 * The same shape as `EDITABLE` in candidates.ts and for the same reason: a
 * column reaches this list on purpose. `verification_status`, `plan_id` and
 * the rating columns are deliberately absent — a school does not verify
 * itself, choose its own plan or write its own rating, and those three are
 * the ones somebody would try.
 */
const EDITABLE = [
  "name", "short_name", "website", "description",
  "founded_year", "student_count", "divisions", "curricula",
  "benefits_summary", "phone", "address_line", "postal_code",
  "city", "country", "timezone",
] as const;

type EditableColumn = (typeof EDITABLE)[number];
type SnakeToCamel<S extends string> = S extends `${infer H}_${infer T}`
  ? `${H}${Capitalize<SnakeToCamel<T>>}`
  : S;

export type SchoolPatch = Partial<
  Pick<School, Extract<keyof School, SnakeToCamel<EditableColumn>>>
>;

const snake = (k: string) => k.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);

/**
 * Saving the school page.
 *
 * Authorisation is one `SELECT school_assert_may_edit(...)` on the same
 * connection, before the UPDATE and inside the same transaction — the rule
 * stays in SQL, where every other rule in this schema lives, and a caller
 * that forgets it writes nothing because the raise aborts the transaction.
 */
export async function updateSchool(
  actorSchoolUserId: string,
  schoolId: string,
  patch: SchoolPatch,
): Promise<School> {
  const allowed = new Set<string>(EDITABLE);
  const sets: string[] = [];
  const params: unknown[] = [schoolId];

  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) continue;
    const column = snake(key);
    if (!allowed.has(column)) throw new Error(`school field is not editable: ${key}`);
    params.push(value);
    // Never interpolated from input: the name came out of EDITABLE above.
    sets.push(`${column} = $${params.length}`);
  }

  return tx(async (c) => {
    await txQuery(c, `SELECT school_assert_may_edit($1, $2)`, [actorSchoolUserId, schoolId]);
    if (!sets.length) {
      const [row] = await txQuery<SchoolsRow>(c, `SELECT * FROM schools WHERE id = $1`, [schoolId]);
      return row;
    }
    const [row] = await txQuery<SchoolsRow>(
      c,
      `UPDATE schools SET ${sets.join(", ")} WHERE id = $1 RETURNING *`,
      params,
    );
    return row;
  });
}

/* ------------------------------------------------------------- campuses */

/** Open campuses, the primary one first. Every school has at least one. */
export async function campusesAt(schoolId: string): Promise<Campus[]> {
  return query<SchoolCampusesRow>(
    `SELECT * FROM school_campuses
     WHERE school_id = $1 AND deleted_at IS NULL
     ORDER BY is_primary DESC, lower(name)`,
    [schoolId],
  );
}

export async function addCampus(
  actorSchoolUserId: string,
  schoolId: string,
  input: { name: string; city?: string; country?: string; address?: string },
): Promise<string> {
  return scalar<string>(`SELECT school_campus_add($1, $2, $3, $4, $5, $6)`, [
    actorSchoolUserId,
    schoolId,
    input.name,
    input.city ?? null,
    input.country ?? null,
    input.address ?? null,
  ]);
}

export async function updateCampus(
  actorSchoolUserId: string,
  campusId: string,
  input: { name: string; city?: string; country?: string; address?: string },
): Promise<string> {
  return scalar<string>(`SELECT school_campus_update($1, $2, $3, $4, $5, $6, $7)`, [
    actorSchoolUserId,
    campusId,
    input.name,
    input.city ?? null,
    input.country ?? null,
    input.address ?? null,
    null,
  ]);
}

export async function closeCampus(
  actorSchoolUserId: string,
  campusId: string,
): Promise<string> {
  return scalar<string>(`SELECT school_campus_close($1, $2)`, [actorSchoolUserId, campusId]);
}

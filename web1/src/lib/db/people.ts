import "server-only";
import { query, scalar, tx, txQuery } from "./client.ts";
import type {
  Camelize,
  Permission,
  SchoolOpenInvitesRow,
  SchoolPeopleRow,
  SchoolUserRole,
} from "./schema.ts";

/**
 * Who is at a school, and what their role currently grants.
 *
 * The permissions come from `school_people` (0026), which reads
 * `school_user_effective_permissions` — so a per-person grant shows up and an
 * unconfirmed colleague shows the empty list that decision 8 actually gives
 * them, rather than the list their role would suggest.
 */
export type Person = Camelize<SchoolPeopleRow>;

export const SCHOOL_ROLES: readonly SchoolUserRole[] = ["hr", "principal", "coordinator"];

export async function peopleAt(schoolId: string): Promise<Person[]> {
  return query<SchoolPeopleRow>(
    `SELECT * FROM school_people WHERE school_id = $1
     ORDER BY confirmed DESC, role, lower(COALESCE(name, email))`,
    [schoolId],
  );
}

/** Everybody, for the staff screen. Small enough to be one list today. */
export async function allPeople(): Promise<Person[]> {
  return query<SchoolPeopleRow>(
    `SELECT * FROM school_people
     ORDER BY school_name, confirmed DESC, role, lower(COALESCE(name, email))`,
  );
}

/**
 * An admin changing a colleague's role. Who may, which school, and the rule
 * that a school cannot be left unadministered all live in the function — see
 * 0026. This passes the actor it was given and nothing else, so the three
 * answers have one source.
 */
export async function setSchoolUserRole(
  actorSchoolUserId: string,
  targetId: string,
  role: SchoolUserRole,
): Promise<SchoolUserRole> {
  return scalar<SchoolUserRole>(`SELECT school_user_set_role($1, $2, $3)`, [
    actorSchoolUserId,
    targetId,
    role,
  ]);
}

/** The same thing, for staff, who belong to no school. */
export async function platformSetSchoolUserRole(
  platformUserId: string,
  targetId: string,
  role: SchoolUserRole,
): Promise<SchoolUserRole> {
  return scalar<SchoolUserRole>(`SELECT platform_set_school_user_role($1, $2, $3)`, [
    platformUserId,
    targetId,
    role,
  ]);
}

/* ------------------------------------------------------------- invites */

/** An invite nobody has answered yet. Expired ones stay listed — see 0027. */
export type OpenInvite = Camelize<SchoolOpenInvitesRow>;

export async function openInvitesAt(schoolId: string): Promise<OpenInvite[]> {
  return query<SchoolOpenInvitesRow>(
    `SELECT * FROM school_open_invites WHERE school_id = $1 ORDER BY created_at DESC`,
    [schoolId],
  );
}

export async function revokeInvite(
  actorSchoolUserId: string,
  inviteId: string,
  reason: string,
): Promise<string> {
  return scalar<string>(`SELECT school_invite_revoke($1, $2::bigint, $3)::text`, [
    actorSchoolUserId,
    inviteId,
    reason,
  ]);
}

/* ------------------------------------------------------------- removal */

/**
 * Taking somebody off the team. A soft delete, for the reasons in 0027: this
 * id is the author of stage changes and the reader in the document log, and
 * the product filters on `deleted_at` everywhere already.
 */
export async function removeSchoolUser(
  actorSchoolUserId: string,
  targetId: string,
): Promise<string> {
  return scalar<string>(`SELECT school_user_remove($1, $2)`, [actorSchoolUserId, targetId]);
}

/** The same, for staff. */
export async function platformRemoveSchoolUser(
  platformUserId: string,
  targetId: string,
): Promise<string> {
  return scalar<string>(`SELECT platform_remove_school_user($1, $2)`, [
    platformUserId,
    targetId,
  ]);
}

/* --------------------------------------------------------- permissions */

/**
 * The three states a permission can be in for one person, which is what the
 * screen has to show: it comes from the role, it was allowed against the
 * role, or it was refused against the role. `null` is the first of those —
 * no delta — and is not the same as a stored `false`.
 */
export type GrantState = boolean | null;

export type PermissionLine = {
  permission: Permission;
  /** What the role template gives. */
  fromRole: boolean;
  /** The per-person delta, or null when there is none. */
  delta: GrantState;
  /** What the database will actually answer. */
  effective: boolean;
};

/** Every permission, in the enum's order, for each of the three roles. */
export async function roleMatrix(): Promise<Record<string, Permission[]>> {
  const rows = await query<{ role_code: string; permission: Permission; granted: boolean }>(
    `SELECT role_code, permission, granted FROM role_permission_matrix
     WHERE granted ORDER BY ord`,
  );
  const out: Record<string, Permission[]> = {};
  for (const r of rows) (out[r.roleCode] ??= []).push(r.permission);
  return out;
}

/** Every permission there is, in the order the screens list them. */
export async function permissionOrder(): Promise<Permission[]> {
  const rows = await query<{ permission: Permission }>(
    `SELECT DISTINCT permission, ord FROM role_permission_matrix ORDER BY ord`,
  );
  return rows.map((r) => r.permission);
}

/** The deltas at one school, by person. */
export async function grantsAt(
  schoolId: string,
): Promise<Record<string, Partial<Record<Permission, boolean>>>> {
  const rows = await query<{
    school_user_id: string;
    permission: Permission;
    granted: boolean;
  }>(
    `SELECT g.school_user_id, g.permission, g.granted
     FROM   school_user_grants g
     JOIN   school_users u ON u.id = g.school_user_id
     WHERE  u.school_id = $1 AND u.deleted_at IS NULL`,
    [schoolId],
  );
  const out: Record<string, Partial<Record<Permission, boolean>>> = {};
  for (const r of rows) (out[r.schoolUserId] ??= {})[r.permission] = r.granted;
  return out;
}

/**
 * One person's deltas, applied together.
 *
 * In a transaction because the invariant in 0028 is checked per permission:
 * taking `manage_users` off somebody and giving it to them again in the same
 * submission must not be refused halfway, and a half-applied set is a
 * permission state nobody chose.
 */
export async function setGrants(
  actorSchoolUserId: string,
  targetId: string,
  entries: { permission: Permission; granted: GrantState }[],
): Promise<void> {
  if (!entries.length) return;
  await tx(async (c) => {
    for (const e of entries) {
      await txQuery(c, `SELECT school_user_set_grant($1, $2, $3, $4)`, [
        actorSchoolUserId,
        targetId,
        e.permission,
        e.granted,
      ]);
    }
  });
}

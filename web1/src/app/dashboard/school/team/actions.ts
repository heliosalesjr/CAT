"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import {
  SCHOOL_ROLES,
  permissionOrder,
  removeSchoolUser,
  revokeInvite,
  setGrants,
  setSchoolUserRole,
  type GrantState,
} from "@/lib/db/people";
import { inviteColleague } from "@/lib/db/schools";
import type { Permission, SchoolUserRole } from "@/lib/db/schema";
import { currentActor } from "@/lib/session";

export type RoleResult = { ok: string } | { error: string } | null;

/** An invite returns its link, which is shown once and never stored. */
export type InviteResult =
  | { ok: string; link: string }
  | { error: string }
  | null;

/**
 * Who is asking, every time, from the session. Shared by the four actions on
 * this screen so the rule is written once.
 */
async function asSchoolUser(): Promise<{ id: string; schoolId: string } | { error: string }> {
  const actor = await currentActor();
  if (!actor) return { error: "You are signed out. Sign in and try again." };
  if (actor.type !== "school_user") {
    return { error: "Only somebody at the school can do this." };
  }
  return { id: actor.id, schoolId: actor.schoolId };
}

/** The SQL functions raise sentences; this strips the function name off. */
function said(err: unknown): string {
  const message = err instanceof Error ? err.message : "That did not work.";
  return message.replace(/^[a-z_]+\([^)]*\):\s*/, "");
}

/**
 * The transport. Who is asking comes from the session, never from the form —
 * the same rule the profile save follows, and the reason an action that took
 * an actor id from a field would be a hole somebody else finds.
 *
 * Everything else that decides whether this is allowed is in
 * `school_user_set_role` (0026): same school, holds `manage_users`, and the
 * school is left with somebody who can administer it. This function's job is
 * to turn a refusal into a sentence.
 */
export async function setRoleAction(_prev: RoleResult, form: FormData): Promise<RoleResult> {
  const me = await asSchoolUser();
  if ("error" in me) return me;

  const targetId = String(form.get("schoolUserId") ?? "");
  const who = String(form.get("who") ?? "They");
  const role = String(form.get("role") ?? "");
  if (!SCHOOL_ROLES.includes(role as SchoolUserRole)) {
    return { error: "That is not one of the three roles." };
  }

  try {
    await setSchoolUserRole(me.id, targetId, role as SchoolUserRole);
  } catch (err) {
    return { error: said(err) };
  }

  revalidatePath("/dashboard/school/team");
  revalidatePath("/dashboard/school");
  return { ok: `${who} is now ${ROLE_WORD[role] ?? role}.` };
}

/**
 * Inviting a colleague.
 *
 * The token comes back once and is never stored in readable form — 0016
 * keeps only its sha256 — so the link is handed to the person who asked for
 * it and that is the only chance to copy it. Nothing here sends an email yet,
 * and the screen says so rather than implying one is on its way.
 */
export async function inviteAction(
  _prev: InviteResult,
  form: FormData,
): Promise<InviteResult> {
  const me = await asSchoolUser();
  if ("error" in me) return me;

  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const role = String(form.get("role") ?? "");
  if (!/^[^@\s]+@[^@\s.]+\.[^@\s]+$/.test(email)) {
    return { error: "That is not an email address." };
  }
  if (!SCHOOL_ROLES.includes(role as SchoolUserRole)) {
    return { error: "Pick the role they should arrive with." };
  }

  let token: string;
  try {
    ({ token } = await inviteColleague({
      schoolId: me.schoolId,
      email,
      role: role as SchoolUserRole,
      invitedById: me.id,
    }));
  } catch (err) {
    return { error: said(err) };
  }

  revalidatePath("/dashboard/school/team");
  return {
    ok: `${email} is invited as ${ROLE_WORD[role] ?? role}. The link works once, for fourteen days.`,
    link: `${await origin()}/invite/${token}`,
  };
}

export async function revokeInviteAction(
  _prev: RoleResult,
  form: FormData,
): Promise<RoleResult> {
  const me = await asSchoolUser();
  if ("error" in me) return me;

  const inviteId = String(form.get("inviteId") ?? "");
  const email = String(form.get("email") ?? "that invite");
  const reason = String(form.get("reason") ?? "").trim();
  if (!reason) return { error: "Say why — it is kept with the invite." };

  try {
    await revokeInvite(me.id, inviteId, reason);
  } catch (err) {
    return { error: said(err) };
  }

  revalidatePath("/dashboard/school/team");
  return { ok: `The invite to ${email} will not work any more.` };
}

/**
 * Taking somebody off the team.
 *
 * Typing the name is not security — the action checks the session and the
 * database checks everything else. It is there because this is the one
 * control on the screen that cannot be undone from the screen.
 */
export async function removeAction(_prev: RoleResult, form: FormData): Promise<RoleResult> {
  const me = await asSchoolUser();
  if ("error" in me) return me;

  const targetId = String(form.get("schoolUserId") ?? "");
  const who = String(form.get("who") ?? "They");
  const typed = String(form.get("confirm") ?? "").trim();
  if (typed.toLowerCase() !== who.toLowerCase()) {
    return { error: `Type ${who} exactly to remove them.` };
  }

  try {
    await removeSchoolUser(me.id, targetId);
  } catch (err) {
    return { error: said(err) };
  }

  revalidatePath("/dashboard/school/team");
  revalidatePath("/dashboard/school");
  return { ok: `${who} no longer has access to this school.` };
}

/**
 * One person's permissions, as the three states they are shown in.
 *
 * Only what changed is sent to the database — the form posts every
 * permission, and a row still following its role posts "role", which is a
 * delta of none. Writing all eight every time would fill the audit log with
 * decisions nobody made.
 */
export async function setGrantsAction(
  _prev: RoleResult,
  form: FormData,
): Promise<RoleResult> {
  const me = await asSchoolUser();
  if ("error" in me) return me;

  const targetId = String(form.get("schoolUserId") ?? "");
  const who = String(form.get("who") ?? "They");

  const entries: { permission: Permission; granted: GrantState }[] = [];
  for (const permission of await permissionOrder()) {
    const raw = form.get(permission);
    if (raw === null) continue;
    const chosen = String(raw);
    entries.push({
      permission,
      granted: chosen === "allow" ? true : chosen === "deny" ? false : null,
    });
  }

  try {
    await setGrants(me.id, targetId, entries);
  } catch (err) {
    return { error: said(err) };
  }

  revalidatePath("/dashboard/school/team");
  revalidatePath("/dashboard/school");
  return { ok: `What ${who} can do is saved.` };
}

/**
 * The address the invite link has to be reachable at. Taken from the request
 * rather than configured, so a link minted on localhost works on localhost
 * and one minted on the deployed host works there.
 */
async function origin(): Promise<string> {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

const ROLE_WORD: Record<string, string> = {
  hr: "HR",
  principal: "a principal",
  coordinator: "a coordinator",
};

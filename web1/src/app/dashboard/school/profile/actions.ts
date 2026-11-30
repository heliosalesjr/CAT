"use server";

import { revalidatePath } from "next/cache";
import {
  addCampus,
  closeCampus,
  updateCampus,
  updateSchool,
  type SchoolPatch,
} from "@/lib/db/school-profile";
import { currentActor } from "@/lib/session";

export type SchoolResult = { ok: string } | { error: string } | null;

async function asSchoolUser(): Promise<{ id: string; schoolId: string } | { error: string }> {
  const actor = await currentActor();
  if (!actor) return { error: "You are signed out. Sign in and try again." };
  if (actor.type !== "school_user") {
    return { error: "Only somebody at the school can change its page." };
  }
  return { id: actor.id, schoolId: actor.schoolId };
}

function said(err: unknown): string {
  const message = err instanceof Error ? err.message : "That did not work.";
  return message.replace(/^[a-z_]+\([^)]*\):\s*/, "");
}

const text = (form: FormData, name: string) => String(form.get(name) ?? "").trim();

/** A whole number, or null — the two the school record actually stores. */
function whole(form: FormData, name: string, problems: string[]): number | null {
  const raw = text(form, name);
  if (!raw) return null;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 0) {
    problems.push(`${name} must be a whole number`);
    return null;
  }
  return n;
}

/**
 * The school page.
 *
 * Only the fields this form carries are sent, so a future second form on the
 * same record cannot blank what this one did not ask about — the same reason
 * the candidate profile patches rather than replaces.
 */
export async function saveSchoolAction(
  _prev: SchoolResult,
  form: FormData,
): Promise<SchoolResult> {
  const me = await asSchoolUser();
  if ("error" in me) return me;

  const problems: string[] = [];
  const founded = whole(form, "foundedYear", problems);
  const students = whole(form, "studentCount", problems);
  if (founded !== null && (founded < 1500 || founded > new Date().getFullYear())) {
    problems.push("The founding year is not a year this school could have opened in");
  }
  if (problems.length) return { error: problems[0] };

  const patch: SchoolPatch = {
    name: text(form, "name") || undefined,
    shortName: text(form, "shortName") || null,
    website: text(form, "website") || null,
    description: text(form, "description") || null,
    benefitsSummary: text(form, "benefitsSummary") || null,
    phone: text(form, "phone") || null,
    addressLine: text(form, "addressLine") || null,
    postalCode: text(form, "postalCode") || null,
    city: text(form, "city") || null,
    country: text(form, "country") || null,
    foundedYear: founded,
    studentCount: students,
  };

  try {
    await updateSchool(me.id, me.schoolId, patch);
  } catch (err) {
    return { error: said(err) };
  }

  revalidatePath("/dashboard/school/profile");
  revalidatePath("/dashboard/school");
  return { ok: "The school page is saved." };
}

/* ------------------------------------------------------------- campuses */

export async function addCampusAction(
  _prev: SchoolResult,
  form: FormData,
): Promise<SchoolResult> {
  const me = await asSchoolUser();
  if ("error" in me) return me;

  const name = text(form, "name");
  if (!name) return { error: "A campus needs a name — the city is what people say." };

  try {
    await addCampus(me.id, me.schoolId, {
      name,
      city: text(form, "city") || undefined,
      country: text(form, "country") || undefined,
      address: text(form, "address") || undefined,
    });
  } catch (err) {
    return { error: said(err) };
  }

  revalidatePath("/dashboard/school/profile");
  revalidatePath("/dashboard/school/postings/new");
  return { ok: `${name} is now one of your campuses, and roles can be opened there.` };
}

export async function updateCampusAction(
  _prev: SchoolResult,
  form: FormData,
): Promise<SchoolResult> {
  const me = await asSchoolUser();
  if ("error" in me) return me;

  const name = text(form, "name");
  if (!name) return { error: "A campus needs a name." };

  try {
    await updateCampus(me.id, text(form, "campusId"), {
      name,
      city: text(form, "city") || undefined,
      country: text(form, "country") || undefined,
      address: text(form, "address") || undefined,
    });
  } catch (err) {
    return { error: said(err) };
  }

  revalidatePath("/dashboard/school/profile");
  return { ok: `${name} is saved.` };
}

export async function closeCampusAction(
  _prev: SchoolResult,
  form: FormData,
): Promise<SchoolResult> {
  const me = await asSchoolUser();
  if ("error" in me) return me;

  const name = text(form, "name") || "That campus";
  try {
    await closeCampus(me.id, text(form, "campusId"));
  } catch (err) {
    return { error: said(err) };
  }

  revalidatePath("/dashboard/school/profile");
  return { ok: `${name} is closed. Roles already at it keep their location.` };
}

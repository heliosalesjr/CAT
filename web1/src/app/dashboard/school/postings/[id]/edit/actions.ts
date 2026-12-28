"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import {
  ELIGIBILITY_FIELDS,
  applicationCountFor,
  planAllowsRanking,
  postingById,
  updateDraftPosting,
  updateLivePosting,
} from "@/lib/db/postings";
import { schoolUserHas } from "@/lib/db/actors";
import { parsePostingForm } from "@/lib/posting-fields";
import { currentActor } from "@/lib/session";
import type { PostingState } from "../../new/actions";

/**
 * Saving a draft, or publishing it. The same parser as opening a role, and
 * the same rule about where the school and the author come from: the session,
 * never a field. Which posting is a field, because it has to be; that it is a
 * draft of THIS school is in the UPDATE's WHERE, so a forged id changes
 * nothing.
 */
export async function updatePostingAction(
  _prev: PostingState,
  form: FormData,
): Promise<PostingState> {
  const actor = await currentActor();
  if (!actor) return { error: "You are signed out. Sign in and try again." };
  if (actor.type !== "school_user") return { error: "Only a school user can edit a posting." };
  if (!(await schoolUserHas(actor.id, "post_jobs"))) {
    return { error: "Your role does not include posting, so it does not include editing one." };
  }

  const id = String(form.get("postingId") ?? "");
  const current = await postingById(id);
  if (!current || current.schoolId !== actor.schoolId) return { error: "That posting was not found." };

  if (current.status === "posted" || current.status === "on_hold") {
    return saveLive(actor, current, form);
  }

  const parsed = parsePostingForm(form);
  if (!parsed.ok) return { problems: parsed.problems };

  const wantsRanking = form.get("aiRankingEnabled") === "on";
  const allowed = await planAllowsRanking(actor.schoolId);

  let saved;
  try {
    saved = await updateDraftPosting({
      id,
      schoolId: actor.schoolId,
      updatedById: actor.id,
      aiRankingEnabled: wantsRanking && allowed,
      posting: parsed.input,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Could not save the posting.";
    return { error: message.replace(/^job_posting [^:]*:\s*/, "") };
  }
  if (!saved) {
    return { error: "Only a draft can be edited, and this one is not a draft any more." };
  }

  revalidatePath("/dashboard/school/postings");
  revalidatePath("/dashboard/school");
  redirect(
    saved.status === "posted"
      ? `/dashboard/school/postings?tab=live&created=${saved.id}`
      : `/dashboard/school/postings?tab=drafts&created=${saved.id}`,
  );
}

/**
 * Changes to a role candidates can already see. Two things are held at what
 * the database has, whatever the form says — the form disables them, but a
 * disabled field is a courtesy, not a rule:
 *
 * - who may apply (kind of post, subjects, grades, curricula, employment,
 *   minimum experience, nationalities, cover letter) once anyone has applied;
 * - the ranking criteria and the ranking switch, unless the author holds
 *   `edit_ranking_criteria`.
 *
 * The values are put back into the form data before parsing, so the same
 * parser and the same strict rules apply as for publishing.
 */
async function saveLive(
  actor: { id: string; schoolId: string },
  current: NonNullable<Awaited<ReturnType<typeof postingById>>>,
  form: FormData,
): Promise<PostingState> {
  const [applied, mayRank, planOk] = await Promise.all([
    applicationCountFor(current.id),
    schoolUserHas(actor.id, "edit_ranking_criteria"),
    planAllowsRanking(actor.schoolId),
  ]);

  const put = (name: string, value: unknown) => {
    form.delete(name);
    if (Array.isArray(value)) for (const v of value) form.append(name, String(v));
    else if (typeof value === "boolean") { if (value) form.append(name, "on"); }
    else if (value !== null && value !== undefined) form.set(name, String(value));
  };

  if (applied > 0) for (const k of ELIGIBILITY_FIELDS) put(k, current[k]);
  if (!mayRank) put("rankingCriteria", current.rankingCriteria);
  put("status", "posted"); // a live role stays valid: the strict rules apply

  const parsed = parsePostingForm(form);
  if (!parsed.ok) return { problems: parsed.problems };

  const aiRankingEnabled = mayRank
    ? form.get("aiRankingEnabled") === "on" && planOk
    : current.aiRankingEnabled;

  let saved;
  try {
    saved = await updateLivePosting({
      before: current,
      schoolId: actor.schoolId,
      updatedById: actor.id,
      aiRankingEnabled,
      posting: parsed.input,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Could not save the posting.";
    return { error: message.replace(/^job_posting [^:]*:\s*/, "") };
  }
  if (!saved) return { error: "This posting is no longer live, so it cannot be edited here." };

  revalidatePath("/dashboard/school/postings");
  revalidatePath(`/dashboard/school/postings/${current.id}`);
  revalidatePath("/dashboard/school");
  redirect(`/dashboard/school/postings/${current.id}?saved=1`);
}

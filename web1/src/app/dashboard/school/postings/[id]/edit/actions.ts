"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { planAllowsRanking, updateDraftPosting } from "@/lib/db/postings";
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
  if (actor.type !== "school_user") return { error: "Only a school user can edit a role." };
  if (!(await schoolUserHas(actor.id, "post_jobs"))) {
    return { error: "Your role does not include posting, so it does not include editing one." };
  }

  const id = String(form.get("postingId") ?? "");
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
    const message = err instanceof Error ? err.message : "Could not save the role.";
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

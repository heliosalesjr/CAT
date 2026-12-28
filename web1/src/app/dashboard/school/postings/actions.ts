"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { duplicatePosting, setPostingStatus } from "@/lib/db/postings";
import { said } from "@/lib/db/said";
import { currentActor } from "@/lib/session";

export type RoleState = { error: string } | null;

const TARGETS = new Set(["posted", "on_hold", "closed", "archived", "draft"]);
const TAB_FOR: Record<string, string> = {
  posted: "live", on_hold: "paused", closed: "archive", archived: "archive", draft: "drafts",
};

/**
 * Pause, resume, close, archive, reopen. Which of those is legal, whether you
 * may, and the answering of every candidate when a role closes are all
 * `set_posting_status`'s (0036); this turns a refusal into a sentence.
 * On success it sends you to the tab the role now lives in, so it is the thing
 * you see move rather than a row that quietly vanishes.
 */
export async function setStatusAction(_prev: RoleState, form: FormData): Promise<RoleState> {
  const actor = await currentActor();
  if (!actor) return { error: "You are signed out. Sign in and try again." };
  if (actor.type !== "school_user") return { error: "Only a school user can change a posting." };

  const postingId = String(form.get("postingId") ?? "");
  const to = String(form.get("to") ?? "");
  if (!postingId || !TARGETS.has(to)) return { error: "That is not something a posting can do." };

  let answered: number;
  try {
    answered = await setPostingStatus(actor.id, postingId, to as never);
  } catch (err) {
    return { error: said(err) };
  }

  revalidatePath("/dashboard/school/postings");
  revalidatePath("/dashboard/school");
  revalidatePath("/dashboard/teacher/jobs");
  redirect(
    `/dashboard/school/postings?tab=${TAB_FOR[to]}&moved=${encodeURIComponent(postingId)}&to=${to}&answered=${answered}`,
  );
}

/**
 * A new draft from an existing role. The copy itself — what carries across,
 * what deliberately does not, who may — is `duplicate_posting` (0037). This
 * lands you in the draft's editor, because a copy is only useful once it has
 * been read and changed.
 */
export async function duplicateAction(_prev: RoleState, form: FormData): Promise<RoleState> {
  const actor = await currentActor();
  if (!actor) return { error: "You are signed out. Sign in and try again." };
  if (actor.type !== "school_user") return { error: "Only a school user can create a job posting." };

  const postingId = String(form.get("postingId") ?? "");
  if (!postingId) return { error: "Which posting?" };

  let id: string;
  try {
    id = await duplicatePosting(actor.id, postingId);
  } catch (err) {
    return { error: said(err) };
  }

  revalidatePath("/dashboard/school/postings");
  redirect(`/dashboard/school/postings/${encodeURIComponent(id)}/edit?copied=1`);
}

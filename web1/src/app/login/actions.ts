"use server";

import { signIn } from "@/auth";
import { safeNext } from "@/lib/next-path";
import type { Problem } from "@/lib/signup";

/**
 * Signing in, which is one field and one decision.
 *
 * Deliberately not reusing `startSignup`: that action also carries the side a
 * person picked, and the whole point of this page is that signing in does not
 * ask. The two share the provider call and nothing else.
 */

export type FormState = { problems: Problem[] } | { error: string } | null;

export async function requestSignIn(_prev: FormState, form: FormData): Promise<FormState> {
  const raw = form.get("email");
  const email = (typeof raw === "string" ? raw : "").trim();

  // The same shape `startSignup` tests against, on purpose: a rule that
  // disagrees between the two doors is a rule that lets an address sign up and
  // then refuses to let it back in.
  if (!/^[^@\s]+@[^@\s.]+\.[^@\s]+$/.test(email)) {
    return { problems: [{ field: "email", message: "does not look like an email address" }] };
  }

  const next = safeNext(nextField(form));

  /**
   * Where the link lands. `/signup/finish` is named for the case it was
   * written for, but it is the one page that knows the state — it reads the
   * actor and forwards an existing one straight to `next` or to their home
   * without drawing anything. A returning person sees that URL for the length
   * of a redirect.
   *
   * No `as` is sent, and that is the whole UX gain: the side question is not
   * asked of somebody who already has an account, and for an address that
   * turns out to be new it is asked after the link, where it is needed.
   *
   * `safeNext` is not a formality — `redirectTo` is followed the instant
   * Auth.js authenticates somebody, so an unchecked value here would be an
   * open redirect carrying a real session.
   */
  const land = "/signup/finish";
  await signIn("magic-link", {
    email,
    redirectTo: next ? `${land}?next=${encodeURIComponent(next)}` : land,
  });
  return null;
}

/**
 * Carried as a form field rather than read from the URL: a server action has
 * no request to read it from. It is validated again above regardless of which
 * way it arrived.
 */
function nextField(form: FormData): string {
  const v = form.get("next");
  return typeof v === "string" ? v : "";
}

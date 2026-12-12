"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Problems } from "@/app/signup/Problems";
import { requestSignIn, type FormState } from "./actions";

/**
 * One field, because there is nothing else to ask.
 *
 * The address is the identity (decision 7), so a returning person has exactly
 * one thing to type. No side to pick, no stepper: both belong to signing up,
 * and showing them here was what made clicking "Log in" feel like being handed
 * a registration form.
 *
 * `autoFocus` is justified by the page having a single purpose — this is the
 * only interactive thing on it, and a returning person's next move is always
 * to type. `Problems` comes from signup so a rejected address is worded the
 * same at both doors.
 */
export function LoginForm({ next }: { next: string | null }) {
  const [state, action, pending] = useActionState<FormState, FormData>(requestSignIn, null);

  return (
    <form action={action} className="su-card">
      {next && <input type="hidden" name="next" value={next} />}

      <label className="su-field" data-bad={hasProblem(state, "email") || undefined}>
        <span>Your email</span>
        <input
          type="email"
          name="email"
          autoComplete="email"
          inputMode="email"
          autoFocus
          required
          placeholder="you@example.com"
        />
      </label>

      <Problems state={state} />

      <div className="su-actions">
        <button className="su-btn" type="submit" disabled={pending}>
          {pending ? "Sending the link…" : "Send me a sign-in link"}
        </button>
        <span className="readout">No password needed</span>
      </div>

      <p className="su-note">
        New here? <Link href={next ? `/signup?next=${encodeURIComponent(next)}` : "/signup"}>
          Create an account
        </Link> — it asks which side you are on first.
      </p>
    </form>
  );
}

function hasProblem(state: FormState, field: string): boolean {
  return !!state && "problems" in state && state.problems.some((p) => p.field === field);
}

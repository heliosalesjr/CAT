"use client";

import { useActionState, useState, useTransition, type FormEvent } from "react";

type Result = { ok: string } | { error: string } | null;

/**
 * One row's "change this person's role" form: its own pending state, its own
 * message, and a select that tells the truth.
 *
 * Three things the first version got wrong, all visible on the admin screen:
 *
 * 1. One `useActionState` for the whole list, so a click on one row put
 *    "Saving…" on every row and disabled every select. State belongs to the
 *    row that submitted.
 * 2. An uncontrolled `defaultValue` select. After a successful change the
 *    server sent the new role down, React ignored it for a mounted select, and
 *    the row went on showing the OLD role — so the change looked like it had
 *    failed, the next click re-sent the old value, and undid it. The audit log
 *    has the pair: coordinator → hr, then hr → coordinator two minutes later.
 *    The selection is state here and follows `current` whenever the server
 *    changes it.
 * 3. "Change" enabled with nothing to change. It is disabled until the choice
 *    differs from what is saved, which also makes that accidental undo
 *    impossible.
 *
 * Submitted by hand rather than through `<form action>`, because React clears
 * an action form's fields when the action returns.
 */
export function useRoleForm(
  action: (prev: Result, form: FormData) => Promise<Result>,
  current: string,
) {
  const [state, dispatch, pending] = useActionState<Result, FormData>(action, null);
  const [, start] = useTransition();
  const [sel, setSel] = useState(current);
  // Adjusting state while rendering, not in an effect: when the saved role
  // changes, the selection follows it in the same pass, with no frame where
  // the old one shows.
  const [seen, setSeen] = useState(current);
  if (seen !== current) {
    setSeen(current);
    setSel(current);
  }

  const changed = sel !== current;
  return {
    state,
    pending,
    sel,
    setSel,
    changed,
    onSubmit: (e: FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      if (!changed) return;
      const fd = new FormData(e.currentTarget);
      start(() => dispatch(fd));
    },
  };
}

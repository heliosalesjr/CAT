"use client";

import { useActionState } from "react";
import { moveCampusAction, type MoveCampusState } from "./actions";

/**
 * Where this role is, and the one change that can be made to it from here.
 *
 * A role is opened at a campus and may need moving afterwards — most often
 * because the campus did not exist when the role did, which is what happened
 * the first afternoon campuses were a thing. With one campus there is
 * nothing to move it to, so the control states the place and stops.
 */
export function MoveCampus({
  postingId,
  campusId,
  campuses,
  mayMove,
}: {
  postingId: string;
  campusId: string | null;
  campuses: { id: string; name: string; city: string | null }[];
  mayMove: boolean;
}) {
  const [state, action, pending] = useActionState<MoveCampusState, FormData>(
    moveCampusAction,
    null,
  );

  const here = campuses.find((c) => c.id === campusId);
  const label = (c: { name: string; city: string | null }) =>
    c.city && c.city !== c.name ? `${c.name} — ${c.city}` : c.name;

  if (campuses.length < 2 || !mayMove) {
    return (
      <span className="readout">
        {here ? `At ${label(here)}` : "At your school's address"}
      </span>
    );
  }

  return (
    <form action={action} className="np-move">
      <input type="hidden" name="postingId" value={postingId} />
      <label className="sr-only" htmlFor="campus">
        The campus this job is at
      </label>
      <select id="campus" name="campusId" defaultValue={campusId ?? ""} disabled={pending}>
        {campuses.map((c) => (
          <option key={c.id} value={c.id}>
            {label(c)}
          </option>
        ))}
      </select>
      <button type="submit" className="btn btn-quiet" disabled={pending}>
        {pending ? "Moving…" : "Move this posting"}
      </button>
      {state && (
        <span className={"readout " + ("error" in state ? "np-move-bad" : "np-move-ok")}>
          {"error" in state ? state.error : state.ok}
        </span>
      )}
    </form>
  );
}

"use client";

import { useActionState } from "react";
import { setGrantsAction, type RoleResult } from "./actions";
import type { Permission } from "@/lib/db/schema";

/** The words the product uses for each permission, in the person's terms. */
export const PERMISSION_WORD: Record<string, string> = {
  view_salary: "See salary on a posting",
  post_jobs: "Open a role",
  manage_users: "Administer the team",
  view_documents: "Read candidate documents",
  move_stage: "Move an application along",
  send_feedback: "Send feedback to a candidate",
  manage_billing: "Handle billing",
  edit_ranking_criteria: "Set the ranking criteria",
};

/**
 * One person's permissions, in the three states they can actually be in.
 *
 * A checkbox would be two states and this is three: a permission comes from
 * the role, or it was allowed for this person against the role, or it was
 * refused for this person against the role. Collapsing "from the role" into
 * "allowed" would turn every default into a decision somebody made, and the
 * next person to read the row could not tell them apart.
 *
 * One save for the whole person rather than one per permission, because the
 * unit of decision here really is "what this person may do" — unlike the role
 * control above it, where each row is a separate person.
 */
export function Permissions({
  schoolUserId,
  who,
  order,
  fromRole,
  deltas,
}: {
  schoolUserId: string;
  who: string;
  order: Permission[];
  fromRole: Permission[];
  deltas: Partial<Record<Permission, boolean>>;
}) {
  const [state, action, pending] = useActionState<RoleResult, FormData>(
    setGrantsAction,
    null,
  );

  return (
    <form action={action} className="tm-perms">
      <input type="hidden" name="schoolUserId" value={schoolUserId} />
      <input type="hidden" name="who" value={who} />

      {state && (
        <p className={"tm-said " + ("error" in state ? "tm-bad" : "tm-ok")} role="alert">
          {"error" in state ? state.error : state.ok}
        </p>
      )}

      <ul>
        {order.map((p) => {
          const inherited = fromRole.includes(p);
          const delta = deltas[p];
          const value = delta === undefined ? "role" : delta ? "allow" : "deny";
          const effective = delta ?? inherited;

          return (
            <li key={p} data-on={effective || undefined} data-delta={delta !== undefined || undefined}>
              <span className="tm-perm-name">
                {PERMISSION_WORD[p] ?? p}
                <code>{p}</code>
              </span>
              <label className="sr-only" htmlFor={`${schoolUserId}-${p}`}>
                {PERMISSION_WORD[p] ?? p} for {who}
              </label>
              <select
                id={`${schoolUserId}-${p}`}
                name={p}
                defaultValue={value}
                disabled={pending}
              >
                <option value="role">
                  From the role {inherited ? "— yes" : "— no"}
                </option>
                <option value="allow">Allowed for them</option>
                <option value="deny">Not allowed for them</option>
              </select>
            </li>
          );
        })}
      </ul>

      <div className="tm-perms-foot">
        <button type="submit" className="btn btn-quiet" disabled={pending}>
          {pending ? "Saving…" : "Save permissions"}
        </button>
        <span className="readout">
          Anything left on &ldquo;from the role&rdquo; follows the role, now and
          whenever it changes.
        </span>
      </div>
    </form>
  );
}

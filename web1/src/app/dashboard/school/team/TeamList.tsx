"use client";

import { useActionState, useState } from "react";
import {
  inviteAction,
  removeAction,
  revokeInviteAction,
  setRoleAction,
  type InviteResult,
  type RoleResult,
} from "./actions";
import { Permissions } from "./Permissions";
import { PERMISSION_WORD, ROLE_TITLE } from "@/lib/vocabulary";
import { useRoleForm } from "@/lib/use-role-form";
import type { OpenInvite, Person } from "@/lib/db/people";
import type { Permission } from "@/lib/db/schema";

/**
 * What somebody holds, from the permissions the database resolved for them
 * rather than from their role.
 *
 * This used to be one fixed sentence per role, which was wrong for anybody
 * carrying a per-person delta — and one principal in the seeded data has
 * `view_salary` revoked, so the screen was confidently telling that school
 * something the database denies. Permissions are the one thing a screen must
 * never guess at.
 */
function holds(permissions: string[]): string {
  if (!permissions.length) return "Nothing yet.";
  const words = permissions.map((p) => (PERMISSION_WORD[p] ?? p).toLowerCase());
  return words.join(" · ");
}

/**
 * One person's role control. Its own component, so a click here pends here and
 * not on every row, and so the select follows the saved role — see
 * `useRoleForm`.
 */
function RoleControl({
  id,
  who,
  role,
  extra,
}: {
  id: string;
  who: string;
  role: string;
  extra: React.ReactNode;
}) {
  const f = useRoleForm(setRoleAction, role);
  return (
    <form onSubmit={f.onSubmit} className="tm-actions">
      <input type="hidden" name="schoolUserId" value={id} />
      <input type="hidden" name="who" value={who} />
      <span className="tm-set-row">
        <label className="sr-only" htmlFor={`role-${id}`}>
          Role for {who}
        </label>
        <select
          id={`role-${id}`}
          name="role"
          value={f.sel}
          onChange={(e) => f.setSel(e.target.value)}
          disabled={f.pending}
        >
          {Object.entries(ROLE_TITLE).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        <button type="submit" className="btn btn-quiet" disabled={f.pending || !f.changed}>
          {f.pending ? "Saving…" : "Change"}
        </button>
      </span>
      {extra}
      <Said state={f.state} />
    </form>
  );
}

function Said({ state }: { state: RoleResult }) {
  if (!state) return null;
  return (
    <p className={"tm-said " + ("error" in state ? "tm-bad" : "tm-ok")} role="alert">
      {"error" in state ? state.error : state.ok}
    </p>
  );
}

/**
 * The team at one school: who is here, who is on the way, and the three
 * things an administrator can do about it.
 *
 * Each row is its own form rather than one form with a save button, because
 * these are separate decisions about separate people — a single submit would
 * make demoting one colleague and promoting another look like one act, and
 * the audit log records them as two.
 *
 * Colour carries the role and nothing else: a rail down the left of each row,
 * darkening with reach, so the shape of a team is readable before any of the
 * words are. It is the ramp the pipeline already uses for stages rather than
 * three new hues, because this is the same kind of fact — an ordered one.
 */
export function TeamList({
  people,
  invites,
  meId,
  schoolName,
  permissionOrder,
  roleMatrix,
  grants,
}: {
  people: Person[];
  invites: OpenInvite[];
  meId: string;
  schoolName: string;
  permissionOrder: Permission[];
  roleMatrix: Record<string, Permission[]>;
  grants: Record<string, Partial<Record<Permission, boolean>>>;
}) {
  const [removeState, removeFormAction] = useActionState<RoleResult, FormData>(
    removeAction,
    null,
  );
  const [inviteState, inviteFormAction, invitePending] = useActionState<InviteResult, FormData>(
    inviteAction,
    null,
  );
  const [revokeState, revokeFormAction] = useActionState<RoleResult, FormData>(
    revokeInviteAction,
    null,
  );

  /** Which row has its removal open. One at a time, by construction. */
  const [removing, setRemoving] = useState<string | null>(null);
  /** And which has its permissions open. */
  const [opened, setOpened] = useState<string | null>(null);

  return (
    <>
      <Said state={removeState} />

      <ul className="tm">
        {people.map((p) => {
          const id = String(p.schoolUserId);
          const who = p.name || p.email || "this person";
          const isMe = id === meId;
          const role = String(p.role ?? "coordinator");
          // How far this person sits from their own role, which is the one
          // thing the row cannot say by listing permissions alone.
          const template = roleMatrix[role] ?? [];
          const effective = (p.permissions ?? []) as Permission[];
          const delta =
            effective.filter((x) => !template.includes(x)).length -
            template.filter((x) => !effective.includes(x)).length;

          return (
            <li key={id} className="tm-row" data-role={role} data-me={isMe || undefined}>
              <span className="tm-who">
                <strong>
                  {who}
                  {isMe && <span className="readout tm-you">You</span>}
                </strong>
                <span className="readout">{p.title || p.email}</span>
                {!p.confirmed && (
                  <span className="chip chip-caution">
                    Waiting to be confirmed — holds nothing yet
                  </span>
                )}
              </span>

              {/* The role control and the removal are two different sizes of
                  decision, so they are two lines: changing what somebody can
                  do, and ending their access. Stacked rather than side by
                  side, right-aligned together, so the second never reads as
                  one more option in the first. */}
              <RoleControl
                id={id}
                who={who}
                role={role}
                extra={
                  !isMe && (
                    <button
                      type="button"
                      className="tm-drop"
                      onClick={() => setRemoving(removing === id ? null : id)}
                    >
                      {removing === id ? "Keep them" : "Remove"}
                    </button>
                  )
                }
              />

              <span className="tm-grants readout">
                <span className="dot" aria-hidden="true" />
                {holds(p.permissions ?? [])}
                {delta !== 0 && (
                  <span className="chip chip-neutral tm-delta">
                    {delta > 0
                      ? `${delta} beyond their role`
                      : `${-delta} fewer than their role`}
                  </span>
                )}
                <button
                  type="button"
                  className="tm-link-btn"
                  aria-expanded={opened === id}
                  onClick={() => setOpened(opened === id ? null : id)}
                >
                  {opened === id ? "Close" : "Permissions"}
                </button>
              </span>

              {opened === id && (
                <Permissions
                  schoolUserId={id}
                  who={who}
                  order={permissionOrder}
                  fromRole={roleMatrix[role] ?? []}
                  deltas={grants[id] ?? {}}
                />
              )}

              {removing === id && (
                <form action={removeFormAction} className="tm-confirm">
                  <input type="hidden" name="schoolUserId" value={id} />
                  <input type="hidden" name="who" value={who} />
                  <p>
                    {who} loses access to {schoolName} immediately. What they
                    already did stays in the record — a stage they moved still
                    says their name.
                  </p>
                  <span className="tm-confirm-row">
                    <label className="sr-only" htmlFor={`confirm-${id}`}>
                      Type {who} to confirm
                    </label>
                    <input
                      id={`confirm-${id}`}
                      name="confirm"
                      placeholder={`Type ${who} to confirm`}
                      autoComplete="off"
                    />
                    <button type="submit" className="btn btn-danger">
                      Remove from the team
                    </button>
                  </span>
                </form>
              )}
            </li>
          );
        })}
      </ul>

      {/* ------------------------------------------------------- invites */}

      <div className="tm-invite">
        <h2>Invite a colleague</h2>
        <p className="body measure">
          They arrive confirmed, because you vouched for them — no queue, no
          wait. Nothing is emailed yet: the link appears here once, and you
          send it.
        </p>

        {inviteState && "error" in inviteState && (
          <p className="tm-said tm-bad" role="alert">
            {inviteState.error}
          </p>
        )}
        {inviteState && "ok" in inviteState && (
          <div className="tm-said tm-ok" role="status">
            <p style={{ margin: "0 0 8px" }}>{inviteState.ok}</p>
            <code className="tm-link">{inviteState.link}</code>
          </div>
        )}

        <form action={inviteFormAction} className="tm-invite-form">
          <label className="sr-only" htmlFor="invite-email">
            Their work address
          </label>
          <input
            id="invite-email"
            name="email"
            type="email"
            placeholder="their.name@school.edu"
            required
          />
          <label className="sr-only" htmlFor="invite-role">
            The role they arrive with
          </label>
          <select id="invite-role" name="role" defaultValue="coordinator">
            {Object.entries(ROLE_TITLE).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
          <button type="submit" className="btn btn-accent" disabled={invitePending}>
            {invitePending ? "Inviting…" : "Send an invite"}
          </button>
        </form>

        {invites.length > 0 && (
          <>
            <Said state={revokeState} />
            <ul className="tm-pending">
              {invites.map((i) => (
                <li key={String(i.id)} data-role={String(i.role)}>
                  <span className="tm-who">
                    <strong>{String(i.email)}</strong>
                    <span className="readout">
                      {ROLE_TITLE[String(i.role) as keyof typeof ROLE_TITLE]} · invited by {String(i.invitedBy)}
                      {i.expired ? " · expired" : ""}
                    </span>
                  </span>
                  <form action={revokeFormAction} className="tm-set">
                    <input type="hidden" name="inviteId" value={String(i.id)} />
                    <input type="hidden" name="email" value={String(i.email)} />
                    <label className="sr-only" htmlFor={`why-${i.id}`}>
                      Why this invite is being cancelled
                    </label>
                    <input
                      id={`why-${i.id}`}
                      name="reason"
                      placeholder="Why — kept with the invite"
                    />
                    <button type="submit" className="tm-drop">
                      Cancel
                    </button>
                  </form>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </>
  );
}

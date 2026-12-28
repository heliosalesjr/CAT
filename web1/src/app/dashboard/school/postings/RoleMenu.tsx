"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { duplicateAction, setStatusAction, type RoleState } from "./actions";

type Item = { to: "posted" | "on_hold" | "closed" | "archived" | "draft"; label: string; hint?: string };

/** What each status may become — the same table as 0036, as menu items. */
const ITEMS: Record<string, Item[]> = {
  posted: [
    { to: "on_hold", label: "Pause", hint: "Hidden from candidates. Nothing else changes." },
    { to: "closed", label: "Close this posting…" },
  ],
  on_hold: [
    { to: "posted", label: "Resume", hint: "Visible to candidates again." },
    { to: "closed", label: "Close this posting…" },
  ],
  draft: [{ to: "archived", label: "Archive this draft" }],
  closed: [
    { to: "archived", label: "Move to the archive" },
    { to: "draft", label: "Reopen as a draft" },
  ],
  archived: [{ to: "draft", label: "Reopen as a draft" }],
};

/**
 * The ⋯ on a role's row. Closing is the one move that touches people, so it
 * does not happen on one click: it says how many are still waiting and what
 * they will be told, and the button names that number.
 */
export function RoleMenu({
  postingId, title, status, openCount, canPost,
}: {
  postingId: string; title: string; status: string; openCount: number; canPost: boolean;
}) {
  const [state, action, pending] = useActionState<RoleState, FormData>(setStatusAction, null);
  const [dupState, dupAction, dupPending] = useActionState<RoleState, FormData>(duplicateAction, null);
  const [confirming, setConfirming] = useState(false);
  const ref = useRef<HTMLDetailsElement>(null);
  const items = ITEMS[status] ?? [];

  useEffect(() => {
    const close = (e: Event) => {
      const d = ref.current;
      if (!d?.open) return;
      if (e.type === "keydown" && (e as KeyboardEvent).key !== "Escape") return;
      if (e.type === "pointerdown" && d.contains(e.target as Node)) return;
      d.open = false;
      setConfirming(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, []);

  if (!canPost) return null;

  return (
    <details className="rmenu" ref={ref} onToggle={() => setConfirming(false)}>
      <summary className="rmenu-btn" aria-label={`Actions for ${title}`}>
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
          <circle cx="3" cy="8" r="1.4" /><circle cx="8" cy="8" r="1.4" /><circle cx="13" cy="8" r="1.4" />
        </svg>
      </summary>
      <div className="rmenu-pop" role="menu">
        {!confirming ? (
          <>
          {status === "draft" && (
            <Link role="menuitem" className="rmenu-item" href={`/dashboard/school/postings/${postingId}/edit`}>
              Edit and publish
            </Link>
          )}
          {(status === "posted" || status === "on_hold") && (
            <Link role="menuitem" className="rmenu-item" href={`/dashboard/school/postings/${postingId}/edit`}>
              Edit this posting
            </Link>
          )}
          {items.map((it) => {
            if (it.to === "closed") {
              return (
                <button key={it.to} type="button" role="menuitem" className="rmenu-item"
                        onClick={() => setConfirming(true)}>
                  {it.label}
                </button>
              );
            }
            return (
              <form key={it.to} action={action}>
                <input type="hidden" name="postingId" value={postingId} />
                <input type="hidden" name="to" value={it.to} />
                <button type="submit" role="menuitem" className="rmenu-item" disabled={pending}>
                  {it.label}
                  {it.hint && <span className="rmenu-hint">{it.hint}</span>}
                </button>
              </form>
            );
          })}
          <form action={dupAction}>
            <input type="hidden" name="postingId" value={postingId} />
            <button type="submit" role="menuitem" className="rmenu-item" disabled={dupPending}>
              {dupPending ? "Copying…" : "Duplicate as a new draft"}
              <span className="rmenu-hint">A copy to edit. Dates are left blank.</span>
            </button>
          </form>
          </>
        ) : (
          <form action={action} className="rmenu-confirm">
            <input type="hidden" name="postingId" value={postingId} />
            <input type="hidden" name="to" value="closed" />
            <strong>Close &ldquo;{title}&rdquo;?</strong>
            <p>
              {openCount === 0
                ? "Nobody is waiting in it, so nothing else changes. It moves to the archive."
                : `${openCount} ${openCount === 1 ? "person is" : "people are"} still in its pipeline. Each will be moved to “Not taken forward” and told: “This job has closed.”`}
            </p>
            <div className="rmenu-confirm-row">
              <button type="submit" className="btn btn-accent" disabled={pending}>
                {pending ? "Closing…" : openCount === 0 ? "Close posting" : `Close and answer ${openCount}`}
              </button>
              <button type="button" className="btn btn-quiet" onClick={() => setConfirming(false)}>
                Back
              </button>
            </div>
          </form>
        )}
        {(state ?? dupState) && <p className="rmenu-err" role="alert">{(state ?? dupState)!.error}</p>}
      </div>
    </details>
  );
}

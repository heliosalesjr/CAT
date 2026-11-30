"use client";

import { useState } from "react";

/**
 * The five people who have waited longest, and an honest edge.
 *
 * A list that simply stops at five tells you nothing about what is under it;
 * a list that shows forty buries the rest of the dashboard. So the sixth row
 * is cut off mid-height behind a fade — the one affordance that says "this
 * continues" without anybody having to write it — and the button says how
 * many there are so the decision to open it is an informed one.
 *
 * The rows themselves are rendered on the server and handed in as children:
 * this component owns how much of them is visible and nothing about what they
 * say. Expanding is state, not a fetch, because the rows are already here —
 * a spinner for data the browser is holding is a lie about who is waiting.
 */
export function WaitingOnYou({
  total,
  loaded,
  children,
}: {
  /** Everybody waiting, which may be more than was fetched. */
  total: number;
  /** How many rows are actually in `children`. */
  loaded: number;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const hidden = total - 5;

  return (
    <>
      <ol className="panel panel-rows queue" data-peeking={!open || undefined}>
        {children}
      </ol>

      {total > 5 && (
        <div className="queue-more">
          <button type="button" className="btn btn-quiet" onClick={() => setOpen(!open)}>
            {open
              ? "Show the five who have waited longest"
              : `See all ${total} waiting`}
          </button>
          {open && loaded < total && (
            <span className="readout">
              Showing the {loaded} who have waited longest. The rest are in each
              role&rsquo;s pipeline.
            </span>
          )}
          {!open && (
            <span className="readout">
              {hidden} more behind {hidden === 1 ? "them" : "these"}, in the same
              order
            </span>
          )}
        </div>
      )}
    </>
  );
}

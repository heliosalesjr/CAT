import Link from "next/link";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { currentActor, currentIdentity } from "@/lib/session";
import { safeNext } from "@/lib/next-path";
import { schoolOptionsForEmail } from "@/lib/signup";
import { CandidateFinish } from "./CandidateFinish";
import { SchoolFinish } from "./SchoolFinish";

export const metadata: Metadata = {
  title: "Finish signing up — Class Act Talent",
};

/**
 * Where the magic link lands.
 *
 * The `as` parameter is a hint and nothing more — it came back from a URL the
 * person could have edited. What decides the screen is the state: whether
 * anybody is signed in, whether they already have a profile, and for a school
 * user what their own email domain says. The hint only breaks the tie for
 * somebody who has none of those yet, and the worst it can do is show the
 * wrong form to a person who can go back and pick again.
 */
/** Where each kind of actor belongs once signup is behind them. */
const HOME = {
  candidate: "/dashboard/teacher",
  school_user: "/dashboard/school",
  platform_user: "/admin",
} as const;

export default async function FinishPage({ searchParams }: PageProps<"/signup/finish">) {
  const { as, next } = await searchParams;

  const identity = await currentIdentity();
  if (!identity?.email) {
    return (
      <div className="su-card">
        <h1 className="display-md">That link has expired</h1>
        <p className="body measure">
          Sign-in links last fifteen minutes and work once. Nothing was lost —
          nothing is stored until a profile is created.
        </p>
        <div className="su-actions">
          {/* Whoever had picked a side was signing up, so send them back to
              the door that asks it. Everybody else came through /login, where
              one field is the whole form. */}
          <Link className="su-btn" href={chose(as) ? "/signup" : "/login"}>
            Start again
          </Link>
        </div>
      </div>
    );
  }

  // Already finished — this was a sign-in, not a signup. Decision 9 means
  // there is exactly one home to fall back to, and a remembered destination
  // wins over it so that bouncing off a page and coming back lands there.
  //
  // It is not checked against the actor on purpose: `/admin` reached by a
  // candidate renders the page that explains why it is not theirs, which is a
  // better answer than being silently rerouted to a dashboard.
  const actor = await currentActor();
  if (actor) {
    redirect(safeNext(next) ?? HOME[actor.type]);
  }

  if (as === "school") {
    const { matches, outcome } = await schoolOptionsForEmail(identity.email);
    return <SchoolFinish email={identity.email} matches={matches} outcome={outcome} />;
  }

  if (as === "candidate") return <CandidateFinish email={identity.email} />;

  /**
   * Signed in, no profile, and no hint: this address came through `/login` and
   * turns out to be new here. `/login` asks one thing on purpose, so the side
   * question arrives now — the first moment it is actually needed.
   *
   * Falling through to `CandidateFinish` was the cheaper branch and the wrong
   * one. The hint is "a hint and nothing more" when it is present; absent, it
   * is not a tie to break, and guessing would hand a head of school a
   * teacher's form with no sign that a choice had been made for them.
   */
  const keep = safeNext(next);
  const pick = (side: "candidate" | "school") =>
    `/signup/finish?as=${side}${keep ? `&next=${encodeURIComponent(keep)}` : ""}`;

  return (
    <div className="su-card">
      <span className="label label-teal">One more thing</span>
      <h1 className="display-md" style={{ marginBlock: "10px 12px" }}>
        Which side are you on?
      </h1>
      <p className="body measure">
        <strong>{identity.email}</strong> is new here, so there is no account to
        sign in to yet — but the address is proved, which is the hard part. This
        decides what we ask next, and not much else: the two sides of this
        platform never see the same screens.
      </p>
      <div className="su-actions">
        <Link className="su-btn" href={pick("candidate")}>
          I work in education
        </Link>
        <Link className="su-btn su-btn-quiet" href={pick("school")}>
          I hire for a school
        </Link>
      </div>
    </div>
  );
}

/** Whether a side was chosen, narrowed off the raw search param. */
function chose(as: unknown): boolean {
  return as === "candidate" || as === "school";
}

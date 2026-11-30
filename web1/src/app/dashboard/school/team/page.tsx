import Link from "next/link";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { schoolUserHas } from "@/lib/db/actors";
import { one } from "@/lib/db/client";
import {
  grantsAt,
  openInvitesAt,
  peopleAt,
  permissionOrder,
  roleMatrix,
} from "@/lib/db/people";
import type { SchoolsRow } from "@/lib/db/schema";
import { currentActor } from "@/lib/session";
import { signInPath } from "@/lib/next-path";
import { TeamList } from "./TeamList";

export const metadata: Metadata = { title: "Your team — Class Act Talent" };
export const dynamic = "force-dynamic";

/**
 * Who is at the school, and the one screen that can change what they hold.
 *
 * It exists because `roleForJoiner` promises it: the first person at a school
 * arrives as HR and everybody after them as a coordinator, "elevated by an
 * admin who is already there". There was nowhere for that admin to do it, so
 * the promise was being kept with an UPDATE typed into psql.
 *
 * The gate is `manage_users` rather than the `hr` role, because 0002 lets a
 * per-person grant carry the permission without the role — and because the
 * database checks the same thing, so this page decides what is shown and
 * never what is allowed.
 */
export default async function PeoplePage() {
  const actor = await currentActor();
  if (!actor) redirect(signInPath("/dashboard/school/team"));
  if (actor.type !== "school_user") redirect("/dashboard/teacher");

  const [school, mayManage, people, invites, order, matrix, grants] = await Promise.all([
    one<SchoolsRow>(`SELECT * FROM schools WHERE id = $1`, [actor.schoolId]),
    schoolUserHas(actor.id, "manage_users"),
    peopleAt(actor.schoolId),
    openInvitesAt(actor.schoolId),
    permissionOrder(),
    roleMatrix(),
    grantsAt(actor.schoolId),
  ]);

  if (!mayManage) {
    return (
      <main className="dash-wrap">
        <div className="su-card">
          <h1 className="display-md">Roles are not yours to change</h1>
          <p className="body measure">
            Your role at {school.name} does not include <code>manage_users</code>.
            Whoever set the school up here holds it, and can change yours. If
            nobody at {school.name} does any more, we can put it back from our
            side — that is what the platform account is for.
          </p>
          <div className="su-actions">
            <Link className="btn btn-quiet" href="/dashboard/school">
              Back to the dashboard
            </Link>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="dash-wrap">
      <header className="dash-top">
        <div className="dash-ident">
          <Link href="/dashboard/school" className="readout pf-back">
            &larr; Back to your dashboard
          </Link>
          <h1>Your team at {school.name}</h1>
          <span className="readout">
            {people.length} {people.length === 1 ? "account" : "accounts"}
            {invites.length > 0 && ` · ${invites.length} invited`} · every change
            here is recorded against your name
          </span>
        </div>
      </header>

      <section className="dash-section">
        <TeamList
          people={people}
          invites={invites}
          meId={actor.id}
          schoolName={school.name}
          permissionOrder={order}
          roleMatrix={matrix}
          grants={grants}
        />
        <p className="su-note" style={{ marginTop: 18 }}>
          <strong>One of you has to keep user administration.</strong> The last
          account that holds it cannot give it up here — promote somebody else
          first, and the change will go through.
        </p>
      </section>
    </main>
  );
}

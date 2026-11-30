import Link from "next/link";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { schoolUserHas } from "@/lib/db/actors";
import { one } from "@/lib/db/client";
import { campusesAt } from "@/lib/db/school-profile";
import type { SchoolsRow } from "@/lib/db/schema";
import { currentActor } from "@/lib/session";
import { signInPath } from "@/lib/next-path";
import { SchoolForm } from "./SchoolForm";

export const metadata: Metadata = { title: "Your school — Class Act Talent" };
export const dynamic = "force-dynamic";

/**
 * The school's own page, which until now did not exist: the record was
 * created at signup and only a migration could change it afterwards.
 *
 * The gate is `edit_school` (0029), not a role and not a rank. The ask was
 * "the person with most status among the users", and status is not a thing
 * this schema has — what it has is a permission, which starts with HR and can
 * be handed to exactly one other person through the team screen without
 * handing them the team as well.
 */
export default async function SchoolProfilePage() {
  const actor = await currentActor();
  if (!actor) redirect(signInPath("/dashboard/school/profile"));
  if (actor.type !== "school_user") redirect("/dashboard/teacher");

  const [school, mayEdit, campuses] = await Promise.all([
    one<SchoolsRow>(`SELECT * FROM schools WHERE id = $1`, [actor.schoolId]),
    schoolUserHas(actor.id, "edit_school"),
    campusesAt(actor.schoolId),
  ]);

  if (!mayEdit) {
    return (
      <main className="dash-wrap">
        <div className="su-card">
          <h1 className="display-md">The school page is not yours to change</h1>
          <p className="body measure">
            Your role at {school.name} does not include <code>edit_school</code>.
            One person there holds it — whoever set the school up — and they can
            pass it to you from the team screen without giving up anything else.
          </p>
          <div className="su-actions">
            <Link className="btn btn-quiet" href="/dashboard/school">
              Back to your dashboard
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
          <h1>{school.name}</h1>
          <span className="readout">
            {school.verificationStatus === "verified"
              ? "Verified · candidates see this beside every role you open"
              : "Awaiting verification · nothing here is public yet"}
          </span>
        </div>
      </header>

      <SchoolForm school={school} campuses={campuses} />
    </main>
  );
}

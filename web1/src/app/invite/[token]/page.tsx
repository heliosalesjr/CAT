import Link from "next/link";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { acceptInvite } from "@/lib/db/schools";
import { currentActor, currentIdentity } from "@/lib/session";
import { signInPath } from "@/lib/next-path";

export const metadata: Metadata = { title: "You have been invited — Class Act Talent" };
export const dynamic = "force-dynamic";

/**
 * Where an invite link lands.
 *
 * The token in the URL proves somebody at the school sent this, and the
 * sign-in proves who is holding it — 0016 wants both, and takes the identity
 * from the session rather than from the link, so a forwarded email cannot
 * create an account in somebody else's name.
 *
 * Accepting is a POST, not this page's render. A GET that writes is a smell
 * even when the write is single-use, and a link preview that quietly burns an
 * invite is exactly the bug that teaches you why.
 */
export default async function InvitePage({ params }: PageProps<"/invite/[token]">) {
  const { token } = await params;

  const identity = await currentIdentity();
  if (!identity) redirect(signInPath(`/invite/${token}`));

  // Already somebody here. One identity is exactly one actor (decision 9), so
  // there is nothing to accept — and saying which actor they are is more use
  // than a refusal.
  const actor = await currentActor();
  if (actor) {
    const home =
      actor.type === "candidate"
        ? "/dashboard/teacher"
        : actor.type === "platform_user"
          ? "/admin"
          : "/dashboard/school";
    return (
      <div className="su-card">
        <h1 className="display-md">This address already has an account</h1>
        <p className="body measure">
          You are signed in as <strong>{identity.email}</strong>, and an invite
          can only create an account that does not exist yet. If the invite was
          for a colleague, send them the link — it has not been used.
        </p>
        <div className="su-actions">
          <Link className="su-btn" href={home}>
            Go to your dashboard
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="su-card">
      <span className="label label-teal">Invited</span>
      <h1 className="display-md" style={{ marginBlock: "10px 0" }}>
        Join your colleagues
      </h1>
      <p className="body measure">
        Somebody at the school invited <strong>{identity.email}</strong>. Accepting
        creates your account there, already confirmed — they vouched for you, so
        nothing is waiting on us.
      </p>
      <AcceptForm token={token} />
      <p className="readout">
        The link works once, and stops working fourteen days after it was sent.
      </p>
    </div>
  );
}

/** The write, as a form action on the server. */
function AcceptForm({ token }: { token: string }) {
  async function accept(form: FormData) {
    "use server";
    const identity = await currentIdentity();
    if (!identity) redirect(signInPath(`/invite/${token}`));
    if (await currentActor()) redirect("/dashboard/school");

    await acceptInvite({
      token,
      authUserId: identity.id,
      firstName: String(form.get("firstName") ?? "").trim() || undefined,
      lastName: String(form.get("lastName") ?? "").trim() || undefined,
      title: String(form.get("title") ?? "").trim() || undefined,
    });
    redirect("/dashboard/school");
  }

  return (
    <form action={accept} className="su-fields">
      <div className="su-fields two">
        <label className="su-field">
          <span>First name</span>
          <input name="firstName" autoComplete="given-name" />
        </label>
        <label className="su-field">
          <span>Last name</span>
          <input name="lastName" autoComplete="family-name" />
        </label>
      </div>
      <label className="su-field">
        <span>Your title</span>
        <input name="title" placeholder="Head of Secondary" />
      </label>
      <div className="su-actions">
        <button className="su-btn" type="submit">
          Accept and join
        </button>
      </div>
    </form>
  );
}

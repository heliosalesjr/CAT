import Link from "next/link";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { one } from "@/lib/db/client";
import { permissionsFor, schoolUserHas } from "@/lib/db/actors";
import { postingsForList, type ListedPosting } from "@/lib/db/postings";
import type { SchoolsRow } from "@/lib/db/schema";
import { currentActor } from "@/lib/session";
import { signInPath } from "@/lib/next-path";
import { draftProgress } from "@/lib/posting-fields";
import { RoleMenu } from "./RoleMenu";

export const metadata: Metadata = { title: "Your job postings — Class Act Talent" };
export const dynamic = "force-dynamic";

const STATUS_WORD: Record<string, string> = {
  posted: "Live", draft: "Draft", on_hold: "Paused", closed: "Closed", archived: "Archived",
};

/** The five statuses, as four places a role can be. */
const TABS = [
  { id: "live", label: "Live", statuses: ["posted"] },
  { id: "drafts", label: "Drafts", statuses: ["draft"] },
  { id: "paused", label: "Paused", statuses: ["on_hold"] },
  { id: "archive", label: "Archive", statuses: ["closed", "archived"] },
] as const;
type TabId = (typeof TABS)[number]["id"];

const EMPTY: Record<TabId, string> = {
  live: "Nothing is live. A job posting is the first thing a candidate sees of your school, so this is where it starts.",
  drafts: "No drafts. Start a posting and choose “Save as a draft” to keep it here until it is ready.",
  paused: "Nothing is paused.",
  archive: "Nothing here yet. Postings you close end up here, with who applied and who was hired.",
};

const day = (d: Date | null) =>
  d ? new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : null;

export default async function PostingsPage({
  searchParams,
}: PageProps<"/dashboard/school/postings">) {
  const actor = await currentActor();
  if (!actor) redirect(signInPath("/dashboard/school/postings"));
  if (actor.type !== "school_user") redirect("/dashboard/teacher");
  // Unconfirmed at this school means no permissions at all, and nothing about
  // it to read. The dashboard is where that is explained.
  if ((await permissionsFor(actor.id)).length === 0) redirect("/dashboard/school");

  const sp = (await searchParams) as Record<string, string | undefined>;
  const [school, postings, canPost] = await Promise.all([
    one<SchoolsRow>(`SELECT * FROM schools WHERE id = $1`, [actor.schoolId]),
    postingsForList(actor.schoolId),
    schoolUserHas(actor.id, "post_jobs"),
  ]);

  const countIn = (t: (typeof TABS)[number]) =>
    postings.filter((p) => (t.statuses as readonly string[]).includes(p.status)).length;
  const requested = TABS.find((t) => t.id === sp.tab);
  // Land on Live when there is something live, otherwise on wherever the work is.
  const tab = requested ?? TABS.find((t) => countIn(t) > 0 && t.id !== "archive") ?? TABS[0];

  const q = (sp.q ?? "").trim().toLowerCase();
  const inTab = postings.filter((p) => (tab.statuses as readonly string[]).includes(p.status));
  const shown = q ? inTab.filter((p) => p.title.toLowerCase().includes(q)) : inTab;

  const justMade = postings.find((p) => p.id === sp.created);
  const moved = postings.find((p) => p.id === sp.moved);
  const answered = Number(sp.answered ?? 0);

  // The archive is long and only gets longer, so it is read by year.
  const groups: { label: string; rows: ListedPosting[] }[] = [];
  if (tab.id === "archive") {
    const key = (p: ListedPosting) =>
      String(new Date(p.closedAt ?? p.updatedAt).getUTCFullYear());
    const sorted = [...shown].sort(
      (a, b) => +new Date(b.closedAt ?? b.updatedAt) - +new Date(a.closedAt ?? a.updatedAt),
    );
    for (const p of sorted) {
      const g = groups.find((x) => x.label === key(p));
      if (g) g.rows.push(p);
      else groups.push({ label: key(p), rows: [p] });
    }
  } else if (shown.length) {
    groups.push({ label: "", rows: shown });
  }

  return (
    <main className="dash-wrap">
      <header className="dash-top">
        <div className="dash-ident">
          <Link href="/dashboard/school" className="readout pf-back">
            &larr; Back to the dashboard
          </Link>
          <h1>Your job postings</h1>
          <span className="readout">
            {school.name} · {school.verificationStatus === "verified" ? "verified" : "awaiting verification"}
          </span>
        </div>
        <Link className="btn btn-accent" href="/dashboard/school/postings/new">
          New job posting
        </Link>
      </header>

      {justMade && (
        <p className="note">
          <strong>{justMade.title}</strong> is saved as{" "}
          {STATUS_WORD[justMade.status]?.toLowerCase() ?? justMade.status}.
          {justMade.status === "posted"
            ? " Candidates can see it now."
            : " Nobody outside your school can see it yet."}
        </p>
      )}
      {moved && (
        <p className="note" role="status">
          <strong>{moved.title}</strong> is now {STATUS_WORD[moved.status]?.toLowerCase()}.
          {answered > 0 &&
            ` ${answered} ${answered === 1 ? "candidate was" : "candidates were"} told the job has closed.`}
        </p>
      )}

      <nav className="rtabs" aria-label="Postings by status">
        {TABS.filter((t) => t.id !== "paused" || countIn(t) > 0 || tab.id === "paused").map((t) => (
          <Link
            key={t.id}
            href={`?tab=${t.id}`}
            className="rtab"
            aria-current={t.id === tab.id ? "page" : undefined}
          >
            {t.label}
            <span className="rtab-n num">{countIn(t)}</span>
          </Link>
        ))}
      </nav>

      {tab.id === "archive" && inTab.length > 5 && (
        <form className="rsearch" action="" method="get" role="search">
          <input type="hidden" name="tab" value="archive" />
          <label className="sr-only" htmlFor="rq">Search the archive</label>
          <input id="rq" name="q" type="search" defaultValue={sp.q ?? ""}
                 placeholder="Search the archive by title" />
        </form>
      )}

      {shown.length === 0 ? (
        <section className="dash-section">
          <p className="queue-clear">{q ? `No archived posting matches “${sp.q}”.` : EMPTY[tab.id]}</p>
        </section>
      ) : (
        groups.map((g) => (
          <section key={g.label || tab.id} className="dash-section rgroup">
            {g.label && <span className="label">{g.label}</span>}
            <ul className="panel panel-rows">
              {g.rows.map((p) => (
                <Row key={p.id} p={p} tab={tab.id} canPost={canPost} />
              ))}
            </ul>
          </section>
        ))
      )}
    </main>
  );
}

function Row({ p, tab, canPost }: { p: ListedPosting; tab: TabId; canPost: boolean }) {
  const state = tab === "live" ? "live" : tab === "paused" ? "over" : "quiet";
  return (
    <li className="lrow rrow" data-state={state} data-tab={tab}>
      <span className="lrow-body">
        <span className="lrow-title">
          <Link className="row-link"
                href={tab === "drafts" ? `/dashboard/school/postings/${p.id}/edit` : `/dashboard/school/postings/${p.id}`}>{p.title}</Link>
          {tab !== "live" && (
            <span className={`chip chip-${p.status === "posted" ? "positive" : p.status === "draft" || p.status === "on_hold" ? "caution" : "neutral"}`}>
              {STATUS_WORD[p.status] ?? p.status}
            </span>
          )}
          {p.owedCount > 0 && tab === "live" && (
            <span className="chip chip-caution">{p.owedCount} waiting on you</span>
          )}
        </span>

        {tab === "drafts" ? (
          <>
            <span className="lrow-meta">Saved {day(p.updatedAt)} · nobody outside your school can see it</span>
            <DraftBar p={p} />
          </>
        ) : tab === "archive" ? (
          <span className="lrow-meta">
            {p.postedAt ? `Ran ${day(p.postedAt)} – ${day(p.closedAt ?? p.updatedAt)}` : `Closed ${day(p.closedAt ?? p.updatedAt)}`}
            {p.hiredTotal > 0 && ` · ${p.hiredTotal} hired`}
          </span>
        ) : (
          <span className="lrow-meta">
            {p.openCount} in the pipeline
            {p.applyByDate && ` · closes ${p.applyByDate}`}
            {tab === "paused" && " · hidden from candidates"}
          </span>
        )}
      </span>

      <span className="lrow-side">
        {tab === "drafts" && (
          <Link className="btn btn-quiet" href={`/dashboard/school/postings/${p.id}/edit`}>
            Continue
          </Link>
        )}
        {tab !== "drafts" && (
          <>
            <span className="lrow-fig">{p.applicationCount}</span>
            <span className="readout">application{p.applicationCount === 1 ? "" : "s"}</span>
          </>
        )}
        <RoleMenu postingId={p.id} title={p.title} status={p.status}
                  openCount={p.openCount} canPost={canPost} />
      </span>
    </li>
  );
}

/**
 * How far along a draft is, and the next things to add. The bar is the same
 * one the shortlist uses (and grows the same way); it turns green only at
 * 100, so a green bar means there is nothing left to suggest.
 */
function DraftBar({ p }: { p: ListedPosting }) {
  const { percent, missing, blocking } = draftProgress(p);
  const next = missing.slice(0, 2).join(", ");
  const more = missing.length - 2;
  return (
    <span className="dbar" data-done={percent === 100 || undefined}>
      <span className="bar" data-grow role="img" aria-label={`Draft ${percent}% filled in`}>
        <span style={{ width: `${percent}%` }} />
      </span>
      <span className="readout">
        <b className="num">{percent}%</b>
        {missing.length === 0
          ? " filled in — nothing left to add"
          : ` filled in · add ${next}${more > 0 ? ` and ${more} more` : ""}`}
      </span>
      {blocking.length > 0 && (
        <span className="chip chip-caution dbar-block">
          Needs {blocking.join(" and ")} to publish
        </span>
      )}
    </span>
  );
}

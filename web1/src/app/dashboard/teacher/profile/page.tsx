import Link from "next/link";
import { Contours } from "@/components/Contours";
import { Avatar } from "@/components/dashboard/Avatar";
import { ProfileForm } from "@/components/dashboard/ProfileForm";
import {
  candidateById,
  degreesFor,
  partnerEmailFor,
  documentsFor,
  practiceOptions,
  referencesFor,
  roleFamiliesFor,
} from "@/lib/db/candidates";
import {
  getCandidate,
  getCandidateDocuments,
  getCandidateReferences,
  getCandidateRecord,
  getCandidateSummary,
} from "@/lib/dashboard-data";
import { currentActor } from "@/lib/session";
import { saveProfile } from "./actions";

export const metadata = { title: "Your profile — Class Act Talent" };
export const dynamic = "force-dynamic";

const VIEWS: Record<string, string> = { daniel: "tch_0001", blocked: "tch_0009" };

/**
 * Two paths into the same form.
 *
 * Signed in as a candidate, it is their own record and it saves. Otherwise it
 * is the `?view=` demo — the sample bundle, read-only — which is kept because
 * it shows the product to a school without anybody creating an account, and
 * that is worth money in a sales conversation. The form is the same component
 * either way; what differs is where the values come from and whether a save
 * action was handed in.
 */
export default async function ProfilePage({
  searchParams,
}: PageProps<"/dashboard/teacher/profile">) {
  const actor = await currentActor();

  // The vocabulary comes from practice_catalog in both paths. A picker that
  // offers only catalogued values is what keeps "Maths" from ever being typed.
  const [subjectOptions, specialismOptions] = await Promise.all([
    practiceOptions("subject"),
    practiceOptions("specialism"),
  ]);
  const options = {
    subjectOptions: subjectOptions.map((o) => ({ id: o.id, label: o.label })),
    specialismOptions: specialismOptions.map((o) => ({ id: o.id, label: o.label })),
  };

  if (actor?.type === "candidate") {
    const [candidate, families, degrees, partnerEmail, documents, references] =
      await Promise.all([
        candidateById(actor.id),
        roleFamiliesFor(actor.id),
        degreesFor(actor.id),
        partnerEmailFor(actor.id),
        documentsFor(actor.id),
        referencesFor(actor.id),
      ]);
    if (!candidate) throw new Error(`signed in as a candidate that is gone: ${actor.id}`);

    const name = `${candidate.firstName} ${candidate.lastName}`;
    return (
      <main className="dash-wrap">
        <Header
          name={name}
          hasPhoto={Boolean(candidate.avatarUrl)}
          completeness={candidate.profileCompleteness}
          backHref="/dashboard/teacher"
        />
        <ProfileForm
          // The degrees ride in with the row because the form reads every
          // field the same way; they are a table, not a column (0023), and
          // `setDegrees` is what saves them.
          profile={
            { ...candidate, degrees, partnerEmail } as unknown as Record<string, unknown>
          }
          documents={documents}
          references={references}
          roleFamilies={families}
          save={saveProfile}
          {...options}
        />
      </main>
    );
  }

  const { view = "daniel" } = (await searchParams) as { view?: string };
  const candidateId = VIEWS[view] ?? VIEWS.daniel;
  const t = getCandidate(candidateId);
  const summary = getCandidateSummary(candidateId);

  return (
    <main className="dash-wrap">
      <Header
        name={`${t.firstName} ${t.lastName}`}
        hasPhoto={Boolean(t.avatarUrl)}
        completeness={summary.profileCompleteness}
        backHref={`/dashboard/teacher?view=${view}`}
      />
      <ProfileForm
        profile={getCandidateRecord(candidateId)}
        documents={getCandidateDocuments(candidateId)}
        references={getCandidateReferences(candidateId)}
        roleFamilies={[]}
        {...options}
      />
    </main>
  );
}

/** Below this a candidate is not ranked at all, only listed separately. */
const THRESHOLD = 70;

/**
 * Identity, the photograph and how far the profile has got.
 *
 * The photo used to be stated twice — once here as the identity square, once
 * again as a section of the form — and on a new account both were the same
 * empty placeholder, stacked. One slot, with the control and the reason for
 * filling it beside it, says everything the two said.
 *
 * The band is where this screen takes its colour. The dashboard that sends
 * people here opens on a readiness ring; the screen they arrive at had the
 * same number set as a grey caption, which made the one thing worth acting on
 * the quietest thing on the page. Same measure, same palette, and the terrain
 * behind it is the sheet every other surface in the product is cropped from.
 */
function Header({
  name,
  hasPhoto,
  completeness,
  backHref,
}: {
  name: string;
  hasPhoto: boolean;
  completeness: number;
  backHref: string;
}) {
  const ranked = completeness >= THRESHOLD;

  return (
    <header className="dash-top pf-top">
      {/* One crop of the shared terrain, still. The drifting version belongs
          to the empty state, where ambient motion is the whole point; here
          there is content to read and it would only compete. */}
      <div className="pf-terrain" aria-hidden="true">
        <Contours viewBox="0 30 1200 740" strokeWidth={1} />
      </div>

      <div className="tc-ident pf-ident">
        <Avatar name={name} size={84} missing={!hasPhoto} flag={false} />
        <div className="dash-ident">
          <Link href={backHref} className="readout pf-back">
            &larr; Back to your applications
          </Link>
          <h1>Your profile</h1>
          <p className="pf-portrait-note">
            <span className={`chip ${hasPhoto ? "chip-positive" : "chip-caution"}`}>
              {hasPhoto ? "Photo on file" : "+4 points"}
            </span>
            {hasPhoto
              ? "Schools see this photograph beside your name on every shortlist they open."
              : "Without a photograph, schools see a blank square beside your name on every shortlist they open."}
          </p>
          <span className="pf-portrait-act">
            <button type="button" className="btn btn-quiet" disabled>
              {hasPhoto ? "Replace photo" : "Add a photo"}
            </button>
            <span className="readout">Uploads are not built yet</span>
          </span>
        </div>
      </div>

      <div className="pf-ready" data-ranked={ranked || undefined}>
        <span className="pf-ready-fig">
          <span className="fig">{completeness}</span>
          <span className="readout">% complete</span>
        </span>
        {/* The fill is scaled, not widened, so a save moves it without
            relaying out the band — the same device the section bars use. */}
        {/* The figure and the sentence already say it; the bar is the same
            fact drawn, so a screen reader hears it once. */}
        <span className="bar pf-ready-track" aria-hidden="true">
          <span
            className="pf-ready-fill"
            style={{ transform: `scaleX(${Math.min(completeness, 100) / 100})` }}
          />
          <span className="pf-ready-mark" style={{ left: `${THRESHOLD}%` }} />
        </span>
        <span className="pf-ready-say">
          {ranked
            ? `Above the ${THRESHOLD}% a school's ranking needs`
            : `Schools rank from ${THRESHOLD}%. Below it you are listed apart, not scored low.`}
        </span>
      </div>
    </header>
  );
}

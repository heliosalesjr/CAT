import type { Metadata } from "next";
import { CONTACT, LegalPage, OPERATOR, type LegalSection } from "@/components/LegalPage";

/* Every sentence here is a claim about what the code does. When the code
   changes (uploads, references, email, export, deletion), change it here. */

export const metadata: Metadata = {
  title: "Privacy — Class Act Talent",
  robots: { index: false }, // until counsel has seen it
};

const sections: LegalSection[] = [
  {
    id: "who",
    title: "Who we are",
    body: <p>Class Act Talent is run by {OPERATOR}. For anything about your data, write to {CONTACT}.</p>,
  },
  {
    id: "collect",
    title: "What we collect",
    body: (
      <>
        <p>From everybody: your email address, which is also how you sign in.</p>
        <p>From teachers and other candidates, what you put in your profile:</p>
        <ul>
          <li>your name, short bio, LinkedIn and personal website;</li>
          <li>date of birth and gender;</li>
          <li>nationality, the passports you hold and your languages;</li>
          <li>where you work now, where you have worked and where you would move;</li>
          <li>your subjects, curricula, experience, coaching, degrees and certificate;</li>
          <li>salary expectation and availability;</li>
          <li>
            whether a partner or children would move with you, and your partner&rsquo;s
            account if you link it;
          </li>
          <li>the jobs you apply to and what happens to each application.</li>
        </ul>
        <p>
          From schools: details of the institution and its campuses, the people on
          its team and what each may do, and its job postings.
        </p>
        <p>Uploading documents, photos and videos is not available yet.</p>
      </>
    ),
  },
  {
    id: "see",
    title: "What a school sees",
    body: (
      <>
        <p>A school sees your profile only if you have applied to one of its postings. It sees:</p>
        <ul>
          <li>your name, bio, current school, city and country;</li>
          <li>your subjects, grade levels, curricula, degrees, certificate and experience;</li>
          <li>your languages, coaching, availability and LinkedIn;</li>
          <li>where your application stands, and its ranking.</li>
        </ul>
        <p>
          The profile it reads does not show your date of birth, gender, passports,
          family or salary expectation. Some of these still affect the result, as
          described below.
        </p>
      </>
    ),
  },
  {
    id: "ranking",
    title: "How applications are ordered",
    body: (
      <>
        <p>
          Applications are scored by fixed rules against the criteria the school chose
          for the posting. No AI model is used. The school sees the score and a short
          note for each criterion. Holding a passport of the school&rsquo;s country can
          count in your favour where the school asks for local hires.
        </p>
        <p>
          A school may list nationalities it cannot hire for work-permit reasons. You
          are told before you apply.
        </p>
        <p>The ranking only changes the order. People at the school make the decisions.</p>
      </>
    ),
  },
  {
    id: "staff",
    title: "Our own access",
    body: <p>Our staff can access account data to verify schools and people and to run the service.</p>,
  },
  {
    id: "providers",
    title: "Who processes data for us",
    body: (
      <>
        <p>
          We plan to run the product on Google Cloud (hosting, in the United States),
          Neon (database) and Resend (email). Your data may therefore be processed
          outside your own country.
        </p>
        <p>
          We use cookies only to sign you in and keep you signed in. Some images on
          our home page are loaded from Unsplash, which receives your IP address when
          they load.
        </p>
        <p>We do not sell your data.</p>
      </>
    ),
  },
  {
    id: "your-data",
    title: "Your data: a copy, a correction, deletion",
    body: (
      <p>
        You can edit your profile at any time. To get a copy of your data, or to have
        your account deleted, write to {CONTACT}. There is no button for this yet.
        Some records may have to be kept where the law requires it, and we will tell
        you which.
      </p>
    ),
  },
];

export default function PrivacyPage() {
  return (
    <LegalPage
      title="Privacy"
      intro="What we collect, who sees it and what you can ask of us. This is a working draft, written while the product is being built."
      sections={sections}
    />
  );
}

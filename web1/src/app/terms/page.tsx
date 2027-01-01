import type { Metadata } from "next";
import Link from "next/link";
import { CONTACT, LegalPage, OPERATOR, Pending, type LegalSection } from "@/components/LegalPage";

export const metadata: Metadata = {
  title: "Terms — Class Act Talent",
  robots: { index: false }, // until counsel has seen it
};

const sections: LegalSection[] = [
  {
    id: "who",
    title: "The service",
    body: (
      <p>
        Class Act Talent connects international schools with teachers and other school
        staff. It is run by {OPERATOR}.
      </p>
    ),
  },
  {
    id: "accounts",
    title: "Accounts",
    body: (
      <>
        <p>
          Candidate accounts are free. You are responsible for the accuracy of what you
          put in your profile.
        </p>
        <p>
          People at a school have different permissions depending on what the school
          gives them. A school is responsible for who is on its team and for how they
          use the information candidates share.
        </p>
        <p>
          Nobody is charged today. School plans will be priced by total student
          enrolment, and agreed before any charge.
        </p>
      </>
    ),
  },
  {
    id: "verification",
    title: "Verification",
    body: (
      <p>
        We verify a school before its job postings go live. We do not yet check
        candidates&rsquo; references, qualifications or documents, so a school must make
        its own checks before hiring.
      </p>
    ),
  },
  {
    id: "promise",
    title: "What we do not promise",
    body: (
      <p>
        We do not guarantee a placement, a shortlist or a reply within any particular
        time. When a school ends an application, it must give a reason, and the
        candidate can read it.
      </p>
    ),
  },
  {
    id: "ending",
    title: "Ending it",
    body: <p>Either side can ask us to close an account by writing to {CONTACT}.</p>,
  },
  {
    id: "law",
    title: "Law and disputes",
    body: <p><Pending>governing law and courts, for counsel to decide</Pending></p>,
  },
  {
    id: "privacy",
    title: "Your data",
    body: (
      <p>
        How we handle it is described in the <Link className="link" href="/privacy">privacy page</Link>.
      </p>
    ),
  },
];

export default function TermsPage() {
  return (
    <LegalPage
      title="Terms of service"
      intro="A working draft, written while the product is being built."
      sections={sections}
    />
  );
}

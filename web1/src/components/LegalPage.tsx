import Link from "next/link";
import { Footer } from "./Footer";
import { Wordmark } from "./Wordmark";

/** What is still undecided, marked so nobody mistakes it for the real thing. */
export function Pending({ children }: { children: React.ReactNode }) {
  return <mark style={{ background: "var(--color-gold)", color: "var(--color-navy)" }}>[{children}]</mark>;
}

/** Who answers for the product, and where to write. Filled in once, here. */
export const OPERATOR = <Pending>legal name and country of the operator, to be confirmed</Pending>;
export const CONTACT = <Pending>privacy contact address, to be confirmed</Pending>;

export type LegalSection = { id: string; title: string; body: React.ReactNode };

export function LegalPage({
  title,
  intro,
  sections,
}: {
  title: string;
  intro: string;
  sections: LegalSection[];
}) {
  return (
    <>
      <header className="border-b border-[color:var(--color-rule)]">
        <div className="wrap flex h-[78px] items-center">
          <Link href="/">
            <Wordmark />
          </Link>
        </div>
      </header>
      <main className="flex-1">
        <article className="wrap py-14 md:py-20">
          <div style={{ maxWidth: "42em" }}>
            <p className="label label-teal">Draft · 1 January 2027 · not yet reviewed by a lawyer</p>
            <h1 className="display-md mt-4" style={{ fontSize: "clamp(2rem, 5vw, 3rem)" }}>
              {title}
            </h1>
            <p className="lede mt-5">{intro}</p>
            {sections.map((s) => (
              <section key={s.id} id={s.id} className="mt-12 scroll-mt-8">
                <h2 className="text-[20px] font-bold" style={{ fontFamily: "var(--font-display)" }}>
                  {s.title}
                </h2>
                <div className="body mt-3 space-y-3 [&_ul]:list-disc [&_ul]:pl-5">{s.body}</div>
              </section>
            ))}
          </div>
        </article>
      </main>
      <Footer />
    </>
  );
}

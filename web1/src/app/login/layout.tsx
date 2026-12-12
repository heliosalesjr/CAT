import Link from "next/link";
import { SessionBar } from "@/components/SessionBar";
import { Wordmark } from "@/components/Wordmark";
import "../signup/signup.css";

/**
 * The same quiet room signup and invite are in.
 *
 * The stylesheet is reached across routes the way `admin/layout.tsx` and
 * `invite/layout.tsx` already reach it, rather than moved somewhere neutral:
 * three importers of one sheet is the convention here, and renaming it would
 * touch three working routes to make this one read tidier.
 *
 * The session bar earns its place for the reason it does next door — somebody
 * arriving here while already signed in as somebody else is the normal case
 * while three sides are being tested from one browser, and the form would
 * otherwise silently belong to whoever was signed in last.
 */
export default function LoginLayout({ children }: LayoutProps<"/login">) {
  return (
    <div className="su wrap">
      <div className="su-top">
        <Link href="/" aria-label="Class Act Talent — home page">
          <Wordmark size="sm" />
        </Link>
        <Link className="su-back label link" href="/">
          <span aria-hidden="true">&larr;</span> Back to home
        </Link>
      </div>
      <SessionBar />
      {children}
    </div>
  );
}

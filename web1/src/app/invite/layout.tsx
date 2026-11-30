import Link from "next/link";
import { SessionBar } from "@/components/SessionBar";
import { Wordmark } from "@/components/Wordmark";
import "../signup/signup.css";

/**
 * The same room signup is in, and deliberately so: an invite ends in an
 * account being created, so it should look like the place accounts are
 * created rather than like a fourth design.
 *
 * The session bar matters here for the reason it matters there — somebody
 * opening an invite while signed in as somebody else needs to see that
 * before they act on it, not after.
 */
export default function InviteLayout({ children }: LayoutProps<"/invite">) {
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

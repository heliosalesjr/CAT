import Link from "next/link";
import { SessionBar } from "@/components/SessionBar";
import { Wordmark } from "@/components/Wordmark";
import "./signup.css";

// globals.css comes from the root layout; only the route-scoped sheet here,
// the same arrangement dashboard/layout.tsx uses.
//
// The bar matters most here: signing up as somebody else starts on this page
// while the previous session is still live, and without it the form silently
// belongs to whoever was signed in last.
//
// Signup has no Nav — it is deliberately a quiet room — but every screen in
// it is somewhere a person can arrive and decide not to continue: the side
// question, the two profile forms, an expired link. The way back out belongs
// in the layout so none of them is a dead end.
export default function SignupLayout({ children }: LayoutProps<"/signup">) {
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

import type { Metadata } from "next";
import { safeNext } from "@/lib/next-path";
import { currentIdentity } from "@/lib/session";
import { LoginForm } from "./LoginForm";

export const metadata: Metadata = {
  title: "Sign in — Class Act Talent",
  description: "Sign in with a link sent to your email.",
};

/**
 * The door for people who already have an account.
 *
 * Signup used to be both doors, because a magic link cannot tell a new address
 * from a returning one — the link finds out. But that is a fact about the
 * mechanism, not a reason to show the same screen: a returning person was
 * being shown "Which side are you on?", a three-step indicator and a page
 * titled "Create an account", none of which is about them.
 *
 * So the split is by intent rather than by what we know. This page asks the
 * one thing it needs; if the address turns out to be new, `/signup/finish`
 * asks the rest after the link. Signup keeps the side question, where it is
 * the actual first question.
 *
 * `next` is where somebody was bounced off. Saying so is the difference
 * between "you need to be signed in" and a sign-in page that looks like it
 * ignored the URL you typed.
 *
 * The signed-in state is a third heading rather than a redirect, and that is
 * the point of the page keeping its form. Sessions here are rows that outlive
 * a dev server restart, so arriving already signed in as somebody else is the
 * normal case while three sides are tested from one browser — the thing you
 * want then is to switch, not to be bounced to a dashboard you did not ask
 * for. What must not happen is the page greeting you with "Welcome back" over
 * a bar that already says who you are: two true-sounding statements that
 * contradict each other read as a bug, and did.
 */
export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const next = safeNext((await searchParams).next);
  const identity = await currentIdentity();

  return (
    <>
      <header style={{ maxWidth: "34rem", marginBottom: 28 }}>
        <span className="label label-teal">
          {identity ? "Already signed in" : "Sign in"}
        </span>
        <h1 className="display-md" style={{ marginBlock: "10px 12px" }}>
          {identity
            ? "Switch accounts"
            : next
              ? "You need to be signed in"
              : "Welcome back"}
        </h1>
        <p className="lede">
          {identity ? (
            <>
              This browser is already signed in as{" "}
              <strong>{identity.email ?? identity.id}</strong> — carry on from
              the bar above, or send a link to a different address to switch
              this browser over to it.
            </>
          ) : next ? (
            <>
              <code>{next}</code> is behind a sign-in. Use the address your
              account is on and the link will take you straight there.
            </>
          ) : (
            <>
              We send a link instead of asking you to remember a password. It
              lasts fifteen minutes and works once.
            </>
          )}
        </p>
      </header>
      <LoginForm next={next} />
    </>
  );
}

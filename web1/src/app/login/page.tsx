import type { Metadata } from "next";
import { safeNext } from "@/lib/next-path";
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
 */
export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const next = safeNext((await searchParams).next);

  return (
    <>
      <header style={{ maxWidth: "34rem", marginBottom: 28 }}>
        <span className="label label-teal">Sign in</span>
        <h1 className="display-md" style={{ marginBlock: "10px 12px" }}>
          {next ? "You need to be signed in" : "Welcome back"}
        </h1>
        <p className="lede">
          {next ? (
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

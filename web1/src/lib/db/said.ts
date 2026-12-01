import "server-only";

/**
 * What the database said, as a person can read it.
 *
 * Every rule in this schema is a `RAISE EXCEPTION` with a sentence written to
 * be shown — "that would leave Hangang International School with nobody who
 * can administer users", "a school has at least one campus". Postgres hands
 * them over prefixed with the function that raised them
 * (`school_user_set_role(...): `), which is noise to the person reading and
 * the only part of the message that is not for them.
 *
 * This was copied into six files, one per group of server actions, which is
 * six places to fix the day a prefix changes shape. The actions keep deciding
 * what to DO with a failure; this only decides how it reads.
 */
export function said(err: unknown): string {
  if (!(err instanceof Error)) return "That did not work.";
  return err.message.replace(/^[a-z_]+\([^)]*\):\s*/, "");
}

import "server-only";
import pg from "pg";
import type { Camelize } from "./schema.ts";

/**
 * The only place the application opens a connection.
 *
 * No ORM and no query builder — CLAUDE.md rules those out and the reasoning
 * holds: plain SQL is what keeps Neon today and Cloud SQL later a dump and a
 * restore. What this module adds is the two things plain `pg` gets wrong on
 * its own: honest types for three Postgres types, and snake_case rows arriving
 * as camelCase objects.
 */

/* ------------------------------------------------------------------ types */

/**
 * These three parsers and `db/types.mjs` have to agree. Change one and the
 * generated types start lying about what comes back.
 *
 * DATE (1082). A date with no time is a calendar date. node-postgres hands
 * back a `Date` at LOCAL midnight, so `available_from` of 2027-08-01 becomes
 * July 31st on a server west of UTC — a bug that only appears in deployment.
 * Kept as the 'YYYY-MM-DD' string Postgres sent.
 *
 * NUMERIC (1700). Parsed to a number because every numeric in this schema is
 * a small display value: a 0-5 rating, a day count with one decimal. Money is
 * `int` USD and never numeric. If a numeric money column is ever added, delete
 * this parser first — binary floating point is not a currency.
 *
 * INT8 (20) is deliberately NOT parsed. bigserial ids exceed what a JS number
 * holds exactly, nothing does arithmetic on them, and a string id is harmless.
 *
 * ENUM ARRAYS have no fixed oid, so they are registered below rather than
 * here. node-postgres parses `text[]` and knows nothing about `curriculum[]`,
 * and an unknown type is handed over as the literal Postgres sent:
 * `'{IB_DP,AP}'`, a string, where the generated type says `Curriculum[]`.
 * Nothing threw — the profile form read `Array.isArray(...) ? ... : []`,
 * rendered no curricula ticked, and the next save posted the empty list it
 * was showing and wiped the row. A type that lies quietly costs more than one
 * that is missing.
 */
pg.types.setTypeParser(1082, (v: string) => v);
pg.types.setTypeParser(1700, (v: string) => Number(v));

/* ------------------------------------------------------------------- pool */

const url = process.env.DATABASE_URL;

/**
 * Constructing a Pool opens nothing — node-postgres connects on the first
 * query — and that is what makes this safe to do at module load.
 *
 * It must stay that way. `next build` collects page data for the Auth.js route
 * handler, which imports this module, so anything that throws here fails the
 * build. A build has no business holding a database credential: it runs in CI
 * and in Cloud Run's source deploy, where `DATABASE_URL` is correctly absent.
 * A missing URL is therefore a runtime error, raised by the first query, with
 * a message that says what to do.
 */
function makePool(): pg.Pool {
  return new pg.Pool({
    connectionString: url,
    // Same rule as db/migrate.mjs and db/seed.mjs, so there is one answer to
    // "does this connection use TLS" across the whole project.
    ssl: !url || url.includes("localhost") ? undefined : { rejectUnauthorized: true },
    // Cloud Run scales to zero and runs many instances, so each one keeps a
    // small pool and lets Neon's pooler do the concentrating. A large max here
    // multiplies by instance count and exhausts the free tier's connections.
    max: 5,
    idleTimeoutMillis: 10_000,
    // Neon's free tier suspends the compute after a few minutes idle, and the
    // first connection afterwards pays for that wake on top of a TLS handshake
    // that is already ~1.5s from here. 5_000 sat below the total: every
    // connection opened against a sleeping compute died with "Connection
    // terminated due to connection timeout", and because a cold pool opens
    // several at once the whole first render after a break failed — in dev that
    // surfaced as a wall of SessionTokenError from the Auth.js adapter. The
    // wake is a one-off, so a generous ceiling costs nothing on the warm path:
    // a connection that is going to succeed still returns in about a second.
    connectionTimeoutMillis: 15_000,
  });
}

// `next dev` re-evaluates modules on every edit; without this each reload
// would leak a pool and the connection limit would be reached by lunchtime.
const globalForDb = globalThis as unknown as { __catPool?: pg.Pool };
export const pool: pg.Pool = globalForDb.__catPool ?? makePool();
if (process.env.NODE_ENV !== "production") globalForDb.__catPool = pool;

/* ------------------------------------------------------- enum array types */

/**
 * Every enum in this schema has an array type whose oid is assigned when the
 * migration runs, so it differs between databases and cannot be a constant.
 * They are discovered once per process and given the parser Postgres already
 * ships for `text[]` — array literal syntax is the same whatever the element
 * type, and an enum label arrives as its text.
 *
 * Discovered rather than listed, so an enum added in a later migration is
 * covered by the migration alone. It runs before the first query of the
 * process and is awaited by every path below; the lookup itself returns only
 * oids and names, which need no parser.
 */
/**
 * pg-types names only the builtins it chose to name, and neither `_text`
 * (1009) nor an enum's array oid is one of them — hence the cast, in one
 * place, rather than at each call.
 */
type Oid = Parameters<typeof pg.types.setTypeParser>[0];
const TEXT_ARRAY = 1009 as Oid;

let enumArrayParsers: Promise<void> | null = null;

function parseEnumArrays(): Promise<void> {
  enumArrayParsers ??= pool
    .query<{ oid: number }>(
      `SELECT t.typarray::int AS oid
       FROM   pg_type t
       JOIN   pg_namespace n ON n.oid = t.typnamespace
       WHERE  t.typtype = 'e' AND t.typarray <> 0 AND n.nspname = current_schema()`,
    )
    .then(({ rows }) => {
      const parseTextArray = pg.types.getTypeParser(TEXT_ARRAY, "text");
      for (const { oid } of rows) pg.types.setTypeParser(oid as Oid, parseTextArray);
    })
    .catch((err: unknown) => {
      // A failed lookup must not poison the process: the next query retries,
      // and the one that failed reports the real connection error.
      enumArrayParsers = null;
      throw err;
    });
  return enumArrayParsers;
}

/* --------------------------------------------------------------- querying */

type Row = Record<string, unknown>;

/**
 * The two ways a pool says "I could not get you a connection in time": the
 * wait for a free one ran out, or opening a new one did. Both are raised
 * BEFORE the statement leaves this process, which is the only reason a retry
 * is safe for a write as well as a read — nothing was sent, so nothing can
 * have happened twice. "Connection terminated unexpectedly" is deliberately
 * not here: that one can arrive mid-statement.
 */
const NEVER_SENT = [
  "timeout exceeded when trying to connect",
  "Connection terminated due to connection timeout",
];

/**
 * Neon's free tier suspends its compute when idle, and the first request after
 * a break opens a cold pool of connections against a database that is still
 * waking, several at once. Occasionally that outlasts `connectionTimeoutMillis`
 * and the page dies with a stack trace for something that was fine two seconds
 * later. One more try gets a second window, by which time the compute is up;
 * a second failure is a real outage and is reported as one.
 */
async function poolQuery<R extends pg.QueryResultRow = pg.QueryResultRow>(
  text: string,
  params: readonly unknown[],
): Promise<pg.QueryResult<R>> {
  try {
    return await pool.query<R>(text, params as unknown[]);
  } catch (err) {
    if (!(err instanceof Error) || !NEVER_SENT.some((m) => err.message.includes(m))) throw err;
    return await pool.query<R>(text, params as unknown[]);
  }
}

/** Called by everything that actually talks to the database. */
function assertConfigured(): void {
  if (!url) {
    throw new Error(
      "DATABASE_URL is not set. The app reads the database directly; " +
        "point it at a Neon branch (use the -pooler host) and restart.",
    );
  }
}

const camelKey = (k: string) => k.replace(/_([a-z0-9])/g, (_, c: string) => c.toUpperCase());

/**
 * Top-level keys only, and that restriction is load-bearing: `criterion_scores`
 * and `criterion_notes` are jsonb objects keyed by criterion id, and
 * `safeguarding_references` is one of those ids. Walking into them would
 * rename the data.
 */
function camelize<R extends Row>(row: R): Camelize<R> {
  const out: Row = {};
  for (const k in row) out[camelKey(k)] = row[k];
  return out as Camelize<R>;
}

export async function query<R extends Row>(
  text: string,
  params: readonly unknown[] = [],
): Promise<Camelize<R>[]> {
  assertConfigured();
  await parseEnumArrays();
  const result = await poolQuery<R>(text, params);
  return result.rows.map(camelize);
}

/** Exactly one row, or an error naming the query. Use for lookups by id. */
export async function one<R extends Row>(
  text: string,
  params: readonly unknown[] = [],
): Promise<Camelize<R>> {
  const rows = await query<R>(text, params);
  if (rows.length !== 1) {
    throw new Error(`expected exactly 1 row, got ${rows.length}: ${text.trim().slice(0, 120)}`);
  }
  return rows[0];
}

/** One row or null. Use where absence is a normal answer. */
export async function maybeOne<R extends Row>(
  text: string,
  params: readonly unknown[] = [],
): Promise<Camelize<R> | null> {
  const rows = await query<R>(text, params);
  if (rows.length > 1) {
    throw new Error(`expected at most 1 row, got ${rows.length}: ${text.trim().slice(0, 120)}`);
  }
  return rows[0] ?? null;
}

/** A single scalar — `SELECT school_user_has($1, $2)` and friends. */
export async function scalar<T>(text: string, params: readonly unknown[] = []): Promise<T> {
  assertConfigured();
  await parseEnumArrays();
  const result = await poolQuery(text, params);
  if (result.rows.length !== 1) {
    throw new Error(`expected exactly 1 row, got ${result.rows.length}`);
  }
  return Object.values(result.rows[0])[0] as T;
}

/**
 * Everything inside runs on one connection, in one transaction. Anything that
 * writes more than a single row belongs in here — not because the rows need
 * to arrive together, but because the triggers in 0016 and 0018 fire inside it
 * and a half-applied signup leaves a school user nobody verified.
 */
export async function tx<T>(fn: (c: pg.PoolClient) => Promise<T>): Promise<T> {
  assertConfigured();
  await parseEnumArrays();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

/** Inside a `tx`, where the caller holds the client. */
export async function txQuery<R extends Row>(
  client: pg.PoolClient,
  text: string,
  params: readonly unknown[] = [],
): Promise<Camelize<R>[]> {
  const result = await client.query<R>(text, params as unknown[]);
  return result.rows.map(camelize);
}

#!/usr/bin/env node
/**
 * Every custom property a stylesheet reads, checked against the ones in
 * scope on that stylesheet's own route.
 *
 * This exists because of a bug that nothing else in the project could catch.
 * `background: var(--surface-2)` where `--surface-2` is defined nowhere is
 * not an error: the declaration is invalid at computed-value time, the
 * browser drops it, and the element renders with no background at all. The
 * build passes, the types pass, the markup is valid, and four grounds had
 * simply never painted — one of them the chips on the candidate's own
 * profile form. Nobody notices until they look at the right screen and
 * happen to know what it should look like.
 *
 * It is the same shape of trap as the one STATUS.md records about class
 * names that match no rule on their route, and it wants the same answer: a
 * cheap check that runs on purpose rather than an eye that happens to pass.
 *
 *   npm run css:check
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const APP = join(dirname(fileURLToPath(import.meta.url)), "..", "src", "app");

/**
 * globals.css is loaded by the root layout, so its tokens are in scope
 * everywhere. Each route sheet adds its own on top — and travels no further,
 * which is the whole reason this is per route rather than one big pile.
 */
const GLOBAL = "globals.css";
const ROUTES = [
  ["dashboard/dashboard.css", "/dashboard"],
  ["signup/signup.css", "/signup and /invite"],
];

/**
 * Properties a stylesheet reads and a component sets, inline, on the element
 * itself. They are not missing; they arrive from TypeScript. Each one is
 * listed with who sets it, so a name that stops being set stops being
 * excused here too.
 */
const SET_IN_JS = new Map([
  ["--font-archivo", "next/font, in the root layout"],
  ["--font-googlesans", "next/font, in the root layout"],
  ["--font-display", "an alias of the two above, root layout"],
  ["--len", "Readiness: each arc's own length"],
  ["--c", "Readiness: the ring's circumference"],
  ["--draw-delay", "Readiness: the stagger between arcs"],
  ["--i", "Destination: the index of a character being animated"],
  ["--pan-x", "Hero and Destination: the terrain's pan"],
  ["--pan-y", "Hero and Destination: the terrain's pan"],
  ["--pan-s", "Hero: the terrain's scale"],
  ["--role", "TeamList: the colour of a row's role"],
]);

const read = (rel) => readFileSync(join(APP, rel), "utf8");
const defined = (css) => new Set([...css.matchAll(/(--[a-z0-9-]+)\s*:/g)].map((m) => m[1]));
const used = (css) => new Set([...css.matchAll(/var\(\s*(--[a-z0-9-]+)/g)].map((m) => m[1]));

const globalCss = read(GLOBAL);
const inScope = defined(globalCss);

let bad = 0;
for (const [rel, where] of [[GLOBAL, "every route"], ...ROUTES]) {
  const css = read(rel);
  const own = rel === GLOBAL ? new Set() : defined(css);
  const missing = [...used(css)]
    .filter((name) => !own.has(name) && !inScope.has(name) && !SET_IN_JS.has(name))
    .sort();

  if (missing.length) {
    bad += missing.length;
    console.error(`\n${rel} (${where}) reads ${missing.length} property it cannot see:`);
    for (const name of missing) {
      // Where it is read matters more than how often: one line number is
      // enough to find the rule.
      const line = css.slice(0, css.indexOf(`var(${name}`)).split("\n").length;
      console.error(`  ${name}  — first read at ${rel}:${line}`);
    }
  } else {
    console.log(`ok  ${rel} — every property it reads is in scope on ${where}`);
  }
}

if (bad) {
  console.error(
    `\n${bad} undefined propert${bad === 1 ? "y" : "ies"}. An undefined var makes the whole\n` +
      "declaration invalid, so the rule simply does not apply — define it, point it at\n" +
      "an existing token, or add it to SET_IN_JS with who sets it.",
  );
  process.exit(1);
}
console.log("\nNothing reads a property that is not there.");

import nextCoreWebVitals from "eslint-config-next/core-web-vitals";
import nextTypescript from "eslint-config-next/typescript";

/**
 * There was no linter at all until now, which left a class of mistake that
 * nothing else here catches: TypeScript proves the types line up and says
 * nothing about an unused import, a hook missing a dependency, an `<a>`
 * where a `<Link>` belongs, or an image that will tank the page's loading
 * score.
 *
 * `eslint-config-next` 16 ships flat config directly — no `FlatCompat`,
 * which is what most guides still show and what fails here with a circular
 * structure error. The two sets below are the ones Next itself recommends,
 * so this file stays small enough that nobody has to maintain a house style.
 *
 *   npm run lint        # report
 *   npm run lint:fix    # fix what is mechanical
 */
const config = [
  {
    // Generated, vendored or produced by a build. Linting them reports other
    // people's choices as our problems — `schema.ts` in particular is written
    // by `npm run db:types` and would be rewritten over any fix.
    ignores: [".next/**", "node_modules/**", "src/lib/db/schema.ts"],
  },
  ...nextCoreWebVitals,
  ...nextTypescript,
  {
    rules: {
      // A server action's first parameter is the previous state, passed by
      // React whether or not the action reads it. Underscore means "named to
      // document the signature, deliberately unused".
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],
    },
  },
];

export default config;

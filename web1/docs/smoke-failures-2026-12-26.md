# db:smoke failures — found 2026-12-26 (resolved 2026-12-29)

**Resolved 2026-12-29: all 11 were the test, none the product.** 206 pass.
`next` expected `/signup` after sign-in had moved to `/login`; three sent
`headline`, which the form stopped asking for in `0024`; six named `tch_0001`
as a partner by an address the bundle's candidates do not have. What follows is
the record as it was found.

`npm run db:smoke` finished with **195 passed, 11 FAILED**. Not yet investigated.

## How to run it

`npm run db:smoke` alone fails with "DATABASE_URL is not set". Run:

    node --env-file=.env.local --experimental-strip-types --conditions=react-server --no-warnings db/smoke.ts

It writes to the live dev database (Neon) and cleans up after itself *only when it runs to the end*. An
interrupted run leaves fixture users behind (e.g. `joiner@example-his.edu`, `head@newschool.test`, school
"Smoke Test International") and the next run dies with `users_lower_idx` duplicate key. On 2026-12-26 those
were deleted by hand; the fixture emails are the `makeIdentity(...)` calls in `db/smoke.ts`.

## The 11 failures

Profile text / save (candidate profile form):
1. `text is trimmed`
2. `the parsed patch saves`
3. `text landed`

Household (partner / dependents):
4. `a household saves`
5. `both answers landed`
6. `... and dependents is the two of them added up`
7. `an address is resolved to the account behind it`
8. `... and reads back as the address, for the form to show`
9. `... and unlinks the partner rather than leaving them behind the question`

Sign-up return path (`next` parameter):
10. `... and it is carried encoded, so a path with a & in it cannot add a parameter`
11. `... and the caller falls back to plain /signup rather than to the input`

## What is known

- None of these areas were touched by the 2026-12-26 work (git status showed changes only in postings,
  dashboard, migrations 0036–0038, `StageActions.tsx`). The role / pipeline / draft / duplicate / close paths
  all passed.
- So either the smoke test is stale against the code in these areas, or the code regressed earlier. Unknown
  which. To tell: run the smoke at an older commit (`git stash` / worktree) and see whether the same 11 fail.
- Failing lines in `db/smoke.ts`: search for the exact strings above.

## To do

- [ ] Find out for each: stale test, or real bug? (A real bug in household/partner or in the `next`
      encoding would be user-facing.)
- [ ] Fix, then re-run the whole smoke to the end so it cleans up.

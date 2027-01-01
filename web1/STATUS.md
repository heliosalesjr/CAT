# Where this is, 2027-01-01

A map, not a tour. `CLAUDE.md` says what the product is, `db/DECISIONS.md` why
the schema is shaped as it is, `db/README.md` how the database and data layer
work, and `README.md` how to run it. This file answers the question those four
do not: **what actually exists right now, and what only looks like it does.**

Read it first in a new session. It is the cheapest way to avoid rebuilding
something that is already there, or trusting a screen that is a mockup.

## Next session — updated 2027-01-01

In this order unless the founder says otherwise. The founder checked the
ranking, country lists, "job posting" wording and clickable rows in the browser
and is happy with them for now.

1. **Ranking, which the founder wants to keep working on.**
   - The scoring scales in `0039` were chosen by Claude and need the
     co-founder's eye (experience, degree, availability, leadership, local
     hire; 60 when the role does not ask).
   - `safeguarding_references` stays off until a referee can be asked and the
     answer verified, which also needs email.
2. **Email transport** — still what stops anyone else testing.

**Planned for a session of a few hours (noted 2026-12-30):** put the project
online — Resend on `classacttalent.com`, the sender in `src/lib/email/`, a
separate Neon branch, Cloud Run, a staff seat. The order and commands are in
`README.md`, "Putting it where other people can reach it".

**To settle before opening to the public** (noted 2027-01-01). Once online it is
for the two founders and the team only.

- Restrict access to the test deploy; a Cloud Run URL is open by default.
- Home page testimonials are invented, with stock photos.
- `ProfileForm.tsx` References says we ask the supervisor directly; not built.
- `LegalPage.tsx`: company legal name and country (the company exists), and a
  privacy contact with a mailbox. Governing law in `/terms`. Lawyer review.
- No export or deletion button; no screen for profile visibility.

## In one paragraph

The loop closes and both sides can now run themselves. A candidate signs up
with a magic link, fills in a profile that asks the questions the co-founder
actually wants asked, browses live roles and applies; the school sees them in
the pipeline and moves them along or ends it with a reason the candidate
reads. A school now administers itself — its team, who may do what, invites,
its own public page and its campuses — without anybody touching SQL, and a
role is opened at a campus rather than at "the school". A founder verifies
schools and confirms people from `/admin`. Applications are scored by rules in the
database and re-scored when the profile or the role changes. **What is in the
way is that nothing can be tested by anyone who is not sitting at this
machine**, because magic links are printed to the terminal and there
is no email transport.

## Routes, and what is real

| Route | Reads | State |
| --- | --- | --- |
| `/` | — | Landing page, finished |
| `/signup` | — | Real. Picks a side, takes an address, sends the link |
| `/signup/finish` | database | Real. Candidate or school, three school paths |
| `/signup/done` | database | Real. Shows the person their own completeness |
| `/invite/[token]` | database | Real. Where a colleague's invite lands; accepting creates them already confirmed |
| `/admin` | database | Real. Staff queues, plus who administers each school |
| `/dashboard/school` | database **and** bundle | Real when signed in; `?view=` renders the bundle read-only for demos |
| `/dashboard/school/team` | database | Real. Roles, per-person permissions, invites, removal |
| `/dashboard/school/profile` | database | Real. The school's own page and its campuses. Needs `edit_school` |
| `/dashboard/school/postings` | database | Real. The school's own job postings |
| `/dashboard/school/postings/new` | database | Real. The posting form, with the campus picker when there is a choice |
| `/dashboard/school/postings/[id]` | database | Real. The pipeline for one posting, ranked, with why |
| `/dashboard/school/postings/[id]/edit` | database | Real. Drafts in full; live postings within limits once somebody has applied |
| `/dashboard/teacher` | database **and** bundle | Real when signed in; `?view=` renders the bundle read-only for demos |
| `/dashboard/teacher/jobs` | database | Real. Live roles, why you cannot apply, where your applications stand |
| `/dashboard/teacher/profile` | database **and** bundle | Real when signed in; `?view=` renders the bundle read-only for demos |
| `/dashboard/shortlists` | **bundle only** | Mockup, and the ranking showcase |
| `/privacy`, `/terms` | — | Drafts awaiting a lawyer; operator and contact still to fill in (`LegalPage.tsx`) |
| `/hero-lab` | — | Design scratchpad |

A page that needs a session bounces to `/signup?next=<path>`, the sign-in
page says which page it was and the magic link lands there instead of on the
dashboard. `safeNext()` in `src/lib/next-path.ts` is what makes `next` safe to
redirect to — it allows a path on this origin and nothing else, because the
value arrives in a query string and `redirectTo` is where Auth.js sends
somebody the instant they are authenticated.

Every route under `/signup`, `/dashboard` and `/admin` carries a session bar
from its layout: who you are signed in as, which actor that resolves to, and
Sign out. It renders nothing when nobody is signed in. Testing the three sides
means signing in and out constantly, and the state it exists to make visible
is the one that otherwise looks like success — an identity with no actor
behind it, which is a signup that stopped half way.

`/dashboard/shortlists` is the last mockup, and it is the biggest trap left in
the repo. It is a good mockup — it is what the ranking is supposed to feel
like — and nothing on it is the signed-in person's data.

The other two were the same trap and were fixed the same way. `/dashboard/school`
went first, on 2026-11-01, after a real school signup landed on it and read
Melissa's pipeline as its own. `/dashboard/teacher` went on 2026-11-02, after a
real teacher signup landed on Daniel's — his offer, his passport, his name in
the header. The pattern both now follow is the one to copy for the last one:
no `?view=` means the signed-in person's data, `?view=` means the bundle
read-only, and the demo switch lives only on the demo path.

What the teacher dashboard reads is `src/lib/db/candidate-dashboard.ts`, and it
feeds the same three components the demo uses — `Readiness`, `Blockers`,
`MyApplications` — so the real screen is the designed screen rather than a
plainer copy of it. Two zones have no real equivalent and say so in words
instead of drawing an empty shelf: there are no interviews because nothing
schedules one, and no recommendations because the matching job does not
exist. A candidate with nothing yet — no application, nothing uploaded, nobody
named — gets the first-day screen, which is the state every real account starts
in.

## What November added, and why it is where it is

Two weeks of the co-founder using the product and saying what it could not do.
Each of these started as a sentence from her and ended as a rule in SQL.

**The school administers itself.** `/dashboard/school/team` changes roles,
hands out or takes back individual permissions, invites colleagues and removes
people. Nothing here was reachable before without a psql prompt, and
`roleForJoiner` had been promising it since 0016: the first person at a school
arrives as HR, everybody after as a coordinator, "elevated by an admin who is
already there". There was nowhere for that admin to do it.

**A permission, not a rank.** The ask was "the person with most status among
the users". This schema has no status, so `edit_school` (0029) was added as the
ninth permission: it starts with HR and can be handed to exactly one other
person without handing them the team as well. The per-person delta that makes
that possible is from 0002 and had never been written from the product either.

**A role is somewhere.** `school_campuses` (0030), because her school runs two
campuses and `schools.city` can only hold one. Every school has at least one
campus; a school with one is never asked to choose. `schools.city` stays, and
is now the postal address of the institution rather than where a job is.

**The candidate profile asks what she wants asked.** Every degree rather than
the highest (0023), a short bio in place of the headline, date of birth, gender
and personal website (0024), continents rather than free-text regions (0025), a
teaching certificate that only counts for a classroom post (0025), and a
household split into a partner and children with `dependents` derived from the
two (0024).

**A package is describable.** Housing has three answers rather than two, and
pay may be stated gross and net (0035). A housing allowance used to be stored
as "no housing", which is the answer most likely to lose a candidate comparing
two offers.

## What the database refuses on its own

The rule of thumb this project follows: **if a check could be wrong in a way
that exposes somebody's documents or changes who can see what, it lives in
SQL.** The application asks; it does not decide. That is why a bug in a page
cannot leak a passport, and why a second code path — an importer, a duplicate
button, a script — inherits every rule for free.

| Rule | Where | Enforced by |
| --- | --- | --- |
| Permissions are a role template plus a per-person delta | `0002` | `school_user_effective_permissions`, `school_user_has()` |
| An unverified school user resolves to **zero** permissions | `0016` | the same view, one extra condition |
| Documents: hold `view_documents`, candidate applied here, reached screening | `0007` | `may_read_document()`, and the log refuses to record a read it would deny |
| Messaging is locked until the application reaches the configured stage | `0006` | `messages_enforce_gate` |
| One identity is exactly one actor, across three tables | `0015`, `0019` | `identity_binds_to_one_actor` |
| Staff seats come from the command line, never a form | `0019` | `claim_platform_seat()`, allowlist in `platform_users` |
| Only active staff verify, confirm or prove | `0020` | `platform_assert_staff()` inside each function |
| A role is live only while its school is verified | `0021` | `job_postings_live_needs_verified_school` |
| A posting's author must hold `post_jobs` there | `0021` | `job_postings_enforce_author` |
| One application per candidate per role | `0005` | a unique index |
| Stages move one step forward, or out | `0005` | `stage_transition_allowed` |
| Only `move_stage`, and only at your own school | `0022` | `move_application_stage()` |
| Ending an application needs a reason the candidate reads | `0022` | the same function |
| A work permit blocks, a second passport unblocks | `0022` | `posting_excludes_candidate()` |
| An unconfirmed school user sees no pipeline | `0016`, page | zero permissions resolved in SQL; the page tests the set, not `verified_at` |
| Subjects and specialisms come from one catalog | `0017` | `validate_practice_arrays` |
| A candidate's highest degree is the top of their degree list, never typed beside it | `0023` | `candidate_degrees_sync_row`; the pair left `EDITABLE` |
| `dependents` is a partner plus the children, added up by the database | `0024` | `candidates_set_dependents`; the column left `EDITABLE` |
| Age and gender are stored and are not in what a school sees of an applicant | `0024` | `posting_applications` names its columns; neither is one |
| Regions are six continents, on both region fields | `0025` | the `continent` enum; `continent_of()` holds the collapse |
| A teaching certificate counts only for somebody seeking a classroom post | `0025` | the breakdown reads `candidate_seeks(..., 'teacher')` |
| Roles change through a function, never an UPDATE — same school, holds `manage_users`, audited | `0026` | `school_user_set_role()`, `platform_set_school_user_role()` |
| A school can never be left with nobody holding `manage_users` | `0026` | `school_has_an_admin()`, checked after the write by both doors |
| Removing somebody is a soft delete, and nobody removes themselves | `0027` | `school_user_remove()`; `deleted_at`, so the audit log keeps pointing at a row |
| An invite dies with the account that issued it | `0027` | `school_user_apply_removal()` revokes what they sent |
| A permission is the role plus a per-person delta, and the screen shows the answer, not the template | `0028` | `school_user_set_grant()`; the row reads `school_people.permissions` |
| A role is at a campus, never at "the school" | `0030` | `job_postings.campus_id`; `job_postings_campus_belongs` |
| Describing the school is its own permission, not a rank | `0029`, `0030` | `edit_school`; `school_assert_may_edit()` |
| What a candidate reads as the location is the campus, not the school's registered address | `0033` | `candidate_applications`, `posting_locations` |
| Housing has three answers, and the old boolean is a statement about them | `0035` | `housing` enum; `housing_provided` is GENERATED |
| Net pay may be stated beside gross, and never above it | `0035` | `net_is_not_above_gross` |
| Ranking criteria: 3–5, distinct, catalogued | `0004` | `job_postings_validate_criteria` |
| The plan is a ceiling on ranking, never a floor | `0009` | `job_postings_enforce_plan` |
| Access logs are append-only | `0014` | triggers on `document_access_log`, `audit_log` |
| Completeness is computed, never written by the app | `0018` | `candidates_set_completeness` |

The rules are spread over the files in `db/migrations/`. `db/check.mjs` asserts the refusals.

## What is checked, and how

```bash
npm run db:check        # what the schema refuses
npm run db:smoke        # the TypeScript that talks to it
npm run db:types:check  # fails if src/lib/db/schema.ts has drifted
npm run lint            # ESLint, on the Next rules — there was none until 2026-11-30
npm run css:check       # every var(--x) against the tokens in scope on its route
npm run typecheck       # next typegen (it generates PageProps), then tsc
npm audit               # the app is self-hosted, so this is not somebody else's problem
```

Most of `db:check` is about refusals rather than happy paths. A suite that only
proves things work passes against a schema with every constraint dropped.

The whole set has been run against Neon on PostgreSQL 18.6, not only against
the local 16.2.

The three newest were added on 2026-11-30 and each one found something the
day it ran. `lint` found a component calling `Date.now()` while rendering
(every row of the queue read a different instant) and a `setState` in an
effect that repainted the shortlist after the browser had already drawn the
wrong page. `css:check` found `--surface-2`, a token this project never
defined, read by four rules whose backgrounds had therefore never painted.
`npm audit` found seventeen advisories against the pinned Next, three of them
critical and several specific to self-hosted apps — which is what this is.

**`db:check` stops at the first failure on purpose** — one broken invariant
makes everything after it meaningless — which means a single stale assertion
hides every section below it. That happened: check 7 asserted that no
candidate carries a generated id, which stopped being true the first time
somebody signed up, and five whole sections went unchecked for days. Any
assertion that counts rows in seeded data is the next one to do this. Sections
18 to 23 therefore build their own school, their own users and their own
postings rather than borrowing the bundle's.

## What is not built

Roughly in the order it will hurt, and the first one has moved to the top
because of who needs to use this next.

- **Email, and with it everything remote.** `EMAIL_TRANSPORT=console` prints
  to the terminal and writes the link to `.next/last-email-link`
  (`npm run signin`). There is no second transport: `selectSender()` throws on
  any other value, and refuses `console` outright when `NODE_ENV` is
  production. Until a provider exists, **nobody who is not at this keyboard
  can sign in** — not the co-founder, not a school, not a candidate. A real
  transport needs a verified domain, not an address.
- **Reference requests, and so the references criterion.** The ranking is
  computed by rules since 2026-12-28 (`0039`, `DECISIONS.md` "Ranking by
  rules"); `safeguarding_references` stays off until a reference can be
  verified.
- **The last mockup dashboard**: `/dashboard/shortlists`.
- **Uploads.** Photo, video and documents all need Cloud Storage. The buttons
  are disabled and the missing points show honestly in completeness. The
  profile header says so in words rather than pretending.
- **Interviews.** The table exists from 0008 and nothing writes to it, so the
  real teacher dashboard omits the zone the bundle draws rather than render an
  empty one. Scheduling is what is missing, not the schema.
- **Billing by enrollment.** Settled on 2026-10-27 and not implemented:
  `0009_billing` still measures job postings. Nobody is billed yet.
- **Legal sign-off, and export and deletion.** `/privacy` and `/terms` are
  drafts; there is no button to export or delete an account.
- **Screening questions** on a posting: the column takes them, the form does
  not offer them.
- **Reference requests from the UI.** `0013` has the whole token flow; nothing
  calls it yet.
- **Inviting is issued but not delivered.** `/dashboard/school/team` mints the
  link and shows it once for the inviter to send by hand, because of the email
  gap above. The accept route is real.
- **A school user cannot be given a per-person grant from the staff side.**
  `/admin` changes roles; `platform_set_school_user_grant` exists and has no
  screen.

## Five defects in the sample bundle, found by running it

`docs/mock-data.json` is the schema contract and is mostly right. These are
the places it is not, each found by executing rather than reading:

1. **Thirty candidates had salary ranges running backwards.** Fixed in the
   bundle on 2026-10-21 with the founder's go-ahead; the pre-flight still
   checks, because the generator was not fixed.
2. **`dependentTuitionCovered` is a count, not a boolean.** `0004` was wrong
   and was corrected.
3. **`notifications.severity` uses four values**, not the three `0010`
   allowed. Corrected.
4. **The candidate counters are decorative.** 129 claim a verified document
   and 5 have one; 103 claim a verified supervisor reference and 5 have one.
   Nothing fails, but any measure built on evidence reads this population as
   having almost none — which is what shaped decision 11.
5. **Two rules the bundle predates**, resolved by the seed with a warning
   each: a posting authored by a coordinator (loaded with no author) and two
   live roles at an unverified school (loaded as `on_hold`).

## Consequences worth remembering

**One address is one actor.** Testing all three sides needs three addresses;
`you+school@`, `you+teacher@` land in the same inbox and count as different
people. A staff address can never be a candidate.

**Completeness no longer produces a "not yet rankable" group.** With decision
11's definition every one of the bundle's 136 candidates passes the threshold,
including `tch_0009`, whom the teacher dashboard's `?view=blocked` demo
presents as exactly that case.
That is the bundle's doing — its candidates all filled everything in — and
keeping the demo honest means regenerating a few sparse profiles.

**Route-scoped stylesheets do not travel, and an undefined class is not an
error.** `dashboard/layout.tsx` imports only `dashboard.css` and
`signup/layout.tsx` only `signup.css`; `globals.css` comes from the root. Six
screens under `/dashboard` had been written against signup.css — **sixteen
classes that matched no rule on their own route**, so the posting form had no
field layout, the pipeline no rows and the job browser no cards. Nothing
catches this: the build passes, the markup is valid, the page is simply naked.
Fixed on 2026-11-01 — `su-note`/`su-error`/`su-btn` swapped for the
dashboard's `.note` and `.btn`, the form's `su-*` field classes ported into
`dashboard.css` (the prefix is still wrong; renaming is a tidy-up for when the
form is next edited), and the two list screens rebuilt on `.cand-row` and
`.job-row`.

That trap has two halves and only one of them is automated now.

**The variable half is `npm run css:check`**, added on 2026-11-30 after it
turned out the same shape of silence had been live somewhere else all along:
`--surface-2` is a token from another palette that this project never
defined, and four rules read it. An undefined custom property does not fall
back — it invalidates the whole declaration — so those four backgrounds,
the chips on the candidate's own profile among them, had simply never
painted. The script checks every `var(--x)` against the tokens in scope on
that stylesheet's route, and keeps an allow-list naming which component sets
each inline one, so a name that stops being set stops being excused.

**The class-name half is still by hand**, and is worth re-running after any
new dashboard screen: collect every `className` under `src/app/dashboard`
and `src/components/dashboard` and check each one has a rule in
`dashboard.css` or `globals.css`. Ten names survive it as deliberate hooks —
`queue`, `pipe-meta`, `health-primary`, `cp-available` and similar — because
a parent rule does their layout.

**An enum array comes back as a string unless somebody says otherwise.**
node-postgres parses `text[]` and knows nothing about `curriculum[]`, so it
handed back the literal `'{IB_DP,AP}'` while the generated type said
`Curriculum[]`. Nothing threw. The profile form read it as empty, rendered no
curricula ticked, and the next save wrote that empty list back over the row —
a silent data loss that had been live for an unknown number of saves.
`client.ts` now discovers every enum array's oid once per process and gives it
the `text[]` parser; `db:smoke` asserts it, because only a check can hold it
in place. Any new enum array is covered automatically; any new type that pg
does not know is the same trap.

**A rule that lives in application code is a rule with a back door.** Two of
them were found in one afternoon by the check suite: a school created after
campuses existed had none, and a posting inserted by anything other than
`createPosting` was at no campus. Both were defaults written in TypeScript.
They are triggers now (0031, 0032), and the `COALESCE` that used to do it in
the insert was deleted rather than left as a second mechanism.

**Dev serves a stale stylesheet under the same URL.** Turbopack's CSS chunk
keeps its name across recompiles, so the browser can hold an old copy while
the file on disk is right. Two "it did not change" reports were this. Worth
checking the compiled chunk in `.next/dev/static/chunks/` before believing a
style is broken — and worth not writing layout as one rule out-specifying
another, which is what made the stale copy look plausible.

**The words and the guards live in one place now.** `src/lib/vocabulary.ts`
holds the role titles, the stage labels and the permission wording;
`src/lib/db/said.ts` turns a Postgres `RAISE` into a sentence; `asSchoolUser`
and `asStaff` are in `session.ts`. Each had been copied into four to six
files and had started to disagree — the same role read "Principal" on one
screen and "a principal" on another, and two of the five stage maps did not
know about `hired`. A new screen imports them rather than writing its own.

**`npm run` is always from `web1/`.** There is no `package.json` at the repo
root.

**Migrations are files, so going live is `db:migrate` against a clean branch.**
Neon branches do not merge schema back. `dev` is where the work happens;
`production` has never been migrated. The files apply in order against
an empty database, and `db:seed` loads the bundle afterwards.

**`dev` is no longer a clean room.** It holds three real candidate signups,
one real school user and a campus somebody added by hand, mixed in with the
bundle. That is what broke two check sections, and it is the argument for
`db:check` and `db:smoke` pointing at a scratch branch rather than at the
database the product is being used on.

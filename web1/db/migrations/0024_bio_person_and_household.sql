-- 0024 — a bio instead of a headline, who the dependents are, and two
--        protected characteristics
--
-- Asked for by the co-founder, 2026-11-30. Three unrelated-looking changes
-- that share one question: what the profile asks a person for.
--
-- ------------------------------------------------------------------ 1. bio
-- The headline was a one-line pitch. It is replaced as a QUESTION by a short
-- bio, and it inherits the headline's five points so the weights still sum to
-- 100 and nobody's completeness moves — every headline is copied into the bio
-- below, so the 137 people who answered the old question have answered the
-- new one.
--
-- `headline` the COLUMN stays. Five screens show it where it exists, the text
-- is human-written, and deleting a populated column to tidy a form is how a
-- product loses data it cannot get back. It is simply no longer asked and no
-- longer weighted; new candidates will not have one, and every place that
-- reads it already falls back.
--
-- ------------------------------------------------- 2. who is actually moving
-- `dependents` was a count with no meaning: a 2 could be a partner and a
-- child, or two children, and a package covering two tuitions is viable for
-- one of those and not the other. It becomes DERIVED from the two facts that
-- decide it, by the same device 0023 used for `highest_degree`: the trigger
-- owns the column, nothing else writes it, and every query already filtering
-- on it keeps working.
--
-- The backfill cannot invent the split, so it does not try: a candidate who
-- already has `partner_candidate_id` is counted as having a partner and the
-- rest are children. The two rows that have one both have dependents > 0, so
-- NO total changes. Everybody else is all children until they say otherwise.
--
-- ------------------------------------- 3. date of birth and gender, with care
-- Both are protected characteristics in hiring and both have a real use here:
-- several of this market's work permits turn on age (Korea and China cap it),
-- and schools report on staff composition. That is not a reason to show them
-- to the people choosing a shortlist.
--
-- So they are stored and they are NOT in `posting_applications`, the view that
-- is the school's side of a posting. That view names its columns one by one
-- rather than selecting c.*, which is what makes this a decision rather than
-- an accident — adding them there later would be a deliberate line in a
-- migration, reviewable as such. Neither carries completeness weight: a
-- profile is not more complete for having stated an age.

BEGIN;

/* ----------------------------------------------------------------- 1. bio */

ALTER TABLE candidates ADD COLUMN short_bio text;

UPDATE candidates
SET    short_bio = btrim(headline)
WHERE  btrim(COALESCE(headline, '')) <> '';

/* ---------------------------------------------------------- 3. the person */

CREATE TYPE gender AS ENUM ('woman', 'man', 'non_binary', 'prefer_not_to_say');

ALTER TABLE candidates
  ADD COLUMN date_of_birth        date,
  ADD COLUMN gender               gender,
  ADD COLUMN personal_website_url text;

-- A bound a CHECK can hold: `current_date` is not immutable, so the rule
-- "at least eighteen" lives in the form parser where it can move with the
-- calendar. This one only catches a year typed into the wrong box.
ALTER TABLE candidates
  ADD CONSTRAINT candidates_date_of_birth_plausible
  CHECK (date_of_birth IS NULL OR date_of_birth > DATE '1925-01-01');

/* --------------------------------------------------------- 2. the household */

ALTER TABLE candidates
  ADD COLUMN partner_relocating boolean NOT NULL DEFAULT false,
  ADD COLUMN children           int     NOT NULL DEFAULT 0 CHECK (children >= 0);

UPDATE candidates
SET    partner_relocating = (partner_candidate_id IS NOT NULL),
       children = GREATEST(
         dependents - CASE WHEN partner_candidate_id IS NOT NULL THEN 1 ELSE 0 END, 0);

-- BEFORE, like the completeness trigger beside it, so it writes NEW in place
-- and cannot recurse. Postgres fires BEFORE triggers in name order, and
-- `candidates_set_completeness` sorts first; that is harmless either way,
-- because no completeness weight reads any of these three columns.
CREATE FUNCTION candidates_set_dependents() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  NEW.dependents := NEW.children + CASE WHEN NEW.partner_relocating THEN 1 ELSE 0 END;
  RETURN NEW;
END $$;

CREATE TRIGGER candidates_set_dependents
  BEFORE INSERT OR UPDATE ON candidates
  FOR EACH ROW EXECUTE FUNCTION candidates_set_dependents();

/* -------------------------------------------------- 1. bio, in the weights */

-- Same rows, same total, one question renamed to the one now being asked.
-- `reads_into` changes with it: a bio is not what a shortlist shows, it is
-- what a school reads once the shortlist has done its job.
CREATE OR REPLACE FUNCTION candidate_completeness_breakdown(c candidates)
  RETURNS TABLE (field text, weight int, present boolean, reads_into text)
  LANGUAGE sql STABLE AS $$
  SELECT * FROM (VALUES
    ('subjects_or_specialisms', 13,
      (c.subjects <> '{}' OR c.specialisms <> '{}'), 'subject_specialization'),
    ('curriculum_experience',    9, c.curriculum_experience <> '{}', 'curriculum_match'),
    ('role_family',              8,
      EXISTS (SELECT 1 FROM candidate_role_families f WHERE f.candidate_id = c.id),
                                                                    'what gets matched at all'),
    ('highest_degree',           7, c.highest_degree IS NOT NULL,    'advanced_degree'),
    ('available_from',           7, c.available_from IS NOT NULL,    'availability'),
    ('grade_levels',             5, c.grade_levels <> '{}',          'subject_specialization'),
    ('years_experience',         5, c.years_experience > 0,          'years_experience'),
    ('preferred_regions',        5, c.preferred_regions <> '{}',     'regional_experience'),
    ('regions_worked',           5, c.regions_worked <> '{}',        'regional_experience'),
    ('nationality',              5, c.nationality IS NOT NULL,       'local_hire, work permits'),
    ('short_bio',                5, btrim(COALESCE(c.short_bio, '')) <> '',
                                                                    'what a school reads first'),
    ('photo',                    5, c.avatar_url IS NOT NULL,        'what a shortlist shows'),
    ('years_in_subject',         4, c.years_in_subject IS NOT NULL,  'years_experience'),
    ('salary_expectation',       4,
      (c.salary_expectation_min_usd IS NOT NULL AND c.salary_expectation_max_usd IS NOT NULL),
                                                                    'which roles reach them'),
    ('intro_video',              4, c.intro_video_url IS NOT NULL,   'what a shortlist shows'),
    ('degree_field',             3, btrim(COALESCE(c.degree_field, '')) <> '',
                                                                    'advanced_degree'),
    ('languages',                3, c.languages <> '{}',             'who a school can hire'),
    ('coaching',                 3,
      (c.coaching_capable OR c.coaching_activities <> '{}'),         'extracurricular')
  ) AS t(field, weight, present, reads_into) $$;

-- The stored number was computed by the old definition, so every row is
-- recomputed through the BEFORE trigger. With the bio copied from the
-- headline above, this should move nobody; `candidate_completeness_bands`
-- says whether it did.
UPDATE candidates SET updated_at = updated_at;

COMMIT;

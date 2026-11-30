-- 0025 — continents, how long you have been where you are, and the
--        certificate that only matters for a classroom post
--
-- Asked for by the co-founder, 2026-11-30.
--
-- --------------------------------------------------------- 1. continents
-- Both region fields were free text, and free text did what free text does:
-- 136 profiles between them hold "Africa", "East Asia" and "Latin America"
-- alongside "Brazil", "USA" and "Any region". A list nobody can misspell is
-- the same argument 0017 made for subjects, and six continents are few
-- enough to be an enum rather than a catalog table.
--
-- THIS LOSES GRANULARITY, DELIBERATELY AND IRREVERSIBLY. Qatar and South
-- Korea are both Asia from here on, and `regional_experience` is one of the
-- ten ranking criteria. Two consequences worth stating out loud:
--
--   * "Latin America" becomes South America. It is the one mapping that is
--     wrong at the edges — Mexico and Central America are North America —
--     and `continent_of()` below is the single line to change if that
--     matters more than the simpler question.
--   * `schools.region` still speaks the OLD vocabulary ("East Asia"), and
--     `criteria_catalog` says this criterion is "teacher.regionsWorked vs
--     school.region". Nothing compares them yet — Phase 1 stores scores the
--     bundle computed — but whoever writes that scorer must put the school
--     side through `continent_of()` or every comparison silently returns no
--     match. That function exists so there is one definition to call.
--
-- "All continents" is not stored as a value. It is a button in the form that
-- ticks all six, because a sentinel in an array is a thing every future query
-- has to remember to special-case, and the one profile that said "Any region"
-- meant exactly the same as ticking them all.
--
-- ----------------------------------------------- 2. how long, and until when
-- `current_school` said where somebody is and nothing about when they are
-- free. The end date is the contract end, which in this market is the real
-- answer to "when can you start" — `available_from` is what they type, this
-- is what their contract says.
--
-- ---------------------------------------------------- 3. the certificate
-- A claim, not evidence: the document of type `teaching_certificate` in 0007
-- is the evidence, and this is the person saying one exists so the profile
-- can ask for it. Same split as `backgroundCheckStatus` — Phase 1 stores a
-- stated status and verifies nothing.
--
-- IT ONLY COUNTS FOR A CLASSROOM POST. A counsellor, a librarian or a head
-- of operations is not less complete for holding no teaching certificate, so
-- for anybody who has not declared the `teacher` role family the question
-- reads as answered rather than failed. The weights still sum to 100 for
-- everybody, which is what db:check asserts.
--
-- ITS FOUR POINTS COME FROM `intro_video`, which had four and is the only
-- weighted question with no input anywhere in the product: uploads are not
-- built, and no screen has ever asked for a video. Thirty-nine bundle rows
-- carry a fabricated `intro_video_url` and those profiles drop four points;
-- the lowest of them sits at 80, so nobody crosses the 70% of rule 6. The
-- column stays, unweighted, for when a screen exists to fill it.

BEGIN;

/* ---------------------------------------------------------- 1. continents */

CREATE TYPE continent AS ENUM (
  'Africa', 'Asia', 'Europe', 'North America', 'South America', 'Oceania');

-- One definition of the collapse, callable later for `schools.region`.
-- Immutable: the mapping is a fact about words, not about the database.
--
-- Idempotent on purpose: the six continents map to themselves, so calling it
-- on a value that has already been collapsed answers instead of returning
-- NULL. A mapping that only works once is a trap for the next caller.
CREATE FUNCTION continent_of(p_region text) RETURNS continent
  LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE btrim(lower(COALESCE(p_region, '')))
    WHEN 'africa'               THEN 'Africa'
    WHEN 'asia'                 THEN 'Asia'
    WHEN 'south america'        THEN 'South America'
    WHEN 'europe'               THEN 'Europe'
    WHEN 'western europe'       THEN 'Europe'
    WHEN 'eastern europe'       THEN 'Europe'
    WHEN 'north america'        THEN 'North America'
    WHEN 'usa'                  THEN 'North America'
    WHEN 'canada'               THEN 'North America'
    WHEN 'oceania'              THEN 'Oceania'
    WHEN 'australia'            THEN 'Oceania'
    WHEN 'new zealand'          THEN 'Oceania'
    WHEN 'east asia'            THEN 'Asia'
    WHEN 'southeast asia'       THEN 'Asia'
    WHEN 'south asia'           THEN 'Asia'
    WHEN 'central asia'         THEN 'Asia'
    WHEN 'middle east'          THEN 'Asia'
    WHEN 'latin america'        THEN 'South America'
    WHEN 'south america'        THEN 'South America'
    WHEN 'brazil'               THEN 'South America'
    ELSE NULL
  END::continent $$;

-- GIN indexes do not survive the element type changing under them, and
-- neither does a view built on `c.*` — 0012's flattening of the role
-- families depends on every column of the table, including these two. It is
-- recreated verbatim below, which is also how it picks up the columns added
-- further down this file.
DROP VIEW candidates_with_role_families;
DROP INDEX IF EXISTS candidates_preferred_regions_idx;

-- Two steps, because an ALTER ... USING expression may not contain a
-- subquery and collapsing a list needs one. First the words are rewritten in
-- place, then the column is retyped by a plain cast over values the enum
-- already accepts.
--
-- "Any region" is the one word that maps to all six rather than to one, so it
-- is expanded here rather than inside continent_of(), which answers about a
-- single word. A word the enum cannot hold maps to NULL and is dropped;
-- nothing in these two columns is a place.
-- The rewrite below would fire 0018's trigger, and a PL/pgSQL function
-- caches the composite type the first time it runs in a session — which
-- would be here, before the column changes under it. Every later statement
-- then fails with "attribute 19 has wrong type". Nothing it computes can
-- change (a non-empty list of regions stays non-empty), so the trigger sits
-- out the rewrite and the recompute at the end of the file covers it.
ALTER TABLE candidates DISABLE TRIGGER candidates_set_completeness;

UPDATE candidates SET
  regions_worked = COALESCE((
    SELECT array_agg(DISTINCT c::text ORDER BY c::text) FROM (
      SELECT continent_of(r) AS c FROM unnest(regions_worked) AS r
       WHERE btrim(lower(r)) <> 'any region'
      UNION
      SELECT unnest(enum_range(NULL::continent)) FROM unnest(regions_worked) AS r
       WHERE btrim(lower(r)) = 'any region'
    ) m WHERE c IS NOT NULL), '{}'),
  preferred_regions = COALESCE((
    SELECT array_agg(DISTINCT c::text ORDER BY c::text) FROM (
      SELECT continent_of(r) AS c FROM unnest(preferred_regions) AS r
       WHERE btrim(lower(r)) <> 'any region'
      UNION
      SELECT unnest(enum_range(NULL::continent)) FROM unnest(preferred_regions) AS r
       WHERE btrim(lower(r)) = 'any region'
    ) m WHERE c IS NOT NULL), '{}');

ALTER TABLE candidates ENABLE TRIGGER candidates_set_completeness;

-- The default is a text[] literal and has to go before the type changes.
ALTER TABLE candidates
  ALTER COLUMN regions_worked    DROP DEFAULT,
  ALTER COLUMN preferred_regions DROP DEFAULT;

ALTER TABLE candidates
  ALTER COLUMN regions_worked    TYPE continent[] USING regions_worked::continent[],
  ALTER COLUMN preferred_regions TYPE continent[] USING preferred_regions::continent[];

ALTER TABLE candidates
  ALTER COLUMN regions_worked    SET DEFAULT '{}',
  ALTER COLUMN preferred_regions SET DEFAULT '{}';

CREATE INDEX ON candidates USING gin (preferred_regions);
CREATE INDEX ON candidates USING gin (regions_worked);

/* --------------------------------------------- 2. the post they are in now */

ALTER TABLE candidates
  ADD COLUMN current_school_started_on date,
  ADD COLUMN current_school_ends_on    date,
  ADD CONSTRAINT candidates_current_school_dates_ordered
    CHECK (current_school_started_on IS NULL
           OR current_school_ends_on IS NULL
           OR current_school_ends_on >= current_school_started_on);

/* ------------------------------------------------------- 3. the certificate */

ALTER TABLE candidates
  ADD COLUMN holds_teaching_certificate boolean NOT NULL DEFAULT false;

-- Anybody who has already filed one holds one. Five rows, and it keeps the
-- claim from contradicting the evidence on day one.
UPDATE candidates c
SET    holds_teaching_certificate = true
WHERE  EXISTS (SELECT 1 FROM documents d
               WHERE d.candidate_id = c.id AND d.type = 'teaching_certificate');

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
    -- Asked of classroom candidates only. Everybody else has answered it by
    -- not being asked, so the hundred still adds up for both.
    ('teaching_certificate',     4,
      (NOT candidate_seeks(c.id, 'teacher') OR c.holds_teaching_certificate),
                                                                    'classroom posts'),
    ('years_in_subject',         4, c.years_in_subject IS NOT NULL,  'years_experience'),
    ('salary_expectation',       4,
      (c.salary_expectation_min_usd IS NOT NULL AND c.salary_expectation_max_usd IS NOT NULL),
                                                                    'which roles reach them'),
    ('degree_field',             3, btrim(COALESCE(c.degree_field, '')) <> '',
                                                                    'advanced_degree'),
    ('languages',                3, c.languages <> '{}',             'who a school can hire'),
    ('coaching',                 3,
      (c.coaching_capable OR c.coaching_activities <> '{}'),         'extracurricular')
  ) AS t(field, weight, present, reads_into) $$;

-- Changing the type of a column changes the `candidates` composite type, and
-- a SQL function that takes one keeps the parse tree it was created with —
-- hence "attribute 19 has wrong type", nineteen being preferred_regions. The
-- two from 0018 that take a row are recreated verbatim so they are parsed
-- against the table as it is now.
CREATE OR REPLACE FUNCTION candidate_completeness(c candidates) RETURNS int
  LANGUAGE sql STABLE AS $$
  SELECT COALESCE(sum(weight), 0)::int
  FROM   candidate_completeness_breakdown(c) WHERE present $$;

CREATE OR REPLACE FUNCTION candidate_completeness_breakdown(p_candidate_id text)
  RETURNS TABLE (field text, weight int, present boolean, reads_into text)
  LANGUAGE sql STABLE AS $$
  SELECT b.* FROM candidates c, candidate_completeness_breakdown(c) b
  WHERE  c.id = p_candidate_id $$;

-- Declaring the teacher family now moves four points, and that declaration
-- lives in another table — so the touch trigger 0018 wrote for it has to fire
-- on UPDATE too, not only INSERT and DELETE.
DROP TRIGGER candidate_role_families_touch_completeness ON candidate_role_families;
CREATE TRIGGER candidate_role_families_touch_completeness
  AFTER INSERT OR UPDATE OR DELETE ON candidate_role_families
  FOR EACH ROW EXECUTE FUNCTION candidate_role_families_touch_completeness();

UPDATE candidates SET updated_at = updated_at;

-- 0012's view, verbatim, now over the retyped columns and the three added
-- above. Same text as the original, so the two files can be diffed.
CREATE VIEW candidates_with_role_families AS
SELECT c.*,
       COALESCE((SELECT array_agg(f.role_family ORDER BY f.role_family)
                 FROM   candidate_role_families f
                 WHERE  f.candidate_id = c.id), '{}'::role_family[]) AS role_families
FROM   candidates c;

COMMIT;

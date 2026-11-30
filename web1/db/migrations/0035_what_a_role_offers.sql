-- 0035 — what a role is called, what it pays, and where somebody sleeps
--
-- Four changes to `job_postings`, all asked for by the co-founder on
-- 2026-11-30 after opening a real role and finding the form could not say
-- what her school actually offers.
--
-- ------------------------------------------------------- 1. more than one title
-- The same post is advertised under different words — "Head of Secondary"
-- and "Deputy Principal", "DP Chemistry Teacher" and "IB Chemistry Teacher" —
-- and a candidate searching the other one finds nothing. `title` stays the
-- one the posting is displayed under; the alternates are for being found.
--
-- Read this as a list of NAMES FOR ONE ROLE, not as several roles in one
-- posting. If what was wanted is opening three different jobs at once, that
-- is a different feature and this is not it.
--
-- --------------------------------------------------- 2. substitute, not fractional
-- A straight rename: `fractional` is on nothing — fourteen postings and all
-- of them full time — and the word nobody in this market uses was taking the
-- place of one they use every week. RENAME VALUE rather than add-and-migrate,
-- so no row has to be touched and no old value survives to be chosen again.
--
-- ------------------------------------------------------------- 3. housing
-- `housing_provided` was a boolean, and housing in this market has three
-- answers: the school houses you, the school pays you to house yourself, or
-- it does neither. A stipend read as `false` — the same as nothing — which
-- is the answer most likely to lose a candidate who was comparing offers.
--
-- The boolean stays as a GENERATED column so every existing reader keeps
-- working and cannot drift: it is now a statement about the enum rather than
-- a second place to write.
--
-- ------------------------------------------------------- 4. gross and net
-- Teachers compare take-home, schools quote gross, and the difference
-- between the two is the whole reason a package in Seoul and one in Bogotá
-- cannot be compared by their headline numbers. Both are optional: a school
-- that only knows one states one.

BEGIN;

/* -------------------------------------------------------------- 1. titles */

ALTER TABLE job_postings
  ADD COLUMN alternate_titles text[] NOT NULL DEFAULT '{}';

-- Found by either name. The index is on the pair, because a search for
-- "Deputy Principal" has to reach a posting titled "Head of Secondary".
CREATE INDEX ON job_postings USING gin (alternate_titles);

/* ---------------------------------------------------------- 2. substitute */

ALTER TYPE employment_type RENAME VALUE 'fractional' TO 'substitute';

/* ------------------------------------------------------------- 3. housing */

CREATE TYPE housing AS ENUM ('none', 'provided', 'stipend');

ALTER TABLE job_postings
  ADD COLUMN housing          housing NOT NULL DEFAULT 'none',
  ADD COLUMN housing_stipend_usd int CHECK (housing_stipend_usd >= 0);

UPDATE job_postings SET housing = 'provided' WHERE housing_provided;

ALTER TABLE job_postings
  ADD CONSTRAINT stipend_only_when_there_is_one
    CHECK (housing = 'stipend' OR housing_stipend_usd IS NULL);

-- The old boolean, now derived. Dropping and re-adding is the only way to
-- make an existing column generated; nothing selects it by ordinal position
-- and `candidate-dashboard.ts` reads it by name.
ALTER TABLE job_postings DROP COLUMN housing_provided;
ALTER TABLE job_postings
  ADD COLUMN housing_provided boolean
  GENERATED ALWAYS AS (housing <> 'none') STORED;

/* -------------------------------------------------------- 4. gross and net */

-- The existing pair is gross, which is what every row in it already meant.
ALTER TABLE job_postings
  ADD COLUMN salary_net_min_usd int CHECK (salary_net_min_usd >= 0),
  ADD COLUMN salary_net_max_usd int CHECK (salary_net_max_usd >= 0),
  ADD CONSTRAINT net_salary_range_runs_forwards
    CHECK (salary_net_max_usd IS NULL OR salary_net_min_usd IS NULL
           OR salary_net_max_usd >= salary_net_min_usd),
  -- Net above gross is somebody typing in the wrong box, every time.
  ADD CONSTRAINT net_is_not_above_gross
    CHECK (salary_net_max_usd IS NULL OR salary_max_usd IS NULL
           OR salary_net_max_usd <= salary_max_usd);

/* ------------------------------------------- moving a role to another campus */

/**
 * A posting is opened at a campus and may be moved afterwards — the campus
 * might not have existed when the role did, which is exactly what happened
 * the first afternoon campuses were a thing.
 *
 * `post_jobs` rather than `edit_school`: this is a change to a role, not to
 * the institution. The campus belonging to the school is checked by the
 * trigger from 0030, so this does not repeat it.
 */
CREATE FUNCTION job_posting_set_campus(
    p_actor_school_user_id text, p_posting_id text, p_campus_id text)
  RETURNS text LANGUAGE plpgsql AS $$
DECLARE v_school text; v_was text;
BEGIN
  SELECT school_id, campus_id INTO v_school, v_was
  FROM   job_postings WHERE id = p_posting_id AND deleted_at IS NULL;
  IF v_school IS NULL THEN RAISE EXCEPTION 'no such role'; END IF;

  IF NOT EXISTS (SELECT 1 FROM school_users
                 WHERE id = p_actor_school_user_id AND school_id = v_school
                   AND deleted_at IS NULL) THEN
    RAISE EXCEPTION 'you may only move a role at your own school';
  END IF;

  IF NOT school_user_has(p_actor_school_user_id, 'post_jobs') THEN
    RAISE EXCEPTION 'moving a role needs the post_jobs permission';
  END IF;

  UPDATE job_postings SET campus_id = p_campus_id WHERE id = p_posting_id;

  INSERT INTO audit_log (actor_type, actor_id, action, entity_type, entity_id,
                         school_id, before, after)
  VALUES ('school_user', p_actor_school_user_id, 'job_posting.campus_changed',
          'job_posting', p_posting_id, v_school,
          jsonb_build_object('campus_id', v_was),
          jsonb_build_object('campus_id', p_campus_id));

  RETURN p_posting_id;
END $$;

COMMIT;

-- 0030 — campuses, and who may describe the school
--
-- Asked for by the co-founder, 2026-11-30: her school runs two campuses, and
-- a role is at one of them, not at "the school". A candidate deciding whether
-- to move continents needs to know which city the job is in, and until now
-- the only answer was `schools.city` — one city per school, which is wrong
-- for an institution with two.
--
-- EVERY SCHOOL GETS A CAMPUS, including the ones with one. A posting points
-- at a campus and never at a school's own city, so there is one shape of
-- answer rather than two and no query has to ask "does this school have
-- campuses?" first. What a school with one campus does NOT get is a choice to
-- make: the posting form hides the field when there is nothing to choose, and
-- the single campus carries the address that was already on the school.
--
-- `schools.city` and `schools.country` STAY, and stay the postal address of
-- the institution — the thing on the invoice and in the verification call.
-- They are no longer where a job is. That split is why the backfill below
-- copies rather than moves.
--
-- WHO MAY EDIT THE SCHOOL is `edit_school` from 0029, granted to `hr` here.
-- The co-founder's words were "the person with most status among the users",
-- which in this schema is whoever the school trusts with its own record —
-- that is a permission, not a rank, and it can be handed to one person who
-- is not HR through the delta in 0028 without handing them the team too.

BEGIN;

/* ---------------------------------------------------- the ninth permission */

INSERT INTO role_permissions (role_code, permission)
VALUES ('hr', 'edit_school')
ON CONFLICT DO NOTHING;

/* ------------------------------------------------------------- campuses */

CREATE TABLE school_campuses (
  id          text PRIMARY KEY
              DEFAULT 'cmp_' || replace(gen_random_uuid()::text, '-', ''),
  school_id   text NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  name        text NOT NULL CHECK (btrim(name) <> ''),
  city        text,
  country     text,
  address_line text,
  timezone    text,
  -- The one a posting defaults to, and the one a school with a single campus
  -- never thinks about. Exactly one per school, enforced below.
  is_primary  boolean NOT NULL DEFAULT false,
  created_at  timestamptz NOT NULL DEFAULT now(),
  deleted_at  timestamptz,

  CONSTRAINT campus_name_once_per_school UNIQUE (school_id, name)
);

CREATE INDEX ON school_campuses (school_id) WHERE deleted_at IS NULL;

CREATE UNIQUE INDEX one_primary_campus_per_school
  ON school_campuses (school_id)
  WHERE is_primary AND deleted_at IS NULL;

-- Every school that exists gets the campus it has always implicitly had,
-- carrying the address already on the record. Named for the city, because
-- "Main campus" is what a form defaults to and a city is what somebody says.
INSERT INTO school_campuses (school_id, name, city, country, address_line, timezone, is_primary)
SELECT id,
       COALESCE(NULLIF(btrim(city), ''), 'Main campus'),
       city, country, address_line, timezone, true
FROM   schools;

/* --------------------------------------------------- a posting is somewhere */

ALTER TABLE job_postings
  ADD COLUMN campus_id text REFERENCES school_campuses(id);

UPDATE job_postings p
SET    campus_id = c.id
FROM   school_campuses c
WHERE  c.school_id = p.school_id AND c.is_primary;

CREATE INDEX ON job_postings (campus_id);

-- A posting may only name a campus of its own school. Obvious, and exactly
-- the sort of obvious thing a form field gets wrong.
CREATE FUNCTION job_postings_campus_belongs() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.campus_id IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM school_campuses
                     WHERE id = NEW.campus_id AND school_id = NEW.school_id
                       AND deleted_at IS NULL) THEN
    RAISE EXCEPTION 'that campus does not belong to this school';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER job_postings_campus_belongs
  BEFORE INSERT OR UPDATE OF campus_id, school_id ON job_postings
  FOR EACH ROW EXECUTE FUNCTION job_postings_campus_belongs();

/* ------------------------------------------------------- who may do this */

/**
 * One answer to "may this person change the school", raised rather than
 * returned so every caller fails the same way. The TypeScript updater holds
 * the column allow-list, the way `updateCandidate` does; this holds the
 * authorisation, the way everything else in this schema does.
 */
CREATE FUNCTION school_assert_may_edit(p_actor_school_user_id text, p_school_id text)
  RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM school_users
                 WHERE id = p_actor_school_user_id AND school_id = p_school_id
                   AND deleted_at IS NULL) THEN
    RAISE EXCEPTION 'you may only edit your own school';
  END IF;

  IF NOT school_user_has(p_actor_school_user_id, 'edit_school') THEN
    RAISE EXCEPTION 'changing the school page needs the edit_school permission';
  END IF;
END $$;

CREATE FUNCTION school_campus_add(
    p_actor_school_user_id text, p_school_id text, p_name text,
    p_city text DEFAULT NULL, p_country text DEFAULT NULL,
    p_address text DEFAULT NULL, p_timezone text DEFAULT NULL)
  RETURNS text LANGUAGE plpgsql AS $$
DECLARE v_id text;
BEGIN
  PERFORM school_assert_may_edit(p_actor_school_user_id, p_school_id);

  INSERT INTO school_campuses (school_id, name, city, country, address_line, timezone,
                               is_primary)
  VALUES (p_school_id, btrim(p_name), p_city, p_country, p_address, p_timezone,
          NOT EXISTS (SELECT 1 FROM school_campuses
                      WHERE school_id = p_school_id AND deleted_at IS NULL))
  RETURNING id INTO v_id;

  INSERT INTO audit_log (actor_type, actor_id, action, entity_type, entity_id,
                         school_id, after)
  VALUES ('school_user', p_actor_school_user_id, 'school_campus.added',
          'school_campus', v_id, p_school_id,
          jsonb_build_object('name', btrim(p_name), 'city', p_city));

  RETURN v_id;
END $$;

CREATE FUNCTION school_campus_update(
    p_actor_school_user_id text, p_campus_id text, p_name text,
    p_city text, p_country text, p_address text, p_timezone text)
  RETURNS text LANGUAGE plpgsql AS $$
DECLARE v_school text;
BEGIN
  SELECT school_id INTO v_school FROM school_campuses
  WHERE  id = p_campus_id AND deleted_at IS NULL;
  IF v_school IS NULL THEN RAISE EXCEPTION 'no such campus'; END IF;

  PERFORM school_assert_may_edit(p_actor_school_user_id, v_school);

  UPDATE school_campuses
     SET name = btrim(p_name), city = p_city, country = p_country,
         address_line = p_address, timezone = p_timezone
   WHERE id = p_campus_id;

  RETURN p_campus_id;
END $$;

/**
 * Closing a campus.
 *
 * A soft delete, and refused while any posting still names it: a role that
 * loses its location is worse than a campus that stays in a list. The last
 * campus cannot go either — a school is somewhere.
 */
CREATE FUNCTION school_campus_close(p_actor_school_user_id text, p_campus_id text)
  RETURNS text LANGUAGE plpgsql AS $$
DECLARE v_school text; v_primary boolean;
BEGIN
  SELECT school_id, is_primary INTO v_school, v_primary
  FROM   school_campuses WHERE id = p_campus_id AND deleted_at IS NULL;
  IF v_school IS NULL THEN RAISE EXCEPTION 'no such campus'; END IF;

  PERFORM school_assert_may_edit(p_actor_school_user_id, v_school);

  IF EXISTS (SELECT 1 FROM job_postings
             WHERE campus_id = p_campus_id AND status <> 'archived') THEN
    RAISE EXCEPTION 'that campus still has roles on it. Move or archive them first';
  END IF;

  IF (SELECT count(*) FROM school_campuses
      WHERE school_id = v_school AND deleted_at IS NULL) <= 1 THEN
    RAISE EXCEPTION 'a school has at least one campus';
  END IF;

  UPDATE school_campuses SET deleted_at = now(), is_primary = false
   WHERE id = p_campus_id;

  -- The primary has to go somewhere, or the next posting has no default.
  IF v_primary THEN
    UPDATE school_campuses SET is_primary = true
     WHERE id = (SELECT id FROM school_campuses
                 WHERE school_id = v_school AND deleted_at IS NULL
                 ORDER BY created_at LIMIT 1);
  END IF;

  INSERT INTO audit_log (actor_type, actor_id, action, entity_type, entity_id,
                         school_id, before)
  VALUES ('school_user', p_actor_school_user_id, 'school_campus.closed',
          'school_campus', p_campus_id, v_school,
          jsonb_build_object('was_primary', v_primary));

  RETURN p_campus_id;
END $$;

-- What a posting is actually at, for every screen that shows a location.
-- The campus wins where there is one, and the school's own address is the
-- fallback for rows that predate this file.
CREATE VIEW posting_locations AS
SELECT p.id AS posting_id,
       p.school_id,
       c.id   AS campus_id,
       c.name AS campus_name,
       COALESCE(c.city, s.city)       AS city,
       COALESCE(c.country, s.country) AS country,
       (SELECT count(*) FROM school_campuses x
        WHERE x.school_id = p.school_id AND x.deleted_at IS NULL) > 1 AS school_has_campuses
FROM   job_postings p
JOIN   schools s ON s.id = p.school_id
LEFT   JOIN school_campuses c ON c.id = p.campus_id;

COMMIT;

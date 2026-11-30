-- 0032 — and the same for a posting
--
-- 0030 left "a posting with no campus falls back to the school's default" in
-- `createPosting`, which is TypeScript. Every other way a row reaches
-- `job_postings` — the seed, a check, a fix typed at a prompt — produced a
-- role at nowhere. `npm run db:check` found it one assertion after the last
-- one, for the same reason: the suite inserts postings of its own.
--
-- The rule moves to where the table is. The application may still name a
-- campus and the trigger leaves it alone; what it may no longer do is decide
-- the default, because it was the only one that knew it.

BEGIN;

CREATE FUNCTION job_postings_default_campus() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.campus_id IS NULL THEN
    SELECT id INTO NEW.campus_id
    FROM   school_campuses
    WHERE  school_id = NEW.school_id AND is_primary AND deleted_at IS NULL;
  END IF;
  RETURN NEW;
END $$;

-- BEFORE the one that checks the campus belongs to the school, which fires
-- on the same event: Postgres runs them in name order, and `default` sorts
-- ahead of `belongs`. A posting therefore has its campus before anything
-- asks whether that campus is allowed.
CREATE TRIGGER job_postings_default_campus
  BEFORE INSERT ON job_postings
  FOR EACH ROW EXECUTE FUNCTION job_postings_default_campus();

UPDATE job_postings p
SET    campus_id = c.id
FROM   school_campuses c
WHERE  p.campus_id IS NULL AND c.school_id = p.school_id AND c.is_primary;

COMMIT;

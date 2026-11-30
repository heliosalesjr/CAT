-- 0031 — a campus for every school, including the ones not created yet
--
-- 0030 backfilled a default campus for every school that existed when it ran
-- and left the rule there. That is a fact about one afternoon, not an
-- invariant: a school registered through signup the next morning has no
-- campus, so `createPosting`'s fallback finds nothing and the first role at
-- that school is at nowhere.
--
-- Caught by `npm run db:check`, which creates schools of its own in sections
-- 16 to 20 and then asserts in 21 that every school has a default campus.
-- Each section in isolation passed; the suite as a whole did not. That is the
-- argument for the suite running end to end in one transaction.
--
-- The trigger makes it true by construction instead. The campus takes the
-- address the school was registered with, which is the only address anybody
-- has typed at that point.

BEGIN;

CREATE FUNCTION schools_create_default_campus() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO school_campuses (school_id, name, city, country, address_line,
                               timezone, is_primary)
  VALUES (NEW.id,
          COALESCE(NULLIF(btrim(NEW.city), ''), 'Main campus'),
          NEW.city, NEW.country, NEW.address_line, NEW.timezone, true);
  RETURN NULL;
END $$;

CREATE TRIGGER schools_create_default_campus
  AFTER INSERT ON schools
  FOR EACH ROW EXECUTE FUNCTION schools_create_default_campus();

-- Anything registered between 0030 and this file. None today; the statement
-- is what makes that still true if this is applied to another database.
INSERT INTO school_campuses (school_id, name, city, country, address_line, timezone, is_primary)
SELECT s.id, COALESCE(NULLIF(btrim(s.city), ''), 'Main campus'),
       s.city, s.country, s.address_line, s.timezone, true
FROM   schools s
WHERE  NOT EXISTS (SELECT 1 FROM school_campuses c WHERE c.school_id = s.id);

COMMIT;

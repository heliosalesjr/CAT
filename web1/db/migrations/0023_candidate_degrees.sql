-- 0023 — every degree a candidate holds, not only the highest
--
-- The profile had room for one degree and one field, because that is what the
-- ranking reads: the `advanced_degree` criterion, and 0018's two weights. It
-- is not what a candidate has. A BEd plus an MA in educational leadership is
-- two different hires depending on which one the post needs, and the second
-- one had nowhere to go — people were putting it in the headline.
--
-- `highest_degree` AND `degree_field` DO NOT GO AWAY, and nothing that reads
-- them changes. They become derived: the trigger below keeps them equal to
-- the top row of the list. That is what leaves 0018's weights, the
-- advanced_degree criterion and any filter written against the column working
-- untouched, and it makes the pair incapable of contradicting the list the
-- candidate can see. The application stops writing them directly — they are
-- out of EDITABLE in src/lib/db/candidates.ts — so the list is the only way in.
--
-- ORDER IS THE ENUM'S, NOT THE PERSON'S. `highest_degree` is declared
-- bachelors < masters < doctorate in 0001, so "highest" is max(level) and
-- needs no position column. 0012 argued against storing an ordering that
-- nothing ranks, on the grounds that it starts drifting the day something
-- writes to it; the same argument applies here.
--
-- WEIGHTS ARE DELIBERATELY UNTOUCHED. A second master's does not make a
-- profile more complete — completeness scores whether the question has been
-- answered, and the weights have to keep summing to 100 (db:check asserts it).
-- Whether a second degree should move the ranking at all is a product
-- question for the co-founder, not a schema one: today it does not.

BEGIN;

CREATE TABLE candidate_degrees (
  id           bigserial      PRIMARY KEY,
  candidate_id text           NOT NULL REFERENCES candidates(id) ON DELETE CASCADE,
  level        highest_degree NOT NULL,
  -- Nullable for the same reason degree_field is: somebody filling this in
  -- gradually may know they hold a master's before they feel like typing what
  -- it is in. Empty string is not a third state.
  field        text,
  created_at   timestamptz    NOT NULL DEFAULT now(),
  CHECK (field IS NULL OR btrim(field) <> '')
);

-- The lookup every read makes: one candidate's degrees, highest first.
CREATE INDEX ON candidate_degrees (candidate_id, level DESC, created_at, id);

-- The same degree in the same field twice is a slip, not a qualification.
-- COALESCE rather than UNIQUE NULLS NOT DISTINCT so this file still applies
-- on a Postgres older than 15.
CREATE UNIQUE INDEX candidate_degrees_once
  ON candidate_degrees (candidate_id, level, COALESCE(field, ''));

-- One definition of "highest", used by the trigger and by nothing else, so
-- the derivation cannot be written down twice and drift.
CREATE FUNCTION candidate_degrees_sync(p_candidate_id text) RETURNS void
  LANGUAGE plpgsql AS $$
DECLARE top candidate_degrees;
BEGIN
  SELECT * INTO top
  FROM   candidate_degrees
  WHERE  candidate_id = p_candidate_id
  ORDER  BY level DESC, created_at, id
  LIMIT  1;

  -- `top` is NULL when the last degree was removed, and NULL.level is NULL,
  -- so clearing the list clears the pair instead of stranding the old answer.
  UPDATE candidates
  SET    highest_degree = top.level,
         degree_field   = top.field
  WHERE  id = p_candidate_id
    AND  (highest_degree IS DISTINCT FROM top.level
          OR degree_field IS DISTINCT FROM top.field);
END $$;

CREATE FUNCTION candidate_degrees_changed() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  -- Both sides on an update, because moving a row between candidates would
  -- otherwise leave the one it left behind holding a degree it no longer has.
  IF TG_OP <> 'INSERT' THEN PERFORM candidate_degrees_sync(OLD.candidate_id); END IF;
  IF TG_OP <> 'DELETE' THEN PERFORM candidate_degrees_sync(NEW.candidate_id); END IF;
  RETURN NULL;
END $$;

CREATE TRIGGER candidate_degrees_sync_row
  AFTER INSERT OR UPDATE OR DELETE ON candidate_degrees
  FOR EACH ROW EXECUTE FUNCTION candidate_degrees_changed();

-- The 136 profiles that predate the question each hold exactly one degree:
-- the one they already stated. The trigger fires per row and finds the
-- columns already equal, so the sync is a no-op and nobody's completeness
-- moves.
INSERT INTO candidate_degrees (candidate_id, level, field)
SELECT id, highest_degree, NULLIF(btrim(COALESCE(degree_field, '')), '')
FROM   candidates
WHERE  highest_degree IS NOT NULL;

COMMIT;

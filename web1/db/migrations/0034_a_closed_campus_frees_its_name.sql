-- 0034 — a closed campus gives its name back
--
-- 0030 wrote `UNIQUE (school_id, name)` as a table constraint, which does not
-- know about `deleted_at`. So closing the Busan campus kept the name Busan
-- taken, for ever, and a school that closed a site and reopened it two years
-- later could not call it what it is called.
--
-- Found by the check suite: section 21 closes a campus and section 22 adds
-- one with the same name, which is exactly the sequence a school performs
-- over a few years and nobody performs in an afternoon.
--
-- A partial unique index instead, which is how every other soft-deleted
-- thing in this schema is kept unique.

BEGIN;

ALTER TABLE school_campuses DROP CONSTRAINT campus_name_once_per_school;

CREATE UNIQUE INDEX campus_name_once_per_school
  ON school_campuses (school_id, name)
  WHERE deleted_at IS NULL;

COMMIT;

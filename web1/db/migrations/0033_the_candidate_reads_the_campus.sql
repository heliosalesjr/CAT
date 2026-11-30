-- 0033 — the campus reaches the person deciding whether to move
--
-- 0030 stored which campus a role is at and 0032 made sure every role has
-- one, but every screen a CANDIDATE sees still read `schools.city`. For a
-- school with two campuses that is not a small inaccuracy: it is the
-- difference between Seoul and Busan on the one decision — whether to move
-- continents — that the whole product exists to support.
--
-- The two candidate-facing readers are the view below and one query in
-- `candidate-dashboard.ts`. The view is fixed here, where the rule belongs;
-- the query is fixed beside it in the same change.
--
-- `city` and `country` keep their names. Every caller already means "where
-- is this job", and renaming them to campus_city would be a rename of the
-- question rather than of the answer. `campus_name` is added for the case a
-- school has more than one and the name is what people say — "the Busan
-- campus" — while the city alone would be ambiguous for two campuses in one
-- city.

BEGIN;

CREATE OR REPLACE VIEW candidate_applications AS
SELECT a.id              AS application_id,
       a.candidate_id,
       a.stage,
       a.stage_changed_at,
       a.applied_at,
       a.rankable,
       a.not_rankable_reason,
       a.rejection_reason,
       a.feedback_sent_at,
       a.messaging_unlocked_at IS NOT NULL AS can_message,
       p.id              AS posting_id,
       p.title,
       p.role_family,
       p.subjects,
       p.specialisms,
       p.status          AS posting_status,
       s.id              AS school_id,
       s.name            AS school_name,
       -- The campus, falling back to the school's own address. The fallback
       -- is unreachable while 0031 and 0032 hold; it is here so this view
       -- cannot be the thing that breaks if they ever do not.
       COALESCE(c.city, s.city)       AS city,
       COALESCE(c.country, s.country) AS country,
       c.name                         AS campus_name,
       (SELECT count(*) FROM school_campuses x
        WHERE x.school_id = s.id AND x.deleted_at IS NULL) > 1 AS school_has_campuses
FROM   applications a
JOIN   job_postings p ON p.id = a.job_posting_id
JOIN   schools s      ON s.id = a.school_id
LEFT   JOIN school_campuses c ON c.id = p.campus_id;

COMMIT;

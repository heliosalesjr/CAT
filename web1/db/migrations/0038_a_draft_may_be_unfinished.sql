-- 0038 — a draft may be unfinished
--
-- 0004 wrote `CHECK (cardinality(ranking_criteria) BETWEEN 3 AND 5)` on the
-- table, so a role without three ranking criteria could not exist at all —
-- not even as a draft. The form therefore refused to save "half a role", which
-- is the one thing a draft is for: a head of school writes the title and the
-- subject on Tuesday and comes back on Friday with the criteria worked out.
--
-- The rule that matters is about what candidates see. A role that is live (or
-- paused, or closed) was live: it has to have been ordered by something, so
-- the 3-to-5 stands for every status except two. A DRAFT is not public yet,
-- and an ARCHIVED role may be a draft somebody shelved (set_posting_status in
-- 0036 allows draft -> archived), so both may carry anywhere from none to five.
-- More than five is still refused for everyone.
--
-- Nothing can slip through the gap: the only way out of `draft` is to be
-- posted, and posted is checked against the 3-to-5 in the same UPDATE.

BEGIN;

ALTER TABLE job_postings DROP CONSTRAINT job_postings_ranking_criteria_check;

ALTER TABLE job_postings ADD CONSTRAINT job_postings_ranking_criteria_check
  CHECK (
    cardinality(ranking_criteria) BETWEEN 3 AND 5
    OR (status IN ('draft', 'archived') AND cardinality(ranking_criteria) BETWEEN 0 AND 5)
  );

COMMIT;

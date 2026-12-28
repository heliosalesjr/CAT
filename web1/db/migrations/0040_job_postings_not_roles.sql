-- 0040 — a vacancy is a "job posting", not a "role"
--
-- "Role" is what a person on a school's team holds, and using it for the
-- vacancy too read as a list of the team. Only sentences people read change;
-- no table, column or function is renamed.

BEGIN;

DO $do$
DECLARE r record; body text;
BEGIN
  FOR r IN SELECT * FROM (VALUES
    ('application_criteria', 'This role ', 'This job '),
    ('application_criteria', 'of this role ', 'of this job '),
    ('candidate_completeness_breakdown', 'which roles reach them', 'which jobs reach them'),
    ('duplicate_posting', 'no such role', 'no such job posting'),
    ('duplicate_posting', 'that role belongs', 'that job posting belongs'),
    ('duplicate_posting', 'may not open a role', 'may not create a job posting'),
    ('job_posting_set_campus', 'no such role', 'no such job posting'),
    ('job_posting_set_campus', 'move a role at', 'move a job posting at'),
    ('job_posting_set_campus', 'moving a role needs', 'moving a job posting needs'),
    ('job_postings_live_needs_verified_school', 'so its roles cannot', 'so its job postings cannot'),
    ('school_campus_close', 'still has roles on it', 'still has job postings on it'),
    ('set_posting_status', 'no such role', 'no such job posting'),
    ('set_posting_status', 'that role belongs', 'that job posting belongs'),
    ('set_posting_status', 'status of a role', 'status of a job posting'),
    ('set_posting_status', 'a % role cannot', 'a % job posting cannot'),
    ('set_posting_status', 'This role has closed.', 'This job has closed.'),
    ('set_posting_status', 'closing this role answers', 'closing this job posting answers'),
    ('why_cannot_apply', 'That role is', 'That job is'),
    ('why_cannot_apply', 'to this role.', 'to this job.'),
    ('why_cannot_apply', 'for this role closed', 'for this job closed'),
    ('why_cannot_apply', 'from this role.', 'from this job.')
  ) AS t(fn, was, becomes)
  LOOP
    SELECT pg_get_functiondef(p.oid) INTO STRICT body
    FROM pg_proc p
    WHERE p.proname = r.fn AND p.pronamespace = 'public'::regnamespace
      AND position(r.was IN p.prosrc) > 0;
    EXECUTE replace(body, r.was, r.becomes);
  END LOOP;
END $do$;

-- The stored notes carry the wording too.
SELECT rerank_everything();

COMMIT;

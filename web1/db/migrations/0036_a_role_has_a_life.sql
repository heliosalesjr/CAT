-- 0036 — a role has a life after it is posted
--
-- The enum has always had five statuses (draft, posted, on_hold, closed,
-- archived) and the product only ever used two. A school could open a role and
-- never pause, end, shelve or bring one back, so "Your roles" was one growing
-- list with no past.
--
-- The rule lives here, not in the page, like every other transition in this
-- schema (see move_application_stage in 0022):
--
--   posted   -> on_hold | closed
--   on_hold  -> posted  | closed
--   draft    -> archived          (shelving a draft)
--   closed   -> archived | draft  (reopening is starting again, as a draft)
--   archived -> draft
--
-- Nothing goes straight back to `posted`, except resuming a paused role: a
-- role that has been closed is re-read and re-published on purpose, and the
-- verified-school trigger from 0021 stays the one place that gate lives.
--
-- CLOSING is the one that touches people. Everybody still in the pipeline —
-- applied, screening, interview or offer — is moved to `rejected` in the same
-- transaction, through move_application_stage() so the audit trail, the
-- permission check and "moving IS the response" all behave exactly as they do
-- one candidate at a time. The reason is the one the candidate is told, so it
-- says what happened rather than passing judgement. `hired` and people who
-- have already left are left alone. The count comes back so the page can say
-- how many people it just answered.

BEGIN;

ALTER TABLE job_postings ADD COLUMN closed_at timestamptz;

-- Best available answer for what already exists: the row was last touched when
-- its status last changed, closing being the end of its useful editing.
UPDATE job_postings SET closed_at = updated_at WHERE status IN ('closed', 'archived');

CREATE FUNCTION set_posting_status(
    p_school_user_id text,
    p_posting_id     text,
    p_to             job_posting_status,
    p_reason         text DEFAULT NULL)
  RETURNS int LANGUAGE plpgsql AS $$
DECLARE
  p          job_postings%ROWTYPE;
  v_rejected int := 0;
  v_reason   text;
  v_app      text;
BEGIN
  SELECT * INTO p FROM job_postings WHERE id = p_posting_id AND deleted_at IS NULL;
  IF p.id IS NULL THEN
    RAISE EXCEPTION 'no such role: %', p_posting_id;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM school_users u
                 WHERE u.id = p_school_user_id AND u.school_id = p.school_id
                   AND u.deleted_at IS NULL) THEN
    RAISE EXCEPTION 'that role belongs to another school';
  END IF;

  IF NOT school_user_has(p_school_user_id, 'post_jobs') THEN
    RAISE EXCEPTION 'you may not change the status of a role';
  END IF;

  IF NOT (   (p.status = 'posted'   AND p_to IN ('on_hold', 'closed'))
          OR (p.status = 'on_hold'  AND p_to IN ('posted', 'closed'))
          OR (p.status = 'draft'    AND p_to = 'archived')
          OR (p.status = 'closed'   AND p_to IN ('archived', 'draft'))
          OR (p.status = 'archived' AND p_to = 'draft')) THEN
    RAISE EXCEPTION 'a % role cannot become %', p.status, p_to;
  END IF;

  IF p_to = 'closed' THEN
    v_reason := COALESCE(NULLIF(btrim(COALESCE(p_reason, '')), ''),
                         'This role has closed.');
    -- Whoever closes it must also be allowed to answer the people in it.
    IF EXISTS (SELECT 1 FROM applications
               WHERE job_posting_id = p.id
                 AND stage IN ('applied', 'screening', 'interview', 'offer'))
       AND NOT school_user_has(p_school_user_id, 'move_stage') THEN
      RAISE EXCEPTION 'closing this role answers its candidates, which needs the permission to move them';
    END IF;

    FOR v_app IN
      SELECT id FROM applications
      WHERE  job_posting_id = p.id
        AND  stage IN ('applied', 'screening', 'interview', 'offer')
      ORDER  BY applied_at
    LOOP
      PERFORM move_application_stage(p_school_user_id, v_app, 'rejected', v_reason);
      v_rejected := v_rejected + 1;
    END LOOP;
  END IF;

  UPDATE job_postings
     SET status    = p_to,
         closed_at = CASE WHEN p_to = 'closed'   THEN now()
                          WHEN p_to = 'archived' THEN COALESCE(closed_at, now())
                          WHEN p_to IN ('draft', 'posted') THEN NULL
                          ELSE closed_at END,
         posted_at = CASE WHEN p_to = 'posted' AND p.posted_at IS NULL THEN now()
                          ELSE posted_at END
   WHERE id = p.id;

  INSERT INTO audit_log (actor_type, actor_id, action, entity_type, entity_id,
                         school_id, before, after)
  VALUES ('school_user', p_school_user_id, 'posting.status_changed', 'job_posting',
          p.id, p.school_id,
          jsonb_build_object('status', p.status),
          jsonb_build_object('status', p_to, 'candidates_answered', v_rejected));

  RETURN v_rejected;
END $$;

COMMIT;

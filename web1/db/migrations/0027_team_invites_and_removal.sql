-- 0027 — taking somebody off a team, and seeing who is on the way in
--
-- 0016 built the whole invite mechanism — issue, accept, single-use hashed
-- token, fourteen-day life — and nothing has ever called it, because there
-- was no screen. 0026 added the screen for roles. This adds the two things
-- that screen still cannot do: let somebody go, and look at the invites that
-- have not been answered yet.
--
-- REMOVAL IS A SOFT DELETE, and that is not squeamishness. `school_users.id`
-- is the author of a stage change, the reader in `document_access_log` and
-- the actor on half the audit log; a hard delete either breaks those or takes
-- the record of what somebody did with them. 0014 made that log append-only
-- for the same reason. `deleted_at` is what every other query already filters
-- on, so a removed account disappears from the product and stays in the
-- history.
--
-- The same invariant as 0026 guards it — a school cannot be left with nobody
-- holding `manage_users` — plus one more: NOBODY REMOVES THEMSELVES HERE.
-- The invariant alone would allow it whenever a second admin exists, and the
-- action is unrecoverable from inside the product. Handing over and leaving
-- are two decisions, and the second one belongs with the person who stays.

BEGIN;

/* ------------------------------------------------------------- removal */

CREATE FUNCTION school_user_apply_removal(
    p_target_id text, p_actor_type text, p_actor_id text)
  RETURNS text LANGUAGE plpgsql AS $$
DECLARE v_school text; v_role school_user_role; v_email text;
BEGIN
  SELECT school_id, role, email INTO v_school, v_role, v_email
  FROM   school_users
  WHERE  id = p_target_id AND deleted_at IS NULL;

  IF v_school IS NULL THEN
    RAISE EXCEPTION 'no such school user: %', p_target_id;
  END IF;

  UPDATE school_users SET deleted_at = now() WHERE id = p_target_id;

  IF NOT school_has_an_admin(v_school) THEN
    RAISE EXCEPTION
      'that would leave % with nobody who can administer users. Give somebody else user administration first.',
      (SELECT name FROM schools WHERE id = v_school);
  END IF;

  -- An invite they issued outlives them unless it is cancelled here: the
  -- token is in somebody's inbox and would still let a stranger in on the
  -- word of an account that no longer exists.
  UPDATE school_user_invites
     SET revoked_at = now(),
         revoked_reason = 'the person who issued it was removed from the school'
   WHERE invited_by_id = p_target_id
     AND accepted_at IS NULL AND revoked_at IS NULL;

  INSERT INTO audit_log (actor_type, actor_id, action, entity_type, entity_id,
                         school_id, before)
  VALUES (p_actor_type, p_actor_id, 'school_user.removed', 'school_user',
          p_target_id, v_school,
          jsonb_build_object('role', v_role, 'email', v_email));

  RETURN p_target_id;
END $$;

CREATE FUNCTION school_user_remove(p_actor_school_user_id text, p_target_id text)
  RETURNS text LANGUAGE plpgsql AS $$
DECLARE v_actor_school text; v_target_school text;
BEGIN
  IF p_actor_school_user_id = p_target_id THEN
    RAISE EXCEPTION 'you cannot remove your own account. Somebody else at the school does that';
  END IF;

  SELECT school_id INTO v_actor_school
  FROM   school_users WHERE id = p_actor_school_user_id AND deleted_at IS NULL;
  SELECT school_id INTO v_target_school
  FROM   school_users WHERE id = p_target_id AND deleted_at IS NULL;

  IF v_actor_school IS NULL OR v_target_school IS NULL
     OR v_actor_school <> v_target_school THEN
    RAISE EXCEPTION 'you may only remove somebody at your own school';
  END IF;

  IF NOT school_user_has(p_actor_school_user_id, 'manage_users') THEN
    RAISE EXCEPTION 'removing somebody needs user administration at this school';
  END IF;

  RETURN school_user_apply_removal(p_target_id, 'school_user', p_actor_school_user_id);
END $$;

CREATE FUNCTION platform_remove_school_user(p_platform_user_id text, p_target_id text)
  RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  PERFORM platform_assert_staff(p_platform_user_id);
  RETURN school_user_apply_removal(p_target_id, 'platform_user', p_platform_user_id);
END $$;

/* ------------------------------------------------------------- invites */

/**
 * Cancelling an invite that has not been answered.
 *
 * A reason is required by the table and asked for by the screen, because
 * "revoked" with no why is the kind of row somebody stares at in six months.
 */
CREATE FUNCTION school_invite_revoke(
    p_actor_school_user_id text, p_invite_id bigint, p_reason text)
  RETURNS bigint LANGUAGE plpgsql AS $$
DECLARE v_school text;
BEGIN
  SELECT school_id INTO v_school
  FROM   school_user_invites
  WHERE  id = p_invite_id AND accepted_at IS NULL AND revoked_at IS NULL;

  IF v_school IS NULL THEN
    RAISE EXCEPTION 'no open invite with that id';
  END IF;

  IF NOT school_user_has(p_actor_school_user_id, 'manage_users')
     OR NOT EXISTS (SELECT 1 FROM school_users
                    WHERE id = p_actor_school_user_id AND school_id = v_school
                      AND deleted_at IS NULL) THEN
    RAISE EXCEPTION 'cancelling an invite needs user administration at this school';
  END IF;

  UPDATE school_user_invites
     SET revoked_at = now(),
         revoked_reason = COALESCE(NULLIF(btrim(p_reason), ''), 'cancelled')
   WHERE id = p_invite_id;

  INSERT INTO audit_log (actor_type, actor_id, action, entity_type, entity_id,
                         school_id, after)
  VALUES ('school_user', p_actor_school_user_id, 'school_invite.revoked',
          'school_user_invite', p_invite_id::text, v_school,
          jsonb_build_object('reason', btrim(p_reason)));

  RETURN p_invite_id;
END $$;

-- Who is on the way in. Expired invites stay in the list rather than
-- vanishing: "I sent that a month ago" is a thing people need to see, and the
-- answer is to send another, which supersedes this one.
CREATE VIEW school_open_invites AS
SELECT i.id,
       i.school_id,
       i.email,
       i.role,
       i.created_at,
       i.expires_at,
       i.expires_at <= now() AS expired,
       btrim(concat_ws(' ', u.first_name, u.last_name)) AS invited_by,
       u.email AS invited_by_email
FROM   school_user_invites i
JOIN   school_users u ON u.id = i.invited_by_id
WHERE  i.accepted_at IS NULL AND i.revoked_at IS NULL;

COMMIT;

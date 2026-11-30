-- 0028 — the per-person delta, from a screen instead of from psql
--
-- 0002 built permissions as a role template plus a delta per person, and the
-- delta has been in use since the bundle was seeded: one principal at Colegio
-- Andino has `view_salary` revoked, which is the whole reason the table
-- exists — a role is a good default and a bad rule.
--
-- Nothing has ever written it from the product. That left two problems, and
-- the second is the worse one:
--
--   * an exception could only be made by somebody with the database URL;
--   * and the team screen printed the role's template rather than what the
--     person actually holds, so for that one principal it said "sees salary"
--     and the database said no. A screen that is confidently wrong about
--     permissions is worse than one that does not mention them.
--
-- The three states are the three states, and the UI says them in those words:
-- a permission comes FROM THE ROLE, is ALLOWED for this person against the
-- role, or is NOT ALLOWED for this person against the role. Clearing the
-- delta is a NULL here, and means "whatever the role says" — not "deny".
--
-- The invariant from 0026 guards this too, and it has to: revoking
-- `manage_users` from the last administrator would lock a school out exactly
-- as surely as demoting them, and this is the quieter way to do it.

BEGIN;

CREATE FUNCTION school_user_apply_grant(
    p_target_id  text,
    p_permission permission,
    p_granted    boolean,     -- NULL clears the delta
    p_actor_type text,
    p_actor_id   text)
  RETURNS void LANGUAGE plpgsql AS $$
DECLARE v_school text; v_was boolean;
BEGIN
  SELECT school_id INTO v_school
  FROM   school_users WHERE id = p_target_id AND deleted_at IS NULL;

  IF v_school IS NULL THEN
    RAISE EXCEPTION 'no such school user: %', p_target_id;
  END IF;

  SELECT granted INTO v_was
  FROM   school_user_grants
  WHERE  school_user_id = p_target_id AND permission = p_permission;

  IF v_was IS NOT DISTINCT FROM p_granted THEN
    RETURN;                              -- nothing to record
  END IF;

  IF p_granted IS NULL THEN
    DELETE FROM school_user_grants
     WHERE school_user_id = p_target_id AND permission = p_permission;
  ELSE
    INSERT INTO school_user_grants (school_user_id, permission, granted, granted_by_id)
    VALUES (p_target_id, p_permission, p_granted,
            CASE WHEN p_actor_type = 'school_user' THEN p_actor_id END)
    ON CONFLICT (school_user_id, permission) DO UPDATE
      SET granted = EXCLUDED.granted,
          granted_by_id = EXCLUDED.granted_by_id,
          created_at = now();
  END IF;

  IF NOT school_has_an_admin(v_school) THEN
    RAISE EXCEPTION
      'that would leave % with nobody who can administer users. Give somebody else user administration first.',
      (SELECT name FROM schools WHERE id = v_school);
  END IF;

  INSERT INTO audit_log (actor_type, actor_id, action, entity_type, entity_id,
                         school_id, before, after)
  VALUES (p_actor_type, p_actor_id, 'school_user.permission_changed',
          'school_user', p_target_id, v_school,
          jsonb_build_object('permission', p_permission, 'granted', v_was),
          jsonb_build_object('permission', p_permission, 'granted', p_granted));
END $$;

CREATE FUNCTION school_user_set_grant(
    p_actor_school_user_id text, p_target_id text,
    p_permission permission, p_granted boolean)
  RETURNS void LANGUAGE plpgsql AS $$
DECLARE v_actor_school text; v_target_school text;
BEGIN
  SELECT school_id INTO v_actor_school
  FROM   school_users WHERE id = p_actor_school_user_id AND deleted_at IS NULL;
  SELECT school_id INTO v_target_school
  FROM   school_users WHERE id = p_target_id AND deleted_at IS NULL;

  IF v_actor_school IS NULL OR v_target_school IS NULL
     OR v_actor_school <> v_target_school THEN
    RAISE EXCEPTION 'you may only change permissions at your own school';
  END IF;

  IF NOT school_user_has(p_actor_school_user_id, 'manage_users') THEN
    RAISE EXCEPTION 'changing permissions needs user administration at this school';
  END IF;

  PERFORM school_user_apply_grant(p_target_id, p_permission, p_granted,
                                  'school_user', p_actor_school_user_id);
END $$;

/** Staff, for the school that has locked itself out this way instead. */
CREATE FUNCTION platform_set_school_user_grant(
    p_platform_user_id text, p_target_id text,
    p_permission permission, p_granted boolean)
  RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM platform_assert_staff(p_platform_user_id);
  PERFORM school_user_apply_grant(p_target_id, p_permission, p_granted,
                                  'platform_user', p_platform_user_id);
END $$;

-- What a role gives, flattened for the screen that has to show the three
-- states. It is `role_permissions` with the enum's own order attached, so
-- the list reads the same everywhere rather than in whatever order a query
-- happened to return.
CREATE VIEW role_permission_matrix AS
SELECT r.code AS role_code,
       p.permission,
       EXISTS (SELECT 1 FROM role_permissions rp
               WHERE rp.role_code = r.code AND rp.permission = p.permission) AS granted,
       p.ord
FROM   roles r
CROSS JOIN (
  SELECT permission, row_number() OVER () AS ord
  FROM   unnest(enum_range(NULL::permission)) AS permission
) p;

COMMIT;

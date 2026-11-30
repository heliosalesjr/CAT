-- 0026 — changing who administers a school
--
-- 0016 settled how somebody GETS into a school and never said how their role
-- changes afterwards. `roleForJoiner` in src/lib/signup.ts makes the first
-- person `hr` and everybody after them `coordinator`, "elevated by an admin
-- who is already there" — and there was no way for an admin to do that, in
-- the product or in SQL. The only path was an UPDATE typed by hand, which is
-- exactly the kind of thing the audit log exists to stop being normal.
--
-- Two doors, because there are two legitimate actors and they are authorised
-- by different things:
--
--   * `school_user_set_role` — somebody holding `manage_users` at that
--     school. The permission, not the role: 0002 lets a per-person grant
--     carry it, and checking `role = 'hr'` would ignore that.
--   * `platform_set_school_user_role` — staff, who belong to no school. The
--     case that needs it is a school whose only admin has left: nobody
--     inside can fix it, and today the answer is "ring the founders", which
--     is precisely when a founder reaches for psql.
--
-- ONE INVARIANT, BOTH DOORS: a school may not be left with nobody holding
-- `manage_users`. It is checked after the write, against
-- `school_user_effective_permissions` — the same view every permission
-- question goes through, so a personal grant counts and an unconfirmed user
-- does not. Re-deriving it from the role here would be a second answer to a
-- question that already has one.
--
-- Demoting yourself is allowed as long as somebody else holds it. That is a
-- real thing people do when they hand over, and the invariant already says
-- what must remain true.

BEGIN;

CREATE FUNCTION school_has_an_admin(p_school_id text) RETURNS boolean
  LANGUAGE sql STABLE AS $$
  SELECT EXISTS (
    SELECT 1
    FROM   school_user_effective_permissions p
    JOIN   school_users u ON u.id = p.school_user_id
    WHERE  u.school_id = p_school_id
      AND  u.deleted_at IS NULL
      AND  p.permission = 'manage_users') $$;

/**
 * The shared half: write the role, record it, and refuse to be the change
 * that leaves a school unadministered.
 *
 * It takes the audit actor as two values rather than looking it up, because
 * the two callers are different kinds of actor and the log has to say which.
 * `actor_type` is text with a CHECK rather than an enum (0011, widened in
 * 0013 and 0014), so the two values below are the ones that constraint
 * already allows.
 */
CREATE FUNCTION school_user_apply_role(
    p_target_id   text,
    p_role        school_user_role,
    p_actor_type  text,
    p_actor_id    text)
  RETURNS school_user_role LANGUAGE plpgsql AS $$
DECLARE v_school text; v_was school_user_role;
BEGIN
  SELECT school_id, role INTO v_school, v_was
  FROM   school_users
  WHERE  id = p_target_id AND deleted_at IS NULL;

  IF v_school IS NULL THEN
    RAISE EXCEPTION 'no such school user: %', p_target_id;
  END IF;

  IF v_was = p_role THEN
    RETURN v_was;                       -- nothing to record
  END IF;

  UPDATE school_users SET role = p_role WHERE id = p_target_id;

  IF NOT school_has_an_admin(v_school) THEN
    RAISE EXCEPTION
      'that would leave % with nobody who can administer users. Give somebody else user administration first.',
      (SELECT name FROM schools WHERE id = v_school);
  END IF;

  INSERT INTO audit_log (actor_type, actor_id, action, entity_type, entity_id,
                         school_id, before, after)
  VALUES (p_actor_type, p_actor_id, 'school_user.role_changed',
          'school_user', p_target_id, v_school,
          jsonb_build_object('role', v_was),
          jsonb_build_object('role', p_role));

  RETURN p_role;
END $$;

/**
 * An admin changing a colleague's role.
 *
 * Same school, checked here rather than trusted from the caller: the target
 * id arrives from a form, and a form field is not a fact.
 */
CREATE FUNCTION school_user_set_role(
    p_actor_school_user_id text, p_target_id text, p_role school_user_role)
  RETURNS school_user_role LANGUAGE plpgsql AS $$
DECLARE v_actor_school text; v_target_school text;
BEGIN
  SELECT school_id INTO v_actor_school
  FROM   school_users WHERE id = p_actor_school_user_id AND deleted_at IS NULL;

  SELECT school_id INTO v_target_school
  FROM   school_users WHERE id = p_target_id AND deleted_at IS NULL;

  IF v_actor_school IS NULL OR v_target_school IS NULL
     OR v_actor_school <> v_target_school THEN
    RAISE EXCEPTION 'you may only change roles at your own school';
  END IF;

  IF NOT school_user_has(p_actor_school_user_id, 'manage_users') THEN
    RAISE EXCEPTION 'changing roles needs user administration at this school';
  END IF;

  RETURN school_user_apply_role(p_target_id, p_role, 'school_user',
                                p_actor_school_user_id);
END $$;

/** Staff, for the school that has locked itself out. */
CREATE FUNCTION platform_set_school_user_role(
    p_platform_user_id text, p_target_id text, p_role school_user_role)
  RETURNS school_user_role LANGUAGE plpgsql AS $$
BEGIN
  PERFORM platform_assert_staff(p_platform_user_id);
  RETURN school_user_apply_role(p_target_id, p_role, 'platform_user',
                                p_platform_user_id);
END $$;

-- Everybody at one school, for the screen that does this. A view rather than
-- a query in TypeScript because it is three joins and the permissions have to
-- come from the same place every other answer does.
CREATE VIEW school_people AS
SELECT u.id                AS school_user_id,
       u.school_id,
       s.name              AS school_name,
       u.email,
       btrim(concat_ws(' ', u.first_name, u.last_name)) AS name,
       u.title,
       u.role,
       u.verified_at IS NOT NULL AS confirmed,
       u.verification_method,
       u.created_at,
       COALESCE((SELECT array_agg(p.permission::text ORDER BY p.permission::text)
                 FROM   school_user_effective_permissions p
                 WHERE  p.school_user_id = u.id), '{}') AS permissions
FROM   school_users u
JOIN   schools s ON s.id = u.school_id
WHERE  u.deleted_at IS NULL;

COMMIT;

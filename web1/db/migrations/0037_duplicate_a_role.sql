-- 0037 — start a role from one you already wrote
--
-- A school re-hires the same post most years, and the honest way to do that
-- today is to type the whole role again. This copies one into a new DRAFT, so
-- nothing is public until somebody has read it and chosen to publish.
--
-- What is copied is everything the school wrote about the role: what it is,
-- who it is for, the package, the screening questions and the ranking set-up.
-- What is not copied is everything that belongs to the old role's life —
-- status, posted/closed dates, counters, its applications and its history —
-- and the two dates a school types for THIS year, `apply_by_date` and
-- `start_date`. A copied closing date is the one field that is wrong in a
-- predictable way: a role re-published with last year's deadline reads as
-- already over.
--
-- The rules are the ones for any other new posting. The caller must hold
-- `post_jobs` at the school the original belongs to, and the new row goes
-- through the same triggers (campus belongs, practice catalog, plan ceiling).

BEGIN;

CREATE FUNCTION duplicate_posting(p_school_user_id text, p_posting_id text)
  RETURNS text LANGUAGE plpgsql AS $$
DECLARE
  p      job_postings%ROWTYPE;
  v_new  text;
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
    RAISE EXCEPTION 'you may not open a role';
  END IF;

  INSERT INTO job_postings (
      school_id, created_by_id, title, role_family, subjects, specialisms,
      division, grade_levels, curriculum_required, employment_type,
      academic_year, status, likelihood, contract_length_years,
      openings_available, min_years_experience, excluded_nationalities,
      cover_letter_required, screening_questions,
      salary_min_usd, salary_max_usd, salary_net_min_usd, salary_net_max_usd,
      housing, housing_stipend_usd, dependent_tuition_covered,
      alternate_titles, ranking_criteria, ai_ranking_enabled, campus_id)
  VALUES (
      p.school_id, p_school_user_id, left(p.title, 190) || ' (copy)', p.role_family,
      p.subjects, p.specialisms, p.division, p.grade_levels, p.curriculum_required,
      p.employment_type, p.academic_year, 'draft', p.likelihood, p.contract_length_years,
      p.openings_available, p.min_years_experience, p.excluded_nationalities,
      p.cover_letter_required, p.screening_questions,
      p.salary_min_usd, p.salary_max_usd, p.salary_net_min_usd, p.salary_net_max_usd,
      p.housing, p.housing_stipend_usd, p.dependent_tuition_covered,
      p.alternate_titles, p.ranking_criteria, p.ai_ranking_enabled, p.campus_id)
  RETURNING id INTO v_new;

  INSERT INTO audit_log (actor_type, actor_id, action, entity_type, entity_id,
                         school_id, after)
  VALUES ('school_user', p_school_user_id, 'posting.duplicated', 'job_posting',
          v_new, p.school_id, jsonb_build_object('from', p.id));

  RETURN v_new;
END $$;

COMMIT;

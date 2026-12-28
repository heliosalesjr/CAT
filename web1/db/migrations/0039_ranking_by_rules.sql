-- 0039 — the ranking, computed
--
-- Every application carries a score and a note for all ten catalog criteria,
-- derived from the candidate's profile and the role by the rules below. No
-- model is called: the same profile and role always give the same answer, and
-- it costs nothing. See DECISIONS.md, "Ranking by rules".
--
-- Nothing has to remember to re-rank. A BEFORE trigger on applications does
-- the arithmetic, and whatever can change an answer (profile, role, campus,
-- school, catalog) touches the rows it affects.

BEGIN;

/* ---------------------------------------------------------- 1. countries */

-- Country and nationality were free text, so "USA" never matched
-- "United States". One list, and every write is rewritten to its spelling.
CREATE TABLE countries (
  name      text PRIMARY KEY,
  continent continent NOT NULL,
  aliases   text[] NOT NULL DEFAULT '{}'
);

INSERT INTO countries (name, continent, aliases) VALUES
  ('Afghanistan', 'Asia', ARRAY[]::text[]),
  ('Albania', 'Europe', ARRAY[]::text[]),
  ('Algeria', 'Africa', ARRAY[]::text[]),
  ('Andorra', 'Europe', ARRAY[]::text[]),
  ('Angola', 'Africa', ARRAY[]::text[]),
  ('Antigua and Barbuda', 'North America', ARRAY[]::text[]),
  ('Argentina', 'South America', ARRAY[]::text[]),
  ('Armenia', 'Asia', ARRAY[]::text[]),
  ('Australia', 'Oceania', ARRAY['australian']::text[]),
  ('Austria', 'Europe', ARRAY[]::text[]),
  ('Azerbaijan', 'Asia', ARRAY[]::text[]),
  ('Bahamas', 'North America', ARRAY[]::text[]),
  ('Bahrain', 'Asia', ARRAY[]::text[]),
  ('Bangladesh', 'Asia', ARRAY[]::text[]),
  ('Barbados', 'North America', ARRAY[]::text[]),
  ('Belarus', 'Europe', ARRAY[]::text[]),
  ('Belgium', 'Europe', ARRAY[]::text[]),
  ('Belize', 'North America', ARRAY[]::text[]),
  ('Benin', 'Africa', ARRAY[]::text[]),
  ('Bermuda', 'North America', ARRAY[]::text[]),
  ('Bhutan', 'Asia', ARRAY[]::text[]),
  ('Bolivia', 'South America', ARRAY[]::text[]),
  ('Bosnia and Herzegovina', 'Europe', ARRAY[]::text[]),
  ('Botswana', 'Africa', ARRAY[]::text[]),
  ('Brazil', 'South America', ARRAY['brasil','brazilian','brasileiro','brasileira']::text[]),
  ('Brunei', 'Asia', ARRAY[]::text[]),
  ('Bulgaria', 'Europe', ARRAY['bulgarian']::text[]),
  ('Burkina Faso', 'Africa', ARRAY[]::text[]),
  ('Burundi', 'Africa', ARRAY[]::text[]),
  ('Cambodia', 'Asia', ARRAY[]::text[]),
  ('Cameroon', 'Africa', ARRAY[]::text[]),
  ('Canada', 'North America', ARRAY['canadian']::text[]),
  ('Cape Verde', 'Africa', ARRAY[]::text[]),
  ('Cayman Islands', 'North America', ARRAY[]::text[]),
  ('Central African Republic', 'Africa', ARRAY[]::text[]),
  ('Chad', 'Africa', ARRAY[]::text[]),
  ('Chile', 'South America', ARRAY[]::text[]),
  ('China', 'Asia', ARRAY['chinese']::text[]),
  ('Colombia', 'South America', ARRAY['colombian']::text[]),
  ('Comoros', 'Africa', ARRAY[]::text[]),
  ('Costa Rica', 'North America', ARRAY[]::text[]),
  ('Croatia', 'Europe', ARRAY[]::text[]),
  ('Cuba', 'North America', ARRAY[]::text[]),
  ('Cyprus', 'Europe', ARRAY[]::text[]),
  ('Czech Republic', 'Europe', ARRAY['czechia']::text[]),
  ('Democratic Republic of the Congo', 'Africa', ARRAY[]::text[]),
  ('Denmark', 'Europe', ARRAY[]::text[]),
  ('Djibouti', 'Africa', ARRAY[]::text[]),
  ('Dominica', 'North America', ARRAY[]::text[]),
  ('Dominican Republic', 'North America', ARRAY[]::text[]),
  ('Ecuador', 'South America', ARRAY[]::text[]),
  ('Egypt', 'Africa', ARRAY['egyptian']::text[]),
  ('El Salvador', 'North America', ARRAY[]::text[]),
  ('Equatorial Guinea', 'Africa', ARRAY[]::text[]),
  ('Eritrea', 'Africa', ARRAY[]::text[]),
  ('Estonia', 'Europe', ARRAY[]::text[]),
  ('Eswatini', 'Africa', ARRAY[]::text[]),
  ('Ethiopia', 'Africa', ARRAY[]::text[]),
  ('Fiji', 'Oceania', ARRAY[]::text[]),
  ('Finland', 'Europe', ARRAY[]::text[]),
  ('France', 'Europe', ARRAY[]::text[]),
  ('Gabon', 'Africa', ARRAY[]::text[]),
  ('Gambia', 'Africa', ARRAY[]::text[]),
  ('Georgia', 'Asia', ARRAY[]::text[]),
  ('Germany', 'Europe', ARRAY['german']::text[]),
  ('Ghana', 'Africa', ARRAY['ghanaian']::text[]),
  ('Greece', 'Europe', ARRAY[]::text[]),
  ('Grenada', 'North America', ARRAY[]::text[]),
  ('Guatemala', 'North America', ARRAY[]::text[]),
  ('Guinea', 'Africa', ARRAY[]::text[]),
  ('Guinea-Bissau', 'Africa', ARRAY[]::text[]),
  ('Guyana', 'South America', ARRAY[]::text[]),
  ('Haiti', 'North America', ARRAY[]::text[]),
  ('Honduras', 'North America', ARRAY[]::text[]),
  ('Hong Kong', 'Asia', ARRAY[]::text[]),
  ('Hungary', 'Europe', ARRAY[]::text[]),
  ('Iceland', 'Europe', ARRAY[]::text[]),
  ('India', 'Asia', ARRAY['indian']::text[]),
  ('Indonesia', 'Asia', ARRAY[]::text[]),
  ('Iran', 'Asia', ARRAY[]::text[]),
  ('Iraq', 'Asia', ARRAY[]::text[]),
  ('Ireland', 'Europe', ARRAY['irish']::text[]),
  ('Israel', 'Asia', ARRAY[]::text[]),
  ('Italy', 'Europe', ARRAY[]::text[]),
  ('Ivory Coast', 'Africa', ARRAY['cote d''ivoire']::text[]),
  ('Jamaica', 'North America', ARRAY[]::text[]),
  ('Japan', 'Asia', ARRAY['japanese']::text[]),
  ('Jordan', 'Asia', ARRAY[]::text[]),
  ('Kazakhstan', 'Asia', ARRAY[]::text[]),
  ('Kenya', 'Africa', ARRAY['kenyan']::text[]),
  ('Kiribati', 'Oceania', ARRAY[]::text[]),
  ('Kosovo', 'Europe', ARRAY[]::text[]),
  ('Kuwait', 'Asia', ARRAY[]::text[]),
  ('Kyrgyzstan', 'Asia', ARRAY[]::text[]),
  ('Laos', 'Asia', ARRAY[]::text[]),
  ('Latvia', 'Europe', ARRAY[]::text[]),
  ('Lebanon', 'Asia', ARRAY[]::text[]),
  ('Lesotho', 'Africa', ARRAY[]::text[]),
  ('Liberia', 'Africa', ARRAY[]::text[]),
  ('Libya', 'Africa', ARRAY[]::text[]),
  ('Liechtenstein', 'Europe', ARRAY[]::text[]),
  ('Lithuania', 'Europe', ARRAY[]::text[]),
  ('Luxembourg', 'Europe', ARRAY[]::text[]),
  ('Macau', 'Asia', ARRAY[]::text[]),
  ('Madagascar', 'Africa', ARRAY[]::text[]),
  ('Malawi', 'Africa', ARRAY[]::text[]),
  ('Malaysia', 'Asia', ARRAY[]::text[]),
  ('Maldives', 'Asia', ARRAY[]::text[]),
  ('Mali', 'Africa', ARRAY[]::text[]),
  ('Malta', 'Europe', ARRAY[]::text[]),
  ('Marshall Islands', 'Oceania', ARRAY[]::text[]),
  ('Mauritania', 'Africa', ARRAY[]::text[]),
  ('Mauritius', 'Africa', ARRAY[]::text[]),
  ('Mexico', 'North America', ARRAY['mexican']::text[]),
  ('Micronesia', 'Oceania', ARRAY[]::text[]),
  ('Moldova', 'Europe', ARRAY[]::text[]),
  ('Monaco', 'Europe', ARRAY[]::text[]),
  ('Mongolia', 'Asia', ARRAY[]::text[]),
  ('Montenegro', 'Europe', ARRAY[]::text[]),
  ('Morocco', 'Africa', ARRAY[]::text[]),
  ('Mozambique', 'Africa', ARRAY[]::text[]),
  ('Myanmar', 'Asia', ARRAY[]::text[]),
  ('Namibia', 'Africa', ARRAY[]::text[]),
  ('Nauru', 'Oceania', ARRAY[]::text[]),
  ('Nepal', 'Asia', ARRAY[]::text[]),
  ('Netherlands', 'Europe', ARRAY['holland','the netherlands','dutch']::text[]),
  ('New Zealand', 'Oceania', ARRAY['new zealander']::text[]),
  ('Nicaragua', 'North America', ARRAY[]::text[]),
  ('Niger', 'Africa', ARRAY[]::text[]),
  ('Nigeria', 'Africa', ARRAY['nigerian']::text[]),
  ('North Korea', 'Asia', ARRAY[]::text[]),
  ('North Macedonia', 'Europe', ARRAY[]::text[]),
  ('Norway', 'Europe', ARRAY['norwegian']::text[]),
  ('Oman', 'Asia', ARRAY[]::text[]),
  ('Pakistan', 'Asia', ARRAY[]::text[]),
  ('Palau', 'Oceania', ARRAY[]::text[]),
  ('Palestine', 'Asia', ARRAY[]::text[]),
  ('Panama', 'North America', ARRAY[]::text[]),
  ('Papua New Guinea', 'Oceania', ARRAY[]::text[]),
  ('Paraguay', 'South America', ARRAY[]::text[]),
  ('Peru', 'South America', ARRAY[]::text[]),
  ('Philippines', 'Asia', ARRAY['filipino','filipina','the philippines']::text[]),
  ('Poland', 'Europe', ARRAY['polish']::text[]),
  ('Portugal', 'Europe', ARRAY[]::text[]),
  ('Qatar', 'Asia', ARRAY[]::text[]),
  ('Republic of the Congo', 'Africa', ARRAY[]::text[]),
  ('Romania', 'Europe', ARRAY[]::text[]),
  ('Russia', 'Europe', ARRAY[]::text[]),
  ('Rwanda', 'Africa', ARRAY[]::text[]),
  ('Saint Kitts and Nevis', 'North America', ARRAY[]::text[]),
  ('Saint Lucia', 'North America', ARRAY[]::text[]),
  ('Saint Vincent and the Grenadines', 'North America', ARRAY[]::text[]),
  ('Samoa', 'Oceania', ARRAY[]::text[]),
  ('San Marino', 'Europe', ARRAY[]::text[]),
  ('Sao Tome and Principe', 'Africa', ARRAY[]::text[]),
  ('Saudi Arabia', 'Asia', ARRAY[]::text[]),
  ('Senegal', 'Africa', ARRAY[]::text[]),
  ('Serbia', 'Europe', ARRAY[]::text[]),
  ('Seychelles', 'Africa', ARRAY[]::text[]),
  ('Sierra Leone', 'Africa', ARRAY[]::text[]),
  ('Singapore', 'Asia', ARRAY[]::text[]),
  ('Slovakia', 'Europe', ARRAY[]::text[]),
  ('Slovenia', 'Europe', ARRAY[]::text[]),
  ('Solomon Islands', 'Oceania', ARRAY[]::text[]),
  ('Somalia', 'Africa', ARRAY[]::text[]),
  ('South Africa', 'Africa', ARRAY['south african']::text[]),
  ('South Korea', 'Asia', ARRAY['korea','republic of korea','korean']::text[]),
  ('South Sudan', 'Africa', ARRAY[]::text[]),
  ('Spain', 'Europe', ARRAY['spanish']::text[]),
  ('Sri Lanka', 'Asia', ARRAY[]::text[]),
  ('Sudan', 'Africa', ARRAY[]::text[]),
  ('Suriname', 'South America', ARRAY[]::text[]),
  ('Sweden', 'Europe', ARRAY['swedish']::text[]),
  ('Switzerland', 'Europe', ARRAY[]::text[]),
  ('Syria', 'Asia', ARRAY[]::text[]),
  ('Taiwan', 'Asia', ARRAY[]::text[]),
  ('Tajikistan', 'Asia', ARRAY[]::text[]),
  ('Tanzania', 'Africa', ARRAY[]::text[]),
  ('Thailand', 'Asia', ARRAY[]::text[]),
  ('Timor-Leste', 'Asia', ARRAY[]::text[]),
  ('Togo', 'Africa', ARRAY[]::text[]),
  ('Tonga', 'Oceania', ARRAY[]::text[]),
  ('Trinidad and Tobago', 'North America', ARRAY[]::text[]),
  ('Tunisia', 'Africa', ARRAY[]::text[]),
  ('Turkey', 'Asia', ARRAY['turkiye']::text[]),
  ('Turkmenistan', 'Asia', ARRAY[]::text[]),
  ('Tuvalu', 'Oceania', ARRAY[]::text[]),
  ('Uganda', 'Africa', ARRAY[]::text[]),
  ('Ukraine', 'Europe', ARRAY[]::text[]),
  ('United Arab Emirates', 'Asia', ARRAY['uae','emirati']::text[]),
  ('United Kingdom', 'Europe', ARRAY['uk','u.k.','great britain','britain','england','scotland','wales','british']::text[]),
  ('United States', 'North America', ARRAY['usa','us','u.s.','u.s.a.','united states of america','america','american']::text[]),
  ('Uruguay', 'South America', ARRAY[]::text[]),
  ('Uzbekistan', 'Asia', ARRAY[]::text[]),
  ('Vanuatu', 'Oceania', ARRAY[]::text[]),
  ('Vatican City', 'Europe', ARRAY[]::text[]),
  ('Venezuela', 'South America', ARRAY[]::text[]),
  ('Vietnam', 'Asia', ARRAY['viet nam']::text[]),
  ('Yemen', 'Asia', ARRAY[]::text[]),
  ('Zambia', 'Africa', ARRAY[]::text[]),
  ('Zimbabwe', 'Africa', ARRAY['zimbabwean']::text[]);

-- A word the list does not know is kept as typed, never dropped or refused.
CREATE FUNCTION country_canonical(p text) RETURNS text
  LANGUAGE sql STABLE AS $$
  SELECT COALESCE(
    (SELECT name FROM countries
      WHERE lower(name) = lower(btrim(p)) OR lower(btrim(p)) = ANY (aliases)
      LIMIT 1),
    NULLIF(btrim(p), '')) $$;

CREATE FUNCTION countries_canonical(p text[]) RETURNS text[]
  LANGUAGE sql STABLE AS $$
  SELECT COALESCE(array_agg(c ORDER BY first), '{}')
  FROM (SELECT country_canonical(x) AS c, min(i) AS first
        FROM unnest(p) WITH ORDINALITY AS u(x, i)
        GROUP BY 1) t
  WHERE c IS NOT NULL $$;

CREATE FUNCTION candidates_canonical_countries() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  NEW.current_country := country_canonical(NEW.current_country);
  NEW.nationality     := country_canonical(NEW.nationality);
  NEW.nationalities   := countries_canonical(NEW.nationalities);
  RETURN NEW;
END $$;
CREATE TRIGGER candidates_canonical_countries
  BEFORE INSERT OR UPDATE ON candidates
  FOR EACH ROW EXECUTE FUNCTION candidates_canonical_countries();

CREATE FUNCTION place_canonical_country() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  NEW.country := country_canonical(NEW.country);
  RETURN NEW;
END $$;
CREATE TRIGGER schools_canonical_country BEFORE INSERT OR UPDATE ON schools
  FOR EACH ROW EXECUTE FUNCTION place_canonical_country();
CREATE TRIGGER school_campuses_canonical_country BEFORE INSERT OR UPDATE ON school_campuses
  FOR EACH ROW EXECUTE FUNCTION place_canonical_country();

CREATE FUNCTION job_postings_canonical_countries() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  NEW.excluded_nationalities := countries_canonical(NEW.excluded_nationalities);
  RETURN NEW;
END $$;
CREATE TRIGGER job_postings_canonical_countries BEFORE INSERT OR UPDATE ON job_postings
  FOR EACH ROW EXECUTE FUNCTION job_postings_canonical_countries();

/* ------------------------------------------------- 2. the ten criteria */

-- 0-100 and one sentence each. 60 is what a role that does not ask gets:
-- the same for everybody, and inside the band that reads as neutral.
CREATE FUNCTION application_criteria(p_candidate_id text, p_posting_id text)
  RETURNS TABLE (criterion text, score int, note text)
  LANGUAGE plpgsql STABLE AS $$
DECLARE
  c candidates%ROWTYPE;
  p job_postings%ROWTYPE;
  land text;          -- the country the role is in
  land_continent continent;
  wanted text[];
  held text[];
  hit int;
  subject_years int;
  passports text[];
  activities int;
  late int;
BEGIN
  SELECT * INTO c FROM candidates WHERE id = p_candidate_id;
  SELECT * INTO p FROM job_postings WHERE id = p_posting_id;

  SELECT country_canonical(COALESCE(
           (SELECT k.country FROM school_campuses k WHERE k.id = p.campus_id),
           s.country))
    INTO land FROM schools s WHERE s.id = p.school_id;
  SELECT continent INTO land_continent FROM countries WHERE name = land;

  wanted := p.subjects || p.specialisms;
  held   := c.subjects || c.specialisms;
  SELECT count(*) INTO hit FROM unnest(wanted) w WHERE w = ANY (held);

  -- years_experience: half total years (15 is full), half years in the
  -- subject (10 is full), the latter only when it is the subject asked for.
  criterion := 'years_experience';
  IF cardinality(wanted) = 0 THEN
    score := round(LEAST(c.years_experience, 15) * 100.0 / 15);
    note  := c.years_experience || ' years in the profession';
  ELSE
    subject_years := CASE WHEN hit > 0 THEN COALESCE(c.years_in_subject, 0) ELSE 0 END;
    score := round(LEAST(c.years_experience, 15) * 50.0 / 15
                 + LEAST(subject_years, 10) * 5.0);
    note  := c.years_experience || ' years in the profession, '
          || CASE WHEN hit > 0 THEN subject_years || ' in this subject'
                  ELSE 'none recorded in this subject' END;
  END IF;
  RETURN NEXT;

  -- curriculum_match: share of the required curricula taught. A sibling
  -- programme (another IB, another Cambridge) earns 40 when none is exact.
  criterion := 'curriculum_match';
  IF cardinality(p.curriculum_required) = 0 THEN
    score := 60; note := 'This role does not ask for a particular curriculum';
  ELSE
    SELECT count(*) INTO hit FROM unnest(p.curriculum_required) r
     WHERE r = ANY (c.curriculum_experience);
    IF hit > 0 THEN
      score := round(hit * 100.0 / cardinality(p.curriculum_required));
      SELECT 'Has taught ' || string_agg(replace(r::text, '_', ' '), ', ') INTO note
        FROM unnest(p.curriculum_required) r WHERE r = ANY (c.curriculum_experience);
    ELSIF EXISTS (SELECT 1 FROM unnest(p.curriculum_required) r,
                               unnest(c.curriculum_experience) h
                   WHERE split_part(r::text, '_', 1) IN ('IB','Cambridge')
                     AND split_part(r::text, '_', 1) = split_part(h::text, '_', 1)) THEN
      score := 40; note := 'Has taught a related programme, not the one required';
    ELSE
      score := 0; note := 'None of the required curricula on the profile';
    END IF;
  END IF;
  RETURN NEXT;

  criterion := 'subject_specialization';
  SELECT count(*) INTO hit FROM unnest(wanted) w WHERE w = ANY (held);
  IF cardinality(wanted) = 0 THEN
    score := 60; note := 'This role does not name a subject';
  ELSIF hit > 0 THEN
    score := round(60 + 40.0 * hit / cardinality(wanted));
    SELECT 'Teaches or specialises in ' || string_agg(w, ', ') INTO note
      FROM unnest(wanted) w WHERE w = ANY (held);
  ELSE
    score := 10; note := 'The subject of this role is not on the profile';
  END IF;
  RETURN NEXT;

  criterion := 'advanced_degree';
  score := CASE c.highest_degree WHEN 'doctorate' THEN 100 WHEN 'masters' THEN 80
                                 WHEN 'bachelors' THEN 55 ELSE 0 END;
  note  := CASE c.highest_degree WHEN 'doctorate' THEN 'Doctorate'
                                 WHEN 'masters' THEN 'Master''s degree'
                                 WHEN 'bachelors' THEN 'Bachelor''s degree'
                                 ELSE 'No degree recorded' END
           || CASE WHEN c.highest_degree IS NOT NULL AND btrim(COALESCE(c.degree_field, '')) <> ''
                   THEN ' in ' || btrim(c.degree_field) ELSE '' END;
  RETURN NEXT;

  criterion := 'availability';
  IF p.start_date IS NULL THEN
    score := 60; note := 'This role has no start date';
  ELSIF c.available_from IS NULL THEN
    score := 0; note := 'No availability date on the profile';
  ELSE
    late := c.available_from - p.start_date;
    score := CASE WHEN late <= 0 THEN 100 WHEN late <= 31 THEN 50
                  WHEN late <= 92 THEN 25 ELSE 0 END;
    note  := 'Available from ' || to_char(c.available_from, 'DD Mon YYYY')
          || CASE WHEN late <= 0 THEN ', in time for the start'
                  ELSE ', ' || late || ' days after the start' END;
  END IF;
  RETURN NEXT;

  -- Kept computing while inactive in the catalog, so switching it on needs no
  -- change here.
  criterion := 'safeguarding_references';
  score := CASE WHEN c.verified_supervisor_references >= 2 THEN 100
                WHEN c.verified_supervisor_references = 1 THEN 60 ELSE 0 END;
  note  := c.verified_supervisor_references || ' verified supervisor reference(s)';
  RETURN NEXT;

  criterion := 'regional_experience';
  IF land_continent IS NULL THEN
    score := 60; note := 'The country of this role is not recorded';
  ELSIF land_continent = ANY (c.regions_worked) THEN
    score := 100; note := 'Has worked in ' || land_continent;
  ELSIF cardinality(c.regions_worked) >= 2 THEN
    score := 60; note := 'International experience, but not in ' || land_continent;
  ELSIF cardinality(c.regions_worked) = 1 THEN
    score := 35; note := 'Has worked on one continent, not ' || land_continent;
  ELSE
    score := 0; note := 'No continents worked in on the profile';
  END IF;
  RETURN NEXT;

  criterion := 'leadership';
  score := LEAST(c.leadership_years, 5) * 20;
  note  := CASE WHEN c.leadership_years = 0 THEN 'No leadership years recorded'
                ELSE c.leadership_years || ' years leading a team' END;
  RETURN NEXT;

  criterion := 'extracurricular';
  activities := cardinality(c.coaching_activities);
  score := CASE WHEN c.coaching_capable AND activities > 0 THEN LEAST(70 + 10 * activities, 100)
                WHEN c.coaching_capable THEN 60
                WHEN activities > 0 THEN 40 ELSE 10 END;
  note  := CASE WHEN activities > 0 THEN 'Activities: ' || array_to_string(c.coaching_activities, ', ')
                WHEN c.coaching_capable THEN 'Can coach, no activity named'
                ELSE 'No coaching or activities recorded' END;
  RETURN NEXT;

  -- A passport of the country is the right to work there. Living there is not.
  criterion := 'local_hire';
  passports := c.nationalities || CASE WHEN c.nationality IS NULL THEN '{}'::text[]
                                       ELSE ARRAY[c.nationality] END;
  IF land IS NULL THEN
    score := 60; note := 'The country of this role is not recorded';
  ELSIF land = ANY (passports) THEN
    score := 100; note := 'Holds a ' || land || ' passport';
  ELSIF c.current_country = land THEN
    score := 60; note := 'Already in ' || land || ', right to work not confirmed';
  ELSE
    score := 15; note := 'Would need to relocate and hold a work permit';
  END IF;
  RETURN NEXT;
END $$;

/* ---------------------------------------------------- 3. the application */

-- Weights over the ACTIVE criteria the role chose, in the role's order, as
-- exact fractions: w(i) = (N - i + 1) / (N(N+1)/2).
CREATE FUNCTION weighted_score(p_posting_id text, p_scores jsonb) RETURNS int
  LANGUAGE sql STABLE AS $$
  WITH chosen AS (
    SELECT u.id, row_number() OVER (ORDER BY u.pos) AS i, count(*) OVER () AS n
    FROM job_postings p,
         unnest(p.ranking_criteria) WITH ORDINALITY AS u(id, pos)
    JOIN criteria_catalog k ON k.id = u.id AND k.active
    WHERE p.id = p_posting_id
  )
  SELECT round(sum((n - i + 1) * (p_scores ->> id)::int)::numeric * 2
               / (max(n) * (max(n) + 1)))::int
  FROM chosen $$;

CREATE FUNCTION applications_score() RETURNS trigger
  LANGUAGE plpgsql AS $$
DECLARE total int;
BEGIN
  SELECT jsonb_object_agg(criterion, score), jsonb_object_agg(criterion, note)
    INTO NEW.criterion_scores, NEW.criterion_notes
  FROM application_criteria(NEW.candidate_id, NEW.job_posting_id);

  total := weighted_score(NEW.job_posting_id, NEW.criterion_scores);

  -- Rule 6: below the threshold there is no score, never a zero.
  IF NOT candidate_is_rankable(NEW.candidate_id) THEN
    NEW.rankable := false; NEW.ai_rank_score := NULL;
    NEW.not_rankable_reason := 'profile_incomplete';
  ELSIF total IS NULL THEN
    NEW.rankable := false; NEW.ai_rank_score := NULL;
    NEW.not_rankable_reason := 'awaiting_ranking';
  ELSE
    NEW.rankable := true; NEW.ai_rank_score := total;
    NEW.not_rankable_reason := NULL;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER applications_score BEFORE INSERT OR UPDATE ON applications
  FOR EACH ROW EXECUTE FUNCTION applications_score();

/* ------------------------------------------------- 4. what re-ranks whom */

CREATE FUNCTION candidates_rerank() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE applications SET rankable = rankable WHERE candidate_id = NEW.id;
  RETURN NULL;
END $$;
CREATE TRIGGER candidates_rerank AFTER UPDATE ON candidates FOR EACH ROW
  WHEN ((OLD.subjects, OLD.specialisms, OLD.curriculum_experience, OLD.years_experience,
         OLD.years_in_subject, OLD.leadership_years, OLD.highest_degree, OLD.degree_field,
         OLD.available_from, OLD.regions_worked, OLD.current_country, OLD.nationality,
         OLD.nationalities, OLD.coaching_capable, OLD.coaching_activities,
         OLD.profile_completeness, OLD.verified_supervisor_references, OLD.deleted_at)
        IS DISTINCT FROM
        (NEW.subjects, NEW.specialisms, NEW.curriculum_experience, NEW.years_experience,
         NEW.years_in_subject, NEW.leadership_years, NEW.highest_degree, NEW.degree_field,
         NEW.available_from, NEW.regions_worked, NEW.current_country, NEW.nationality,
         NEW.nationalities, NEW.coaching_capable, NEW.coaching_activities,
         NEW.profile_completeness, NEW.verified_supervisor_references, NEW.deleted_at))
  EXECUTE FUNCTION candidates_rerank();

CREATE FUNCTION job_postings_rerank() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE applications SET rankable = rankable WHERE job_posting_id = NEW.id;
  RETURN NULL;
END $$;
CREATE TRIGGER job_postings_rerank AFTER UPDATE ON job_postings FOR EACH ROW
  WHEN ((OLD.ranking_criteria, OLD.subjects, OLD.specialisms, OLD.curriculum_required,
         OLD.start_date, OLD.campus_id)
        IS DISTINCT FROM
        (NEW.ranking_criteria, NEW.subjects, NEW.specialisms, NEW.curriculum_required,
         NEW.start_date, NEW.campus_id))
  EXECUTE FUNCTION job_postings_rerank();

CREATE FUNCTION place_rerank() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE applications a SET rankable = a.rankable
    FROM job_postings p
   WHERE p.id = a.job_posting_id
     AND CASE TG_TABLE_NAME WHEN 'schools' THEN p.school_id = NEW.id::text
                            ELSE p.campus_id::text = NEW.id::text END;
  RETURN NULL;
END $$;
CREATE TRIGGER schools_rerank AFTER UPDATE ON schools FOR EACH ROW
  WHEN (OLD.country IS DISTINCT FROM NEW.country) EXECUTE FUNCTION place_rerank();
CREATE TRIGGER school_campuses_rerank AFTER UPDATE ON school_campuses FOR EACH ROW
  WHEN (OLD.country IS DISTINCT FROM NEW.country) EXECUTE FUNCTION place_rerank();

-- Also what to call after moving rankable_threshold().
CREATE FUNCTION rerank_everything() RETURNS void LANGUAGE sql AS $$
  UPDATE applications SET rankable = rankable $$;

CREATE FUNCTION criteria_catalog_rerank() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM rerank_everything();
  RETURN NULL;
END $$;
CREATE TRIGGER criteria_catalog_rerank AFTER UPDATE OF active ON criteria_catalog
  FOR EACH STATEMENT EXECUTE FUNCTION criteria_catalog_rerank();

/* ----------------------------------------- 5. what the school reads back */

-- The notes, so the pipeline can say why. Appended, so nothing else moves.
DO $do$
DECLARE body text := rtrim(pg_get_viewdef('posting_applications'::regclass), '; ');
BEGIN
  body := regexp_replace(body, '\sFROM\s+\(?applications a',
                         ', a.criterion_scores, a.criterion_notes\&');
  EXECUTE 'CREATE OR REPLACE VIEW posting_applications AS ' || body;
END $do$;

/* ------------------------------------------------------- 6. what exists */

-- Nothing can verify a reference yet (no request screen, and Phase 1 stores
-- answers unverified), so it would score everybody 0. Roles that chose it
-- keep the choice; its weight is shared by the others until it is back.
UPDATE criteria_catalog SET active = false WHERE id = 'safeguarding_references';

UPDATE schools SET country = country;
UPDATE school_campuses SET country = country;
UPDATE candidates SET current_country = current_country;
UPDATE job_postings SET excluded_nationalities = excluded_nationalities;
SELECT rerank_everything();

COMMIT;

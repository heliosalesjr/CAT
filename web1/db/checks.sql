-- Behavioural checks for the six actor decisions in DECISIONS.md.
--
-- Run with `npm run db:check` against a SEEDED scratch database. Every
-- statement here runs inside one transaction that the runner rolls back, so
-- the rows it writes never survive — but it is still a development tool and
-- has no business pointing at anything with real people in it.
--
-- Two helpers: check_assert() states what must be true, check_refuses() states
-- what the database must REFUSE. The second one matters more. Most of this
-- schema's value is in what it will not store, and a test suite that only
-- checks the happy path would pass against a schema with every constraint
-- dropped.

CREATE OR REPLACE FUNCTION check_assert(ok boolean, what text) RETURNS void
  LANGUAGE plpgsql AS $$
BEGIN
  IF ok THEN RAISE NOTICE 'ok    %', what;
  ELSE RAISE EXCEPTION 'FAIL  %', what; END IF;
END $$;

CREATE OR REPLACE FUNCTION check_refuses(sql text, what text) RETURNS void
  LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE sql;
  RAISE EXCEPTION 'FAIL  % -- it was ALLOWED', what;
EXCEPTION
  -- invalid_text_representation is how a value outside an enum arrives, and
  -- a closed enum is one of the things this file is here to prove.
  WHEN raise_exception OR check_violation OR unique_violation
    OR not_null_violation OR foreign_key_violation
    OR invalid_text_representation
    -- A generated column refusing a direct write, which is 0035's whole
    -- point: the boolean is a statement about the enum, not a second place
    -- to write.
    OR generated_always THEN
    IF SQLERRM LIKE 'FAIL%' THEN RAISE; END IF;
    RAISE NOTICE 'ok    % -- %', what, left(SQLERRM, 64);
END $$;

-- ===================================================== 1 · permissions
-- The two principals the whole decision rests on.
SELECT check_assert(school_user_has('usr_his_head', 'view_salary'),
  '1 · usr_his_head holds view_salary from the principal template');
SELECT check_assert(NOT school_user_has('usr_cai_principal', 'view_salary'),
  '1 · usr_cai_principal has it revoked per-person, same role');
SELECT check_assert((SELECT count(*) FROM school_user_effective_permissions
                     WHERE school_user_id = 'usr_his_coord') = 2,
  '1 · the coordinator template grants exactly two');

-- ====================================================== 2 · one school
SELECT check_assert((SELECT max(n) FROM (SELECT count(DISTINCT school_id) AS n
                                         FROM school_users GROUP BY id) c) = 1,
  '2 · no user belongs to more than one school');

-- =================================================== 3 · role families
SELECT check_assert(candidate_seeks('tch_0001', 'teacher'),
  '3 · a chemistry teacher seeks a teaching post');
SELECT check_assert((SELECT count(*) FROM (SELECT candidate_id
                                           FROM candidate_role_families
                                           GROUP BY candidate_id
                                           HAVING count(*) > 1) m) > 0,
  '3 · some candidates want more than one kind of post');
SELECT check_assert(
  (SELECT role_families FROM candidates_with_role_families WHERE id = 'tch_0001')
    @> ARRAY['teacher']::role_family[],
  '3 · the flattened view agrees with the table');

-- An undeclared candidate is unfiltered, not excluded: 136 profiles predate
-- the question and dropping them would look exactly like a matching bug.
INSERT INTO candidates (id, first_name, last_name, timezone)
  VALUES ('tch_check_new', 'Undeclared', 'Profile', 'UTC');
SELECT check_assert(candidate_seeks_posting('tch_check_new', 'job_his_counsel'),
  '3 · a candidate who has declared nothing matches anything');
SELECT check_assert(NOT candidate_seeks_posting('tch_0001', 'job_his_counsel'),
  '3 · a declared teacher does not match the counsellor posting');
SELECT check_assert(candidate_seeks_posting('tch_0001', 'job_his_chem'),
  '3 · ... and does match the chemistry posting');

-- =================================================== 4 · never taught
SELECT check_assert((SELECT count(*) FROM candidates
                     WHERE specialisms @> ARRAY['Counseling']) > 0,
  '4 · the bundle''s counsellors carry a specialism');
-- The librarian the schema could not describe before this decision.
INSERT INTO candidates (id, first_name, last_name, timezone, subjects, specialisms)
  VALUES ('tch_check_lib', 'Never', 'Taught', 'UTC', '{}', '{Library & Media}');
INSERT INTO candidate_role_families (candidate_id, role_family)
  VALUES ('tch_check_lib', 'support_staff');
SELECT check_assert((SELECT subjects = '{}' AND specialisms <> '{}'
                     FROM candidates WHERE id = 'tch_check_lib'),
  '4 · a profile with no taught subject at all is storable');
SELECT check_assert(candidate_seeks_posting('tch_check_lib', 'job_his_counsel'),
  '4 · ... and matches a student-support posting');
SELECT check_assert(NOT candidate_seeks_posting('tch_check_lib', 'job_his_chem'),
  '4 · ... and is kept out of the chemistry shortlist');

-- =================================================== 5 · referee link
-- ref_0003 is the one that has been waiting 21 days in the bundle.
SELECT reference_token_issue('ref_0003', repeat('a', 64));
SELECT check_assert((SELECT status = 'requested' FROM references_ WHERE id = 'ref_0003'),
  '5 · issuing a link puts the reference back in requested');
SELECT check_refuses($$INSERT INTO reference_access_tokens
    (reference_id, token_sha256, sent_to_email, expires_at)
    VALUES ('ref_0003', 'NOT-A-DIGEST', 'x@y.z', now() + interval '1 day')$$,
  '5 · the column refuses anything that is not a sha256 digest');
SELECT check_refuses($$INSERT INTO reference_access_tokens
    (reference_id, token_sha256, sent_to_email, expires_at)
    VALUES ('ref_0003', repeat('b', 64), 'x@y.z', now() + interval '1 day')$$,
  '5 · a second live link for the same reference is refused');

-- A reminder issues a replacement, and the first one stops working.
SELECT reference_token_issue('ref_0003', repeat('c', 64));
SELECT check_assert((SELECT revoked_at IS NOT NULL AND revoked_reason IS NOT NULL
                     FROM reference_access_tokens WHERE token_sha256 = repeat('a', 64)),
  '5 · re-issuing revokes the previous link and says why');
SELECT check_refuses($$SELECT reference_token_resolve(repeat('a', 64))$$,
  '5 · the revoked link no longer opens');
SELECT check_refuses($$SELECT reference_token_resolve(repeat('f', 64))$$,
  '5 · an unknown link does not open');

-- Opening the form is not answering it.
SELECT check_assert(reference_token_resolve(repeat('c', 64)) = 'ref_0003',
  '5 · the live link opens and returns its reference');
SELECT check_assert((SELECT first_opened_at IS NOT NULL AND used_at IS NULL
                     FROM reference_access_tokens WHERE token_sha256 = repeat('c', 64)),
  '5 · opening records the visit and consumes nothing');
SELECT check_refuses($$SELECT reference_answer(repeat('c', 64), 'verified')$$,
  '5 · a link can never mint a verified reference in phase 1');
SELECT check_assert(
  reference_answer(repeat('c', 64), 'unverified', 5, 'Excellent colleague.') = 'ref_0003',
  '5 · answering records the response');
SELECT check_assert((SELECT status = 'unverified' AND overall_rating = 5
                     AND responded_at IS NOT NULL AND verification_method = 'one_time_link'
                     FROM references_ WHERE id = 'ref_0003'),
  '5 · ... on the reference itself, with the method named');
SELECT check_assert((SELECT count(*) FROM audit_log
                     WHERE actor_type = 'referee' AND entity_id = 'ref_0003') = 1,
  '5 · ... and in the audit log, as a referee');
SELECT check_refuses(
  $$SELECT reference_answer(repeat('c', 64), 'unverified', 1, 'Changed my mind.')$$,
  '5 · the link is single-use');

-- Expiry. A link cannot be issued already expired, so an aged one is written
-- directly, as if it had been emailed 20 days ago.
SELECT check_refuses(
  $$SELECT reference_token_issue('ref_0004', repeat('d', 64), interval '-1 second')$$,
  '5 · a link cannot be issued already expired');
INSERT INTO reference_access_tokens
    (reference_id, token_sha256, sent_to_email, created_at, expires_at)
  VALUES ('ref_0004', repeat('d', 64), 'referee@example.test',
          now() - interval '20 days', now() - interval '6 days');
SELECT check_refuses($$SELECT reference_token_resolve(repeat('d', 64))$$,
  '5 · an expired link does not open');
UPDATE references_ SET status = 'requested', responded_at = NULL WHERE id = 'ref_0004';
SELECT check_assert(expire_reference_requests() = 1,
  '5 · the sweep moves a reference whose only link expired');
SELECT check_assert((SELECT status = 'expired' FROM references_ WHERE id = 'ref_0004'),
  '5 · ... to expired, rather than leaving it waiting forever');

-- ================================================== 6 · platform staff
INSERT INTO platform_users (id, email, first_name, role)
  VALUES ('plt_check_founder', 'founder@classact.example', 'Founder', 'owner');

-- Tagged $plat$ because the statements it tests are themselves $$-quoted.
DO $plat$
DECLARE v_doc text; v_candidate text;
BEGIN
  SELECT id, candidate_id INTO v_doc, v_candidate
  FROM   documents WHERE status <> 'missing' ORDER BY id LIMIT 1;

  -- 0007's three conditions, unchanged by this migration set.
  PERFORM check_assert(may_read_document('usr_his_hr', v_doc),
    '6 · a school user with view_documents and a screened application may read');
  PERFORM check_assert(NOT may_read_document('usr_his_coord', v_doc),
    '6 · a coordinator at the same school, lacking view_documents, may not');
  PERFORM check_assert(NOT may_read_document('usr_cai_principal', v_doc),
    '6 · a principal who holds view_documents but had no application may not');

  PERFORM check_assert(platform_may_read_document('plt_check_founder', v_doc),
    '6 · a founder may read anything');
  PERFORM check_assert(NOT platform_may_read_document('plt_check_nobody', v_doc),
    '6 · someone who is not platform staff may not');

  INSERT INTO document_access_log (document_id, candidate_id, platform_user_id, action)
    VALUES (v_doc, v_candidate, 'plt_check_founder', 'signed_url_issued');
  PERFORM check_assert((SELECT count(*) FROM document_access_log
                        WHERE platform_user_id = 'plt_check_founder') = 1,
    '6 · a founder''s look is logged');
  PERFORM check_assert((SELECT reader_id = 'plt_check_founder' AND reader_name = 'Founder'
                        FROM document_access_log_readable
                        WHERE reader_type = 'platform_user'),
    '6 · ... and reads back named, in the same view as a school user''s');

  PERFORM check_refuses(format($$INSERT INTO document_access_log
      (document_id, candidate_id, school_user_id, school_id, action)
      VALUES (%L, %L, 'usr_cai_principal', 'sch_andino', 'signed_url_issued')$$,
      v_doc, v_candidate),
    '6 · the log refuses to record a read the rule would have denied');
  PERFORM check_refuses(format($$INSERT INTO document_access_log
      (document_id, candidate_id, school_user_id, school_id, platform_user_id)
      VALUES (%L, %L, 'usr_his_hr', 'sch_hangang', 'plt_check_founder')$$,
      v_doc, v_candidate),
    '6 · a row cannot name two readers at once');
END $plat$;

-- The condition the founders attached to seeing everything: the log is not
-- editable by the people it is there to hold to account.
SELECT check_refuses($$UPDATE document_access_log
    SET platform_user_id = NULL, school_user_id = 'usr_his_hr', school_id = 'sch_hangang'
    WHERE platform_user_id = 'plt_check_founder'$$,
  '6 · a logged look cannot be reassigned to someone else');
SELECT check_refuses(
  $$DELETE FROM document_access_log WHERE platform_user_id = 'plt_check_founder'$$,
  '6 · a logged look cannot be deleted');
SELECT check_refuses($$UPDATE audit_log SET action = 'nothing.happened'$$,
  '6 · audit_log cannot be rewritten');
SELECT check_refuses($$DELETE FROM audit_log$$,
  '6 · audit_log cannot be emptied');

-- The single exception: the erasure flow in 0011 stamping the subject.
UPDATE document_access_log SET subject_anonymised_at = now(), ip = NULL, user_agent = NULL
  WHERE platform_user_id = 'plt_check_founder';
SELECT check_assert((SELECT subject_anonymised_at IS NOT NULL FROM document_access_log
                     WHERE platform_user_id = 'plt_check_founder'),
  '6 · ... except stamping the subject as anonymised, which is allowed');
SELECT check_refuses($$UPDATE document_access_log
    SET subject_anonymised_at = now() - interval '1 day'
    WHERE platform_user_id = 'plt_check_founder'$$,
  '6 · and that stamp cannot be moved once it is set');

-- =============================================== 7 · identity (0015)
-- One person is one actor: the same identity cannot hold both roles, and
-- neither can the same email.
INSERT INTO users (id, email) VALUES ('usr_identity_a', 'both@example.test');
UPDATE candidates SET auth_user_id = 'usr_identity_a' WHERE id = 'tch_0001';
SELECT check_assert((SELECT actor_type FROM actor_for_identity
                     WHERE auth_user_id = 'usr_identity_a') = 'candidate',
  '7 · an identity resolves to exactly one actor');
SELECT check_refuses($$UPDATE school_users SET auth_user_id = 'usr_identity_a'
    WHERE id = 'usr_his_coord'$$,
  '7 · the same identity cannot also act for a school');
SELECT check_refuses($$UPDATE candidates SET email = 'm.szarowicz@example-his.edu'
    WHERE id = 'tch_0002'$$,
  '7 · a school user''s email cannot be reused for a candidate account');
-- As first written this asserted that NO candidate carries a generated id,
-- which is only true of a database nobody has ever signed up to. The first
-- real account made it fail, and because one failure aborts the run, every
-- section after this one stopped being checked at all. What the line is
-- actually claiming is tested here instead, by doing it: a new row gets a
-- generated id, and the bundle keeps the ids it came with.
INSERT INTO candidates (first_name, last_name, timezone, email)
  VALUES ('Generated', 'Identifier', 'UTC', 'generated@check.test');
SELECT check_assert((SELECT id LIKE 'cnd_%' FROM candidates
                     WHERE email = 'generated@check.test'),
  '7 · a new candidate gets a generated id');
SELECT check_assert((SELECT count(*) FROM candidates WHERE id = 'tch_0001') = 1,
  '7 · and the bundle keeps the ids it came with');

-- ====================================== 8 · school affiliation (0016)
-- Step one of the signup form: the work email finds the school.
SELECT check_assert((SELECT school_id FROM schools_for_email('new.hire@example-his.edu'))
                    = 'sch_hangang',
  '8 · a work email selects its school with no human in the loop');
SELECT check_assert(NOT EXISTS (SELECT 1 FROM schools_for_email('someone@gmail.com')),
  '8 · a public address selects nothing');
SELECT check_assert(email_proves_affiliation('new.hire@example-his.edu', 'sch_hangang')
                AND NOT email_proves_affiliation('new.hire@example-his.edu', 'sch_accra'),
  '8 · and proves affiliation to that school only');
SELECT check_refuses($$INSERT INTO school_email_domains (school_id, domain, verified_at, verified_by_id)
    VALUES ('sch_accra', 'gmail.com', now(), 'plt_seed')$$,
  '8 · a public provider cannot stand for a school');

-- Layer 3: pending means nothing, whatever the role says.
INSERT INTO school_users (id, school_id, role, first_name, email)
  VALUES ('usr_pending', 'sch_hangang', 'hr', 'Unproved', 'claim@example-his.edu');
SELECT check_assert((SELECT count(*) FROM school_user_effective_permissions
                     WHERE school_user_id = 'usr_pending') = 0,
  '8 · an unverified school user resolves to zero permissions');
SELECT check_assert(NOT school_user_has('usr_pending', 'view_documents'),
  '8 · ... so the hr template gives them nothing');
SELECT check_assert(NOT may_read_document('usr_pending',
                     (SELECT id FROM documents WHERE status <> 'missing' ORDER BY id LIMIT 1)),
  '8 · ... and they cannot reach a candidate''s documents');
SELECT check_refuses($$SELECT school_invite_issue('sch_hangang', 'x@example-his.edu',
    'coordinator', 'usr_pending', repeat('1', 64))$$,
  '8 · ... and cannot invite anybody either');

-- Invites: the same credential discipline as the referee link.
SELECT check_refuses($$SELECT school_invite_issue('sch_hangang', 'x@example-his.edu',
    'coordinator', 'usr_his_coord', repeat('2', 64))$$,
  '8 · a coordinator without manage_users cannot invite');
SELECT school_invite_issue('sch_hangang', 'newcoord@example-his.edu',
                           'coordinator', 'usr_his_hr', repeat('3', 64));
-- A reminder issues a replacement and the first link stops working, the same
-- discipline the referee link follows in 0013.
SELECT school_invite_issue('sch_hangang', 'newcoord@example-his.edu',
                           'coordinator', 'usr_his_hr', repeat('4', 64));
SELECT check_assert((SELECT revoked_at IS NOT NULL AND revoked_reason IS NOT NULL
                     FROM school_user_invites WHERE token_sha256 = repeat('3', 64)),
  '8 · re-inviting revokes the previous invite and says why');
INSERT INTO users (id, email) VALUES ('usr_invitee', 'newcoord@example-his.edu');
SELECT check_refuses($$SELECT school_invite_accept(repeat('3', 64), 'usr_invitee')$$,
  '8 · the superseded invite no longer opens');
SELECT check_assert(school_invite_accept(repeat('4', 64), 'usr_invitee', 'New', 'Coord')
                    IS NOT NULL,
  '8 · accepting the live invite creates the school user');
SELECT check_assert((SELECT verified_at IS NOT NULL AND verification_method = 'invite'
                     FROM school_users WHERE auth_user_id = 'usr_invitee'),
  '8 · ... already verified, because a verified colleague vouched');
SELECT check_assert(school_user_has(
                     (SELECT id FROM school_users WHERE auth_user_id = 'usr_invitee'),
                     'move_stage'),
  '8 · ... and their role template now resolves');
SELECT check_refuses($$SELECT school_invite_accept(repeat('4', 64), 'usr_invitee')$$,
  '8 · an invite is single-use');

-- ======================================= 9 · practice catalog (0017)
SELECT check_refuses($$UPDATE candidates SET subjects = ARRAY['Maths'] WHERE id = 'tch_0001'$$,
  '9 · "Maths" is not a subject anybody can store');
SELECT check_refuses($$UPDATE candidates SET subjects = ARRAY['Counseling'] WHERE id = 'tch_0001'$$,
  '9 · a practice cannot be filed as a taught subject');
SELECT check_assert((SELECT count(*) FROM practice_options WHERE kind = 'specialism') >= 6,
  '9 · the specialisms decision 4 opened are in the picker');

-- ================================== 10 · profile completeness (0018)
SELECT check_assert((SELECT sum(weight) FROM candidates c, candidate_completeness_breakdown(c)
                     WHERE c.id = 'tch_0001') = 100,
  '10 · the weights sum to 100');
INSERT INTO candidates (id, first_name, last_name, timezone)
  VALUES ('tch_check_bare', 'Just', 'Signed-up', 'UTC');
SELECT check_assert((SELECT profile_completeness < rankable_threshold()
                     FROM candidates WHERE id = 'tch_check_bare'),
  '10 · a profile with only step one is not rankable');
SELECT check_assert(NOT candidate_is_rankable('tch_check_bare'),
  '10 · ... and rule 6 says so through one function');
UPDATE candidates SET headline = 'x', nationality = 'United States',
       subjects = ARRAY['Mathematics'], curriculum_experience = ARRAY['IB_DP']::curriculum[]
  WHERE id = 'tch_check_bare';
SELECT check_assert((SELECT profile_completeness FROM candidates WHERE id = 'tch_check_bare') > 0,
  '10 · filling the form moves the number without anybody writing it');
-- The dial: replacing the threshold inside this transaction changes every
-- answer at once, which is what "easy to change" has to mean.
CREATE OR REPLACE FUNCTION rankable_threshold() RETURNS int
  LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$ SELECT 99 $$;
SELECT check_assert((SELECT count(*) FROM candidates WHERE profile_completeness >= 99)
                    = (SELECT sum(rankable) FROM candidate_completeness_bands),
  '10 · moving the threshold moves the rankable set, with nothing to backfill');

-- Put it back. These all run in one transaction, so a dial left turned here
-- is a dial turned for every section below — which is exactly how section 14
-- first reported that a complete profile was not rankable.
CREATE OR REPLACE FUNCTION rankable_threshold() RETURNS int
  LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$ SELECT 70 $$;
SELECT check_assert(rankable_threshold() = 70,
  '10 · ... and the dial goes back where it was, for the checks that follow');

-- ============================================ 12 · the staff actions (0020)
-- Three things a founder does by hand, and what each one refuses.

INSERT INTO platform_users (id, email, first_name, role)
  VALUES ('plt_check_staff', 'queue.staff@example.test', 'Queue', 'owner');
INSERT INTO platform_users (id, email, first_name, role, deleted_at)
  VALUES ('plt_check_gone', 'left@example.test', 'Gone', 'staff', now());

-- A school nobody has verified, registered the way the form registers one.
INSERT INTO schools (id, name, country, timezone, phone, address_line)
  VALUES ('sch_check_new', 'Check International', 'Testland', 'UTC',
          '+1 555 0199', '9 Test Street');
INSERT INTO school_email_domains (school_id, domain)
  VALUES ('sch_check_new', 'check-international.test');
INSERT INTO school_users (id, school_id, role, first_name, email)
  VALUES ('usr_check_new', 'sch_check_new', 'hr', 'Unconfirmed',
          'head@check-international.test');

SELECT check_assert((SELECT count(*) FROM platform_pending_schools
                     WHERE school_id = 'sch_check_new') = 1,
  '12 · a self-registered school lands in the queue');
SELECT check_assert((SELECT domains_claimed FROM platform_pending_schools
                     WHERE school_id = 'sch_check_new')
                    @> ARRAY['check-international.test'],
  '12 · ... carrying the domain it claims, so one screen is enough to judge it');
SELECT check_assert((SELECT registered_by_email FROM platform_pending_schools
                     WHERE school_id = 'sch_check_new') = 'head@check-international.test',
  '12 · ... and who registered it');

-- Removed staff cannot act, however the request reaches the function.
SELECT check_refuses($$SELECT platform_verify_school('plt_check_gone', 'sch_check_new')$$,
  '12 · a founder who was removed cannot verify a school');
SELECT check_refuses($$SELECT platform_confirm_school_user('plt_check_gone', 'usr_check_new')$$,
  '12 · ... nor confirm a person');
SELECT check_refuses(
  $$SELECT platform_prove_domain('plt_check_gone', 'sch_check_new', 'check-international.test')$$,
  '12 · ... nor prove a domain');

-- Verifying.
SELECT check_assert(platform_verify_school('plt_check_staff', 'sch_check_new')
                    = 'sch_check_new',
  '12 · staff verify the school');
SELECT check_assert((SELECT verification_status = 'verified' AND verified_at IS NOT NULL
                     FROM schools WHERE id = 'sch_check_new'),
  '12 · ... and it reads back verified');
SELECT check_assert((SELECT count(*) FROM audit_log
                     WHERE action = 'school.verified' AND entity_id = 'sch_check_new'
                       AND actor_type = 'platform_user') = 1,
  '12 · ... with the founder named in the append-only log');
SELECT check_refuses($$SELECT platform_verify_school('plt_check_staff', 'sch_check_new')$$,
  '12 · verifying twice is refused rather than silently repeated');
SELECT check_refuses($$SELECT platform_verify_school('plt_check_staff', 'sch_nope')$$,
  '12 · a school that does not exist is refused');

-- Confirming a person is what turns the role template on.
SELECT check_assert((SELECT count(*) FROM school_user_effective_permissions
                     WHERE school_user_id = 'usr_check_new') = 0,
  '12 · an unconfirmed hr user still holds nothing, verified school or not');
SELECT check_assert(platform_confirm_school_user('plt_check_staff', 'usr_check_new')
                    = 'usr_check_new',
  '12 · staff confirm the person');
SELECT check_assert(school_user_has('usr_check_new', 'view_documents'),
  '12 · ... and only now does hr mean hr');
SELECT check_assert((SELECT verification_method = 'manual' AND verified_by_id = 'plt_check_staff'
                     FROM school_users WHERE id = 'usr_check_new'),
  '12 · ... recorded as a human decision, not as a domain match');
SELECT check_refuses($$SELECT platform_confirm_school_user('plt_check_staff', 'usr_check_new')$$,
  '12 · confirming an already-confirmed person is refused');

-- Proving a domain, the one that keeps acting.
SELECT check_assert(NOT EXISTS (SELECT 1 FROM schools_for_email('new@check-international.test')),
  '12 · an unproved domain lets nobody in');
SELECT check_assert(platform_prove_domain('plt_check_staff', 'sch_check_new',
                                          'CHECK-INTERNATIONAL.TEST')
                    = 'check-international.test',
  '12 · staff prove the domain, case and spacing forgiven');
SELECT check_assert((SELECT school_id FROM schools_for_email('new@check-international.test'))
                    = 'sch_check_new',
  '12 · ... and from now on that address selects this school on its own');
SELECT check_refuses(
  $$SELECT platform_prove_domain('plt_check_staff', 'sch_check_new', 'check-international.test')$$,
  '12 · proving the same domain twice is refused');
SELECT check_refuses($$SELECT platform_prove_domain('plt_check_staff', 'sch_check_new', 'gmail.com')$$,
  '12 · a public provider cannot be proved for a school, even by staff');

-- The undo needs a reason, because the log is the only record of why.
SELECT check_refuses($$SELECT platform_unverify_school('plt_check_staff', 'sch_check_new', '  ')$$,
  '12 · un-verifying without a reason is refused');
SELECT check_assert(platform_unverify_school('plt_check_staff', 'sch_check_new',
                                             'phone number was a mobile') = 0,
  '12 · with a reason it goes back to pending, parking 0 live postings');
SELECT check_assert((SELECT count(*) FROM platform_pending_schools
                     WHERE school_id = 'sch_check_new') = 1,
  '12 · ... and reappears in the queue');

-- ============================================= 13 · posting a role (0021)

-- sch_accra is pending in the bundle, and its two roles were parked on load.
SELECT check_assert((SELECT verification_status FROM schools WHERE id = 'sch_accra')
                    <> 'verified',
  '13 · the bundle has one school still waiting on us');
SELECT check_refuses($$UPDATE job_postings SET status = 'posted' WHERE id = 'job_aia_sci'$$,
  '13 · a pending school cannot put a role back on air');
SELECT check_assert((SELECT count(*) FROM job_postings j JOIN schools s ON s.id = j.school_id
                     WHERE j.status = 'posted' AND s.verification_status <> 'verified') = 0,
  '13 · so no live role anywhere belongs to an unverified school');

-- Drafting is still allowed while waiting.
UPDATE job_postings SET status = 'draft' WHERE id = 'job_aia_sci';
SELECT check_assert((SELECT status FROM job_postings WHERE id = 'job_aia_sci') = 'draft',
  '13 · ... but it may still write them as drafts');

-- Verify the school and the same role goes live.
INSERT INTO platform_users (id, email, first_name, role)
  VALUES ('plt_check_post', 'post.staff@example.test', 'Post', 'owner');
SELECT platform_verify_school('plt_check_post', 'sch_accra');
UPDATE job_postings SET status = 'posted' WHERE id = 'job_aia_sci';
SELECT check_assert((SELECT status FROM job_postings WHERE id = 'job_aia_sci') = 'posted',
  '13 · verifying the school is what lets the role go live');

-- And un-verifying takes them off air again, counting what it parked.
SELECT check_assert(platform_unverify_school('plt_check_post', 'sch_accra', 'spot check') = 1,
  '13 · un-verifying parks the live roles and says how many');
SELECT check_assert((SELECT status FROM job_postings WHERE id = 'job_aia_sci') = 'on_hold',
  '13 · ... as on_hold, because the school meant to be hiring');

-- The author must hold post_jobs at that school.
SELECT check_refuses($$INSERT INTO job_postings
    (school_id, created_by_id, title, ranking_criteria)
    VALUES ('sch_hangang', 'usr_his_coord', 'Posted by a coordinator',
            ARRAY['years_experience','curriculum_match','advanced_degree'])$$,
  '13 · a coordinator cannot be recorded as having posted a role');
SELECT check_refuses($$INSERT INTO job_postings
    (school_id, created_by_id, title, ranking_criteria)
    VALUES ('sch_hangang', 'usr_cai_hr', 'Posted from another school',
            ARRAY['years_experience','curriculum_match','advanced_degree'])$$,
  '13 · nor can somebody from a different school');

-- A posting with no author is allowed: an importer has no human behind it.
INSERT INTO job_postings (id, school_id, title, ranking_criteria)
  VALUES ('job_check_noauthor', 'sch_hangang', 'Imported role',
          ARRAY['years_experience','curriculum_match','advanced_degree']);
SELECT check_assert((SELECT created_by_id IS NULL FROM job_postings
                     WHERE id = 'job_check_noauthor'),
  '13 · but no author at all is fine, and honest');

-- The criteria rules from 0004 still hold on this path.
SELECT check_refuses($$INSERT INTO job_postings (school_id, title, status, ranking_criteria)
    VALUES ('sch_hangang', 'Too few', 'posted', ARRAY['years_experience','curriculum_match'])$$,
  '13 · fewer than three criteria cannot go live (0038 lets a draft have them)');
SELECT check_refuses($$INSERT INTO job_postings (school_id, title, ranking_criteria)
    VALUES ('sch_hangang', 'Repeated', ARRAY['years_experience','years_experience','local_hire'])$$,
  '13 · a repeated criterion is refused, because it would double a weight');
SELECT check_refuses($$INSERT INTO job_postings (school_id, title, ranking_criteria)
    VALUES ('sch_hangang', 'Invented', ARRAY['vibes','years_experience','local_hire'])$$,
  '13 · a criterion nobody catalogued is refused');

-- Weights come from position alone, and the generated id works.
SELECT check_assert((SELECT id FROM job_postings WHERE title = 'Imported role')
                    LIKE 'job_%',
  '13 · a posting created without an id gets one');
SELECT check_assert(criterion_weight(1, 5) = 0.333 AND criterion_weight(5, 5) = 0.067,
  '13 · first of five is worth five times the last');
SELECT check_assert(criterion_weight(1, 3) = 0.500,
  '13 · and first of three is worth half of everything');

-- =============================================== 14 · applying (0022)

-- A candidate with nothing to their name yet, and a live role.
INSERT INTO candidates (id, first_name, last_name, timezone, email)
  VALUES ('tch_check_apply', 'Wants', 'A Job', 'UTC', 'wants@example.test');
INSERT INTO candidate_role_families (candidate_id, role_family)
  VALUES ('tch_check_apply', 'teacher');

SELECT check_assert(NOT candidate_is_rankable('tch_check_apply'),
  '14 · a half-filled profile is below the threshold');

-- Applying is allowed anyway: rule 6 holds them out of the ORDERING, not out
-- of the product.
SELECT check_assert(why_cannot_apply('tch_check_apply', 'job_his_chem') IS NULL,
  '14 · ... and may still apply, because rule 6 orders rather than excludes');
SELECT check_assert(apply_to_posting('tch_check_apply', 'job_his_chem') LIKE 'app_%',
  '14 · the application is created with a generated id');
SELECT check_assert((SELECT rankable IS FALSE AND not_rankable_reason = 'profile_incomplete'
                     FROM applications
                     WHERE candidate_id = 'tch_check_apply' AND job_posting_id = 'job_his_chem'),
  '14 · ... not rankable, and the reason says what to fix');
SELECT check_assert((SELECT stage = 'applied' AND school_owes_response
                     FROM applications
                     WHERE candidate_id = 'tch_check_apply' AND job_posting_id = 'job_his_chem'),
  '14 · ... at applied, with the school owing a reply');
SELECT check_assert((SELECT count(*) FROM application_stage_history h
                     JOIN applications a ON a.id = h.application_id
                     WHERE a.candidate_id = 'tch_check_apply') = 1,
  '14 · ... and the pipeline recorded the first step');

SELECT check_refuses($$SELECT apply_to_posting('tch_check_apply', 'job_his_chem')$$,
  '14 · applying twice to the same role is refused');

-- A finished profile gets the other reason, which asks nothing of them.
SELECT check_assert(candidate_is_rankable('tch_0001'),
  '14 · a complete profile is above the threshold');
SELECT check_assert(apply_to_posting('tch_0001', 'job_his_dt') LIKE 'app_%',
  '14 · ... applies');
SELECT check_assert((SELECT rankable AND ai_rank_score IS NOT NULL FROM applications
                     WHERE candidate_id = 'tch_0001' AND job_posting_id = 'job_his_dt'),
  '14 · ... and is scored the moment they apply (0039)');
UPDATE applications SET rankable = false, ai_rank_score = NULL, not_rankable_reason = 'because'
  WHERE candidate_id = 'tch_0001' AND job_posting_id = 'job_his_dt';
SELECT check_assert((SELECT rankable AND not_rankable_reason IS NULL FROM applications
                     WHERE candidate_id = 'tch_0001' AND job_posting_id = 'job_his_dt'),
  '14 · a score cannot be overwritten by hand; the rules write it back (0039)');

-- A role that is not open.
SELECT check_assert(why_cannot_apply('tch_0002', 'job_his_draft') IS NOT NULL,
  '14 · a draft role takes no applications');
SELECT check_refuses($$SELECT apply_to_posting('tch_0002', 'job_his_draft')$$,
  '14 · ... and says so rather than failing quietly');

-- Work permits, read the way a work permit works.
UPDATE job_postings SET excluded_nationalities = ARRAY['United States']
  WHERE id = 'job_cai_span';
INSERT INTO candidates (id, first_name, last_name, timezone, nationality, nationalities)
  VALUES ('tch_check_us', 'Only', 'American', 'UTC', 'United States', ARRAY['United States']);
INSERT INTO candidates (id, first_name, last_name, timezone, nationality, nationalities)
  VALUES ('tch_check_dual', 'Two', 'Passports', 'UTC', 'United States',
          ARRAY['United States', 'Ireland']);
SELECT check_assert(posting_excludes_candidate('job_cai_span', 'tch_check_us'),
  '14 · an excluded nationality blocks the application');
SELECT check_assert(NOT posting_excludes_candidate('job_cai_span', 'tch_check_dual'),
  '14 · ... but a second passport is enough to be hirable');
SELECT check_assert(why_cannot_apply('tch_check_us', 'job_cai_span')
                    LIKE '%work permit%',
  '14 · ... and the refusal explains the permit, not the person');

-- Moving somebody along: who may, and from where.
SELECT check_refuses(format($$SELECT move_application_stage('usr_cai_hr', %L, 'screening')$$,
    (SELECT id FROM applications WHERE candidate_id = 'tch_0001'
      AND job_posting_id = 'job_his_dt')),
  '14 · somebody from another school cannot move the pipeline');
SELECT check_refuses(format($$SELECT move_application_stage('usr_his_head', %L, 'offer')$$,
    (SELECT id FROM applications WHERE candidate_id = 'tch_0001'
      AND job_posting_id = 'job_his_dt')),
  '14 · and nobody skips a stage');

SELECT check_assert(move_application_stage('usr_his_coord',
    (SELECT id FROM applications WHERE candidate_id = 'tch_0001'
      AND job_posting_id = 'job_his_dt'), 'screening') = 'screening',
  '14 · a coordinator may move one step forward');
SELECT check_assert((SELECT docs_unlocked_at IS NOT NULL FROM applications
                     WHERE candidate_id = 'tch_0001' AND job_posting_id = 'job_his_dt'),
  '14 · ... and reaching screening is what unlocks their documents');
SELECT check_assert((SELECT changed_by_id = 'usr_his_coord' FROM application_stage_history h
                     JOIN applications a ON a.id = h.application_id
                     WHERE a.candidate_id = 'tch_0001' AND a.job_posting_id = 'job_his_dt'
                       AND h.stage = 'screening'),
  '14 · ... recorded against the person who did it');

SELECT check_refuses(format($$SELECT move_application_stage('usr_his_coord', %L, 'rejected')$$,
    (SELECT id FROM applications WHERE candidate_id = 'tch_0001'
      AND job_posting_id = 'job_his_dt')),
  '14 · ending an application without a reason is refused');
SELECT check_assert(move_application_stage('usr_his_coord',
    (SELECT id FROM applications WHERE candidate_id = 'tch_0001'
      AND job_posting_id = 'job_his_dt'), 'rejected', 'post withdrawn') = 'rejected',
  '14 · with a reason it ends');
SELECT check_refuses(format($$SELECT move_application_stage('usr_his_coord', %L, 'interview')$$,
    (SELECT id FROM applications WHERE candidate_id = 'tch_0001'
      AND job_posting_id = 'job_his_dt')),
  '14 · and a terminal application stays terminal');

-- Rule 3, made structural rather than remembered.
SELECT check_assert(NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'candidate_applications'
      AND column_name IN ('shortlisted', 'internal_notes')),
  '14 · the candidate-facing view cannot leak a shortlist, by construction');

-- ============================================ 15 · every degree (0023)

-- The pair on `candidates` is derived now. These prove the derivation,
-- because every advanced_degree score and 10 points of completeness read the
-- column and not the list.
INSERT INTO candidates (id, first_name, last_name, timezone)
  VALUES ('tch_check_deg', 'Three', 'Degrees', 'UTC');
INSERT INTO candidate_degrees (candidate_id, level, field) VALUES
  ('tch_check_deg', 'bachelors', 'Chemistry'),
  ('tch_check_deg', 'masters',   'Educational Leadership');

SELECT check_assert((SELECT highest_degree = 'masters' AND degree_field = 'Educational Leadership'
                     FROM candidates WHERE id = 'tch_check_deg'),
  '15 · the pair follows the top of the list');
SELECT check_assert((SELECT count(*) FROM candidate_degrees
                     WHERE candidate_id = 'tch_check_deg') = 2,
  '15 · ... and the degree below it is kept, not replaced');

-- Order is the enum's, so a doctorate added last still takes the top.
INSERT INTO candidate_degrees (candidate_id, level, field)
  VALUES ('tch_check_deg', 'doctorate', 'Science Education');
SELECT check_assert((SELECT highest_degree = 'doctorate'
                     FROM candidates WHERE id = 'tch_check_deg'),
  '15 · a degree added later takes the top if it outranks the others');

DELETE FROM candidate_degrees WHERE candidate_id = 'tch_check_deg' AND level = 'doctorate';
SELECT check_assert((SELECT highest_degree = 'masters'
                     FROM candidates WHERE id = 'tch_check_deg'),
  '15 · removing it hands the top back');
DELETE FROM candidate_degrees WHERE candidate_id = 'tch_check_deg';
SELECT check_assert((SELECT highest_degree IS NULL AND degree_field IS NULL
                     FROM candidates WHERE id = 'tch_check_deg'),
  '15 · and clearing the list clears the pair rather than stranding it');

SELECT check_refuses($$INSERT INTO candidate_degrees (candidate_id, level, field)
                       VALUES ('tch_check_deg', 'masters', 'Education'),
                              ('tch_check_deg', 'masters', 'Education')$$,
  '15 · the same degree in the same field twice is refused');
SELECT check_refuses($$INSERT INTO candidate_degrees (candidate_id, level, field)
                       VALUES ('tch_check_deg', 'masters', '   ')$$,
  '15 · a blank field of study is refused: it is null or it is a field');
SELECT check_refuses($$INSERT INTO candidate_degrees (candidate_id, level)
                       VALUES ('tch_nobody_at_all', 'masters')$$,
  '15 · a degree with no candidate behind it is refused');

-- Nobody in the bundle lost a degree to the backfill.
SELECT check_assert((SELECT count(*) FROM candidates c
                     WHERE c.highest_degree IS NOT NULL
                       AND NOT EXISTS (SELECT 1 FROM candidate_degrees d
                                       WHERE d.candidate_id = c.id)) = 0,
  '15 · every candidate who stated a degree has it in the list');

-- ===================================== 16 · bio, person, household (0024)

-- The headline's five points moved to the bio, and every headline was copied
-- into one, so the weights still sum to 100 and nobody moved band.
SELECT check_assert((SELECT sum(weight) FROM candidate_completeness_breakdown(
                       (SELECT c FROM candidates c WHERE id = 'tch_0001'))) = 100,
  '16 · the weights still sum to 100 after the bio took the headline''s five');
SELECT check_assert(EXISTS (SELECT 1 FROM candidate_completeness_breakdown(
                              (SELECT c FROM candidates c WHERE id = 'tch_0001'))
                            WHERE field = 'short_bio' AND present),
  '16 · a candidate who wrote a headline has answered the bio question');
SELECT check_assert(NOT EXISTS (SELECT 1 FROM candidate_completeness_breakdown(
                                  (SELECT c FROM candidates c WHERE id = 'tch_0001'))
                                WHERE field = 'headline'),
  '16 · and the headline is no longer one of the questions');

-- `dependents` is derived. Nothing may write it directly and have it stick.
INSERT INTO candidates (id, first_name, last_name, timezone, children, partner_relocating)
  VALUES ('tch_check_home', 'Two', 'Children', 'UTC', 2, true);
SELECT check_assert((SELECT dependents = 3 FROM candidates WHERE id = 'tch_check_home'),
  '16 · dependents is a partner plus the children, added up by the database');
UPDATE candidates SET dependents = 99 WHERE id = 'tch_check_home';
SELECT check_assert((SELECT dependents = 3 FROM candidates WHERE id = 'tch_check_home'),
  '16 · ... and writing it directly does not stick');
UPDATE candidates SET partner_relocating = false WHERE id = 'tch_check_home';
SELECT check_assert((SELECT dependents = 2 FROM candidates WHERE id = 'tch_check_home'),
  '16 · ... and the partner leaving takes one off it');

SELECT check_refuses($$UPDATE candidates SET children = -1 WHERE id = 'tch_check_home'$$,
  '16 · a negative number of children is refused');
SELECT check_refuses($$UPDATE candidates SET date_of_birth = DATE '0202-05-01'
                       WHERE id = 'tch_check_home'$$,
  '16 · a mistyped century is refused');
SELECT check_refuses($$UPDATE candidates SET gender = 'other' WHERE id = 'tch_check_home'$$,
  '16 · a gender outside the enum is refused');

-- Two protected characteristics, kept out of the view the school reads.
SELECT check_assert(NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'posting_applications'
      AND column_name IN ('date_of_birth', 'gender')),
  '16 · age and gender are not in what a school sees of an applicant');

-- ============== 17 · continents, contract dates, the certificate (0025)

-- The vocabulary is closed now. This is the one that was costing data: the
-- column held "Brazil" and "USA" beside "East Asia" because it was text.
SELECT check_refuses($$UPDATE candidates SET regions_worked = '{Brazil}'
                       WHERE id = 'tch_0001'$$,
  '17 · a region that is not one of the six continents is refused');
SELECT check_assert(continent_of('Middle East') = 'Asia'
                AND continent_of('Latin America') = 'South America'
                AND continent_of('nowhere') IS NULL,
  '17 · continent_of maps the old vocabulary and admits what it cannot place');
SELECT check_assert((SELECT count(*) FROM candidates c
                     WHERE EXISTS (SELECT 1 FROM unnest(c.regions_worked) r
                                   WHERE continent_of(r::text) IS NULL)) = 0,
  '17 · every region the backfill produced is a continent it can round-trip');

-- The contract dates only have to make sense in order.
SELECT check_refuses($$UPDATE candidates
                       SET current_school_started_on = DATE '2026-08-01',
                           current_school_ends_on    = DATE '2025-06-30'
                       WHERE id = 'tch_0001'$$,
  '17 · a contract that ends before it starts is refused');

-- The certificate is a question for a classroom candidate and nobody else,
-- and the hundred has to add up for both of them.
INSERT INTO candidates (id, first_name, last_name, timezone)
  VALUES ('tch_check_cert', 'No', 'Certificate', 'UTC');
INSERT INTO candidate_role_families (candidate_id, role_family)
  VALUES ('tch_check_cert', 'teacher');
SELECT check_assert((SELECT NOT present FROM candidate_completeness_breakdown('tch_check_cert')
                     WHERE field = 'teaching_certificate'),
  '17 · a classroom candidate without a certificate has not answered it');
SELECT check_assert((SELECT sum(weight) FROM candidate_completeness_breakdown('tch_check_cert')) = 100,
  '17 · ... and the weights still total 100 for them');

UPDATE candidate_role_families SET role_family = 'support_staff'
  WHERE candidate_id = 'tch_check_cert';
SELECT check_assert((SELECT present FROM candidate_completeness_breakdown('tch_check_cert')
                     WHERE field = 'teaching_certificate'),
  '17 · somebody not seeking a classroom post is not asked for one');
SELECT check_assert((SELECT sum(weight) FROM candidate_completeness_breakdown('tch_check_cert')) = 100,
  '17 · ... and the hundred still adds up for them too');
SELECT check_assert((SELECT profile_completeness FROM candidates WHERE id = 'tch_check_cert') =
                    (SELECT sum(weight) FROM candidate_completeness_breakdown('tch_check_cert')
                     WHERE present),
  '17 · and changing the family moved the stored number, not just the view');

-- ========================= 18 · changing who administers (0026)

-- The HR at Hangang may elevate a coordinator there.
SELECT check_assert(
  school_user_set_role('usr_his_hr', 'usr_his_coord', 'principal') = 'principal',
  '18 · an admin may change a colleague''s role at their own school');
SELECT check_assert(school_user_has('usr_his_coord', 'post_jobs'),
  '18 · ... and the new role grants what it says, through the same view');
SELECT check_assert((SELECT count(*) FROM audit_log
                     WHERE action = 'school_user.role_changed'
                       AND entity_id = 'usr_his_coord'
                       AND actor_id = 'usr_his_hr') = 1,
  '18 · ... recorded against the person who did it, with the old role');

-- Who may not: the wrong school, and the wrong permission.
SELECT check_refuses(
  $$SELECT school_user_set_role('usr_cai_hr', 'usr_his_coord', 'hr')$$,
  '18 · an admin at another school may not');
SELECT check_refuses(
  $$SELECT school_user_set_role('usr_his_coord', 'usr_his_head', 'coordinator')$$,
  '18 · somebody without user administration may not, whatever their role');

-- The invariant, on a school built for it: one confirmed administrator and
-- one colleague who is not. Asserting it against a seeded school would pass
-- or fail on how many HRs that school happens to have today.
INSERT INTO schools (id, name, country, timezone, verification_status, verified_at)
  VALUES ('sch_check_solo', 'Solo Admin School', 'Testland', 'UTC', 'verified', now());
-- 0016 insists a confirmed user says how, so these say it.
INSERT INTO school_users (id, school_id, role, first_name, email,
                          verified_at, verification_method)
  VALUES ('usr_solo_hr',    'sch_check_solo', 'hr',          'Only',  'only@solo.test',
          now(), 'manual'),
         ('usr_solo_coord', 'sch_check_solo', 'coordinator', 'Other', 'other@solo.test',
          now(), 'manual');

SELECT check_assert(school_has_an_admin('sch_check_solo'),
  '18 · the school starts with somebody who can administer it');
SELECT check_refuses(
  $$SELECT school_user_set_role('usr_solo_hr', 'usr_solo_hr', 'coordinator')$$,
  '18 · the last administrator cannot step down and strand the school');
SELECT check_refuses(
  $$SELECT platform_set_school_user_role(
      (SELECT id FROM platform_users WHERE deleted_at IS NULL LIMIT 1),
      'usr_solo_hr', 'coordinator')$$,
  '18 · and staff cannot strand it either');

-- Promote first, then the same demotion goes through.
SELECT check_assert(
  school_user_set_role('usr_solo_hr', 'usr_solo_coord', 'hr') = 'hr',
  '18 · promoting somebody else first');
SELECT check_assert(
  school_user_set_role('usr_solo_hr', 'usr_solo_hr', 'coordinator') = 'coordinator',
  '18 · ... lets the outgoing admin hand over');
SELECT check_assert(school_has_an_admin('sch_check_solo'),
  '18 · and the school still has somebody who can administer it');

-- An unconfirmed colleague is not an administrator, whatever their role says:
-- the invariant reads the permission view, and decision 8 empties it.
UPDATE school_users SET verified_at = NULL, verification_method = NULL
 WHERE id = 'usr_solo_coord';
SELECT check_refuses(
  $$SELECT school_user_set_role('usr_solo_coord', 'usr_solo_hr', 'hr')$$,
  '18 · an unconfirmed account cannot administer anybody');

-- Put the administrator back: the UPDATE above went round the function and
-- left the school with nobody, which is the state the next check would be
-- refused for rather than the one it is testing.
UPDATE school_users SET verified_at = now(), verification_method = 'manual'
 WHERE id = 'usr_solo_coord';

-- Staff act across schools, and they are a different actor in the log.
SELECT check_assert(
  platform_set_school_user_role(
    (SELECT id FROM platform_users WHERE deleted_at IS NULL LIMIT 1),
    'usr_solo_hr', 'principal') = 'principal',
  '18 · staff may change a role at a school they do not belong to');
-- By id, not by `at`: every row written in one transaction carries the same
-- now(), so "the latest" is only well defined by the sequence.
SELECT check_assert((SELECT actor_type = 'platform_user' FROM audit_log
                     WHERE action = 'school_user.role_changed'
                       AND entity_id = 'usr_solo_hr'
                     ORDER BY id DESC LIMIT 1),
  '18 · ... and the log says which kind of actor it was');

-- ================= 19 · invites and removal, from the team screen (0027)

INSERT INTO schools (id, name, country, timezone, verification_status, verified_at)
  VALUES ('sch_check_team', 'Team Test School', 'Testland', 'UTC', 'verified', now());
INSERT INTO school_users (id, school_id, role, first_name, email,
                          verified_at, verification_method)
  VALUES ('usr_team_hr',    'sch_check_team', 'hr',          'Ada',  'ada@team.test',
          now(), 'manual'),
         ('usr_team_coord', 'sch_check_team', 'coordinator', 'Bo',   'bo@team.test',
          now(), 'manual');

-- Inviting: who may, and what it refuses.
SELECT check_assert(school_invite_issue('sch_check_team', 'new@team.test', 'principal',
         'usr_team_hr', repeat('a', 64)) > 0,
  '19 · an administrator may invite a colleague');
SELECT check_assert((SELECT count(*) FROM school_open_invites
                     WHERE school_id = 'sch_check_team') = 1,
  '19 · ... and the invite is listed as open until it is answered');
SELECT check_refuses($$SELECT school_invite_issue('sch_check_team', 'other@team.test',
         'coordinator', 'usr_team_coord', repeat('b', 64))$$,
  '19 · somebody without user administration may not invite');
SELECT check_refuses($$SELECT school_invite_issue('sch_check_team', 'ada@team.test',
         'coordinator', 'usr_team_hr', repeat('c', 64))$$,
  '19 · and nobody is invited to a school account they already have');

-- Cancelling needs a reason, and the reason is kept.
SELECT check_assert(school_invite_revoke('usr_team_hr',
         (SELECT id FROM school_open_invites WHERE school_id = 'sch_check_team'),
         'wrong address') > 0,
  '19 · an open invite can be cancelled');
SELECT check_assert((SELECT count(*) FROM school_open_invites
                     WHERE school_id = 'sch_check_team') = 0,
  '19 · ... and stops being listed');
SELECT check_assert((SELECT revoked_reason = 'wrong address' FROM school_user_invites
                     WHERE school_id = 'sch_check_team'),
  '19 · ... with the why kept beside it');

-- Removal.
SELECT check_refuses($$SELECT school_user_remove('usr_team_hr', 'usr_team_hr')$$,
  '19 · nobody removes their own account');
SELECT check_refuses($$SELECT school_user_remove('usr_team_coord', 'usr_team_hr')$$,
  '19 · and removal needs user administration');
SELECT check_assert(school_user_remove('usr_team_hr', 'usr_team_coord') = 'usr_team_coord',
  '19 · an administrator may take somebody off the team');
SELECT check_assert((SELECT deleted_at IS NOT NULL FROM school_users
                     WHERE id = 'usr_team_coord'),
  '19 · ... as a soft delete, so what they did keeps pointing at a row');
SELECT check_assert((SELECT count(*) FROM school_people
                     WHERE school_id = 'sch_check_team') = 1,
  '19 · ... and they are gone from the team screen');
SELECT check_assert((SELECT count(*) FROM audit_log
                     WHERE action = 'school_user.removed'
                       AND entity_id = 'usr_team_coord') = 1,
  '19 · ... recorded with the role they held');

-- The last administrator cannot be removed either, by anybody.
SELECT check_refuses($$SELECT platform_remove_school_user(
      (SELECT id FROM platform_users WHERE deleted_at IS NULL LIMIT 1),
      'usr_team_hr')$$,
  '19 · and the last administrator cannot be removed, even by staff');

-- An invite issued by somebody who is then removed stops working.
INSERT INTO school_users (id, school_id, role, first_name, email,
                          verified_at, verification_method)
  VALUES ('usr_team_hr2', 'sch_check_team', 'hr', 'Cy', 'cy@team.test', now(), 'manual');
SELECT check_assert(school_invite_issue('sch_check_team', 'later@team.test', 'coordinator',
         'usr_team_hr', repeat('d', 64)) > 0,
  '19 · an administrator invites somebody');
SELECT check_assert(school_user_remove('usr_team_hr2', 'usr_team_hr') = 'usr_team_hr',
  '19 · ... and is then removed themselves');
SELECT check_assert((SELECT count(*) FROM school_open_invites
                     WHERE school_id = 'sch_check_team') = 0,
  '19 · ... which cancels the invite they sent, since nobody is vouching now');

-- ====================== 20 · the per-person delta, from a screen (0028)

-- The case that has been in the data since the first seed, and that the team
-- screen used to describe wrongly: a principal whose role grants view_salary
-- and who does not have it.
SELECT check_assert(NOT school_user_has('usr_cai_principal', 'view_salary'),
  '20 · a delta beats the role template');
SELECT check_assert((SELECT granted FROM role_permission_matrix
                     WHERE role_code = 'principal' AND permission = 'view_salary'),
  '20 · ... and the matrix still says the role would have given it');

-- Setting, clearing, and what each means. On a permission the principal's
-- role does NOT give, so the three states are distinguishable.
SELECT check_assert(NOT school_user_has('usr_cai_principal', 'manage_billing'),
  '20 · the role does not give this one');
-- The function returns void, so the assertion is on the effect, not on what
-- it hands back: `void IS NULL` is false and would fail a working call.
SELECT school_user_set_grant('usr_cai_hr', 'usr_cai_principal', 'manage_billing', true);
SELECT check_assert(school_user_has('usr_cai_principal', 'manage_billing'),
  '20 · an administrator may allow one permission against the role');
SELECT check_assert((SELECT count(*) FROM audit_log
                     WHERE action = 'school_user.permission_changed'
                       AND entity_id = 'usr_cai_principal') = 1,
  '20 · ... recorded against whoever did it');

SELECT school_user_set_grant('usr_cai_hr', 'usr_cai_principal', 'manage_billing', NULL);
SELECT check_assert(NOT school_user_has('usr_cai_principal', 'manage_billing'),
  '20 · clearing the delta puts them back on what the role says');
SELECT check_assert((SELECT count(*) FROM school_user_grants
                     WHERE school_user_id = 'usr_cai_principal'
                       AND permission = 'manage_billing') = 0,
  '20 · ... and no row is left behind to explain later');

-- Who may not. A principal holds no manage_users, whatever else they hold.
SELECT check_refuses(
  $$SELECT school_user_set_grant('usr_cai_principal', 'usr_cai_hr', 'manage_billing', true)$$,
  '20 · somebody without user administration may not');
SELECT check_refuses(
  $$SELECT school_user_set_grant('usr_his_hr', 'usr_cai_principal', 'post_jobs', true)$$,
  '20 · nor may an administrator at another school');

-- The quiet way to lock a school out, refused like the loud one.
INSERT INTO schools (id, name, country, timezone, verification_status, verified_at)
  VALUES ('sch_check_perm', 'Permission Test School', 'Testland', 'UTC', 'verified', now());
INSERT INTO school_users (id, school_id, role, first_name, email,
                          verified_at, verification_method)
  VALUES ('usr_perm_hr', 'sch_check_perm', 'hr', 'Only', 'only@perm.test', now(), 'manual');
SELECT check_refuses(
  $$SELECT school_user_set_grant('usr_perm_hr', 'usr_perm_hr', 'manage_users', false)$$,
  '20 · the last administrator cannot sign their own permission away');
SELECT check_assert(school_user_has('usr_perm_hr', 'manage_users'),
  '20 · ... and still holds it afterwards');

-- ============ 21 · campuses and the school's own page (0029, 0030)

-- Every school has exactly one default campus after the backfill, and a
-- posting points at one rather than at a city on the school.
SELECT check_assert((SELECT count(*) FROM schools s
                     WHERE NOT EXISTS (SELECT 1 FROM school_campuses c
                                       WHERE c.school_id = s.id AND c.is_primary
                                         AND c.deleted_at IS NULL)) = 0,
  '21 · every school has a default campus');
SELECT check_assert((SELECT count(*) FROM job_postings WHERE campus_id IS NULL) = 0,
  '21 · and every posting is at one');
SELECT check_assert((SELECT city = 'Seoul' FROM posting_locations
                     WHERE posting_id = 'job_his_chem'),
  '21 · a posting reads its location from its campus');

-- Who may describe the school.
SELECT check_assert(school_user_has('usr_his_hr', 'edit_school'),
  '21 · the role that set the school up may edit it');
SELECT check_assert(NOT school_user_has('usr_his_head', 'edit_school'),
  '21 · a principal may not, until somebody hands it to them');
SELECT check_refuses($$SELECT school_assert_may_edit('usr_his_head', 'sch_hangang')$$,
  '21 · ... and the database says so, not just the screen');
SELECT check_refuses($$SELECT school_assert_may_edit('usr_cai_hr', 'sch_hangang')$$,
  '21 · nor may an administrator of another school');

-- 0028's delta reaches this permission too, which is the whole reason it is
-- a permission rather than a rank.
SELECT school_user_set_grant('usr_his_hr', 'usr_his_head', 'edit_school', true);
SELECT check_assert(school_user_has('usr_his_head', 'edit_school'),
  '21 · one person who is not HR can be given the school page');

-- Adding, closing, and what a campus refuses. On a school of its own: the
-- live database has real campuses now, and an assertion that counts rows at
-- a seeded school is an assertion about somebody's afternoon.
INSERT INTO schools (id, name, country, city, timezone, verification_status, verified_at)
  VALUES ('sch_check_campus', 'Campus Test School', 'Testland', 'Testville', 'UTC',
          'verified', now());
INSERT INTO school_users (id, school_id, role, first_name, email,
                          verified_at, verification_method)
  VALUES ('usr_campus_hr', 'sch_check_campus', 'hr', 'Ada', 'ada@campus.test',
          now(), 'manual'),
         ('usr_campus_coord', 'sch_check_campus', 'coordinator', 'Bo', 'bo@campus.test',
          now(), 'manual');

SELECT check_assert((SELECT count(*) FROM school_campuses
                     WHERE school_id = 'sch_check_campus' AND deleted_at IS NULL) = 1,
  '21 · a school created now gets its default campus from the trigger');

SELECT check_assert(school_campus_add('usr_campus_hr', 'sch_check_campus', 'North',
         'Northville', 'Testland') LIKE 'cmp_%',
  '21 · an editor may add a campus');
SELECT check_assert((SELECT NOT is_primary FROM school_campuses
                     WHERE school_id = 'sch_check_campus' AND name = 'North'),
  '21 · ... and the second one does not become the default');
SELECT check_refuses($$SELECT school_campus_add('usr_campus_coord', 'sch_check_campus', 'South')$$,
  '21 · somebody without the permission may not');
SELECT check_refuses($$SELECT school_campus_add('usr_campus_hr', 'sch_check_campus', 'North')$$,
  '21 · and a campus name is used once per school');

-- A posting may only sit at its own school's campus.
SELECT check_refuses($$UPDATE job_postings SET campus_id =
      (SELECT id FROM school_campuses WHERE school_id = 'sch_check_campus' LIMIT 1)
      WHERE id = 'job_his_chem'$$,
  '21 · a role cannot be put at another school''s campus');

-- Closing one, and the two things that stop it.
SELECT check_assert(school_campus_close('usr_campus_hr',
    (SELECT id FROM school_campuses
     WHERE school_id = 'sch_check_campus' AND name = 'North')) LIKE 'cmp_%',
  '21 · an empty campus can be closed');
SELECT check_assert((SELECT count(*) FROM school_campuses
                     WHERE school_id = 'sch_check_campus' AND deleted_at IS NULL) = 1,
  '21 · ... and drops off the list');
SELECT check_refuses($$SELECT school_campus_close('usr_campus_hr',
      (SELECT id FROM school_campuses
       WHERE school_id = 'sch_check_campus' AND is_primary))$$,
  '21 · a school cannot close its last campus');

-- 0034: the name comes back when the campus closes, because a school that
-- reopens a site calls it what it is called.
SELECT check_assert(school_campus_add('usr_campus_hr', 'sch_check_campus', 'North',
         'Northville', 'Testland') LIKE 'cmp_%',
  '21 · a closed campus gives its name back');

-- ========== 22 · the candidate reads the campus, not the school (0033)

-- A role at a school with two campuses, both created here: the seeded
-- schools now carry real campuses somebody added, and a check that counts
-- them is a check about that.
-- `ai_ranking_enabled` off: the check school is on no plan, and 0009 refuses
-- ranking without one. That rule has its own section; this one is about where
-- the role is.
INSERT INTO job_postings (id, school_id, created_by_id, title, role_family, status,
                          ai_ranking_enabled, ranking_criteria)
  VALUES ('job_check_campus', 'sch_check_campus', 'usr_campus_hr',
          'Maths Teacher', 'teacher', 'posted', false,
          ARRAY['curriculum_match', 'subject_specialization', 'years_experience']);
UPDATE job_postings SET campus_id =
  (SELECT id FROM school_campuses
   WHERE school_id = 'sch_check_campus' AND name = 'North' AND deleted_at IS NULL)
 WHERE id = 'job_check_campus';

SELECT check_assert((SELECT city = 'Northville' AND campus_name = 'North'
                     FROM posting_locations WHERE posting_id = 'job_check_campus'),
  '22 · a role at the second campus is in that campus''s city, not the school''s');
SELECT check_assert((SELECT campus_name = 'North' FROM candidate_applications
                     WHERE posting_id = 'job_check_campus' LIMIT 1)
                IS NOT FALSE,
  '22 · ... and the candidate-facing view carries the campus name');
SELECT check_assert((SELECT city = 'Testville' FROM schools WHERE id = 'sch_check_campus'),
  '22 · while the school keeps the address it is registered at');
SELECT check_assert((SELECT school_has_campuses FROM posting_locations
                     WHERE posting_id = 'job_check_campus'),
  '22 · a school with two campuses says so, so a screen knows to name one');

-- A one-campus school is not asked to name it.
SELECT check_assert((SELECT NOT school_has_campuses FROM posting_locations
                     WHERE posting_id = (SELECT id FROM job_postings
                                         WHERE school_id = 'sch_andino' LIMIT 1)),
  '22 · a one-campus school is not asked to name its campus');
SELECT check_assert((SELECT city = 'Bogotá' FROM posting_locations
                     WHERE posting_id = (SELECT id FROM job_postings
                                         WHERE school_id = 'sch_andino' LIMIT 1)),
  '22 · ... and still reads its one city');

-- The fallback, which 0031 and 0032 make unreachable through the product.
UPDATE job_postings SET campus_id = NULL WHERE id = 'job_check_campus';
SELECT check_assert((SELECT city = 'Testville' FROM posting_locations
                     WHERE posting_id = 'job_check_campus'),
  '22 · a role with no campus falls back to the school, rather than nowhere');

-- ============== 23 · what a role is called, pays and offers (0035)

-- Substitute replaced fractional outright: the old value is gone, not
-- deprecated, so nothing can be stored under it again.
SELECT check_assert('substitute' = ANY(enum_range(NULL::employment_type)::text[]),
  '23 · substitute is one of the employment types');
SELECT check_assert(NOT ('fractional' = ANY(enum_range(NULL::employment_type)::text[])),
  '23 · and fractional is not there to be picked by mistake');

-- Housing has three answers, and the boolean every older reader uses is now
-- a statement about them rather than a second place to write.
UPDATE job_postings SET housing = 'stipend', housing_stipend_usd = 1800
 WHERE id = 'job_his_chem';
SELECT check_assert((SELECT housing_provided FROM job_postings WHERE id = 'job_his_chem'),
  '23 · a housing allowance counts as housing, where it used to read as none');
UPDATE job_postings SET housing = 'none', housing_stipend_usd = NULL
 WHERE id = 'job_his_chem';
SELECT check_assert((SELECT NOT housing_provided FROM job_postings WHERE id = 'job_his_chem'),
  '23 · ... and no housing still reads as none');
SELECT check_refuses($$UPDATE job_postings SET housing_provided = true
                       WHERE id = 'job_his_chem'$$,
  '23 · the boolean cannot be written directly any more');
SELECT check_refuses($$UPDATE job_postings SET housing = 'none', housing_stipend_usd = 900
                       WHERE id = 'job_his_chem'$$,
  '23 · an allowance cannot be left behind an answer that has no allowance');

-- Gross and net, and the typo the constraint is there for.
UPDATE job_postings SET salary_min_usd = 70000, salary_max_usd = 90000,
                        salary_net_min_usd = 55000, salary_net_max_usd = 70000
 WHERE id = 'job_his_chem';
SELECT check_assert((SELECT salary_net_max_usd < salary_max_usd FROM job_postings
                     WHERE id = 'job_his_chem'),
  '23 · a role can state take-home as well as gross');
SELECT check_refuses($$UPDATE job_postings SET salary_net_max_usd = 120000
                       WHERE id = 'job_his_chem'$$,
  '23 · net above gross is refused — it is the wrong box, every time');

-- More than one name for one role.
UPDATE job_postings SET alternate_titles = ARRAY['Deputy Principal']
 WHERE id = 'job_his_chem';
SELECT check_assert((SELECT 'Deputy Principal' = ANY(alternate_titles) FROM job_postings
                     WHERE id = 'job_his_chem'),
  '23 · a role can be found under another name');

-- Moving a role between campuses.
SELECT check_assert(job_posting_set_campus('usr_campus_hr', 'job_check_campus',
    (SELECT id FROM school_campuses
     WHERE school_id = 'sch_check_campus' AND is_primary)) = 'job_check_campus',
  '23 · somebody with post_jobs may move a role to another campus');
SELECT check_refuses($$SELECT job_posting_set_campus('usr_campus_coord', 'job_check_campus',
      (SELECT id FROM school_campuses WHERE school_id='sch_check_campus' AND is_primary))$$,
  '23 · a coordinator may not');
SELECT check_refuses($$SELECT job_posting_set_campus('usr_his_hr', 'job_check_campus',
      (SELECT id FROM school_campuses WHERE school_id='sch_hangang' AND is_primary))$$,
  '23 · and nobody moves a role at a school they are not at');

-- ============================================== 24 · ranking by rules (0039)

SELECT check_assert(country_canonical(' usa ') = 'United States'
                    AND country_canonical('Korea') = 'South Korea'
                    AND country_canonical('Narnia') = 'Narnia',
  '24 · a country is stored under one spelling, and an unknown one is kept');

INSERT INTO candidates (id, first_name, last_name, timezone, email)
  VALUES ('tch_check_rank', 'Rank', 'Me', 'UTC', 'rank@example.test');
INSERT INTO job_postings (id, school_id, title, subjects, curriculum_required,
                          start_date, ranking_criteria)
  VALUES ('job_check_rank', 'sch_hangang', 'Ranked role', ARRAY['Chemistry'],
          ARRAY['IB_DP']::curriculum[], '2027-08-01',
          ARRAY['curriculum_match','leadership','advanced_degree']);

-- The arithmetic, apart from anybody's profile.
SELECT check_assert(weighted_score('job_check_rank',
    '{"curriculum_match":90,"leadership":60,"advanced_degree":30}') = 70,
  '24 · three criteria weigh 1/2, 1/3 and 1/6');

INSERT INTO applications (id, candidate_id, job_posting_id, school_id, rankable, not_rankable_reason)
  VALUES ('app_check_rank', 'tch_check_rank', 'job_check_rank', 'sch_hangang',
          false, 'awaiting_ranking');
SELECT check_assert((SELECT ai_rank_score IS NULL AND not_rankable_reason = 'profile_incomplete'
                     FROM applications WHERE id = 'app_check_rank'),
  '24 · below the threshold there is no score, never a zero');
SELECT check_assert((SELECT count(*) FROM applications, jsonb_object_keys(criterion_notes)
                     WHERE id = 'app_check_rank') = 10,
  '24 · and every criterion has a note all the same');

-- The profile fills in; nobody asks for a re-rank.
UPDATE candidates SET
    subjects = ARRAY['Chemistry'], curriculum_experience = ARRAY['IB_DP']::curriculum[],
    grade_levels = ARRAY['high'], headline = 'Chemistry', nationality = 'american',
    languages = ARRAY['English'], years_experience = 9, years_in_subject = 9,
    available_from = '2027-07-01', regions_worked = ARRAY['Asia']::continent[],
    preferred_regions = ARRAY['Asia']::continent[], leadership_years = 0,
    salary_expectation_min_usd = 50000, salary_expectation_max_usd = 60000
  WHERE id = 'tch_check_rank';
INSERT INTO candidate_role_families (candidate_id, role_family)
  VALUES ('tch_check_rank', 'teacher');
SELECT check_assert((SELECT nationality = 'United States' FROM candidates WHERE id = 'tch_check_rank'),
  '24 · a demonym typed as a nationality becomes the country');
-- curriculum 100, leadership 0, degree 0 -> 100/2
SELECT check_assert((SELECT ai_rank_score = 50 FROM applications WHERE id = 'app_check_rank'),
  '24 · completing the profile scores the application');

UPDATE candidates SET leadership_years = 5 WHERE id = 'tch_check_rank';
SELECT check_assert((SELECT ai_rank_score = 83 FROM applications WHERE id = 'app_check_rank'),
  '24 · editing the profile re-scores it');

UPDATE job_postings SET ranking_criteria = ARRAY['advanced_degree','leadership','curriculum_match']
  WHERE id = 'job_check_rank';
SELECT check_assert((SELECT ai_rank_score = 50 FROM applications WHERE id = 'app_check_rank'),
  '24 · reordering the criteria re-scores it');

UPDATE job_postings SET ranking_criteria = ARRAY['subject_specialization','leadership','curriculum_match']
  WHERE id = 'job_check_rank';
SELECT check_assert((SELECT ai_rank_score = 100 FROM applications WHERE id = 'app_check_rank'),
  '24 · swapping a criterion re-scores it');

UPDATE job_postings SET ranking_criteria = ARRAY['availability','leadership','curriculum_match'],
                        start_date = '2027-01-01'
  WHERE id = 'job_check_rank';
SELECT check_assert((SELECT ai_rank_score = 50 FROM applications WHERE id = 'app_check_rank'),
  '24 · moving the start date re-scores it');

-- An inactive criterion keeps its place in the role and carries no weight.
UPDATE job_postings SET ranking_criteria = ARRAY['safeguarding_references','leadership','advanced_degree']
  WHERE id = 'job_check_rank';
SELECT check_assert((SELECT ai_rank_score = 67 FROM applications WHERE id = 'app_check_rank'),
  '24 · references are off, so the other two share the weight 2:1');
UPDATE criteria_catalog SET active = true WHERE id = 'safeguarding_references';
SELECT check_assert((SELECT ai_rank_score = 33 FROM applications WHERE id = 'app_check_rank'),
  '24 · ... and switching it on re-scores everybody');

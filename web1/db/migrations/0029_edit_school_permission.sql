-- 0029 — a permission for the school's own record
--
-- Alone in its own file, and that is not tidiness: Postgres will not let a
-- new enum value be USED in the transaction that added it, and every
-- migration here runs in one. 0030 is where it is granted and read.
--
-- Why a ninth permission rather than reusing `manage_users`: administering
-- the people at a school and describing the school are different jobs, and
-- the co-founder asked for the second to sit with one person. Making it its
-- own permission means it can also be handed to somebody who is not HR,
-- through the per-person delta in 0028, without giving them the team as well.

BEGIN;

ALTER TYPE permission ADD VALUE IF NOT EXISTS 'edit_school';

COMMIT;

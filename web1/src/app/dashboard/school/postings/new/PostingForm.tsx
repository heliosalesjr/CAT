"use client";

import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { createPostingAction, type PostingState } from "./actions";
import { updatePostingAction } from "../[id]/edit/actions";
import { CountryListField } from "@/components/CountryListField";
import { CriteriaPicker, type CriterionOption } from "./CriteriaPicker";
import {
  CURRICULA,
  DIVISIONS,
  EMPLOYMENT_TYPES,
  HOUSING,
  GRADE_LEVELS,
  LIKELIHOODS,
  ROLE_FAMILIES,
  type PostingDraft,
} from "@/lib/posting-fields";

type Option = { id: string; label: string };

/** A field's name as the person reads it, for the list of what needs fixing. */
const FIELD_LABEL: Record<string, string> = {
  title: "Title", roleFamily: "Kind of post", subjects: "Subjects", specialisms: "Specialism",
  division: "Division", gradeLevels: "Grade levels", curriculumRequired: "Curricula",
  employmentType: "Employment", likelihood: "How certain", applyByDate: "Applications close",
  startDate: "Starts", openingsAvailable: "Openings", contractLengthYears: "Contract length",
  minYearsExperience: "Minimum experience", salaryMinUsd: "Gross salary from",
  salaryMaxUsd: "Gross salary to", salaryNetMinUsd: "Net salary from",
  salaryNetMaxUsd: "Net salary to", housingStipendUsd: "Housing allowance",
  dependentTuitionCovered: "Tuition covered", rankingCriteria: "Ranking criteria",
  alternateTitles: "Also known as",
};

/**
 * One role, in four parts: what it is, who it is for, what it pays, and how
 * the school wants candidates ordered.
 *
 * Two things the form says out loud because the schema enforces them and a
 * silent refusal would be baffling: a teaching role needs a subject (nothing
 * can be matched without one), and a role at a school still being verified
 * can be written but not published.
 */
export function PostingForm({
  criteria,
  subjectOptions,
  specialismOptions,
  canPublish,
  rankingAllowed,
  campuses,
  postingId,
  initial,
  live,
}: {
  criteria: CriterionOption[];
  subjectOptions: Option[];
  specialismOptions: Option[];
  canPublish: boolean;
  rankingAllowed: boolean;
  /** Open campuses, the default first. One of them means no question. */
  campuses: { id: string; name: string; city: string | null }[];
  /** Present when editing a saved draft; absent when opening a new role. */
  postingId?: string;
  initial?: PostingDraft;
  /** Present when the role is already visible to candidates. */
  live?: { lockEligibility: boolean; canEditCriteria: boolean };
}) {
  const d = initial;
  const lock = Boolean(live?.lockEligibility);
  const editing = Boolean(postingId);
  const [state, action, pending] = useActionState<PostingState, FormData>(
    editing ? updatePostingAction : createPostingAction,
    null,
  );
  const [, startTransition] = useTransition();
  const [roleFamily, setRoleFamily] = useState<string>(d?.roleFamily ?? "teacher");
  const [housing, setHousing] = useState<"none" | "provided" | "stipend">(d?.housing ?? "none");
  // Names for one role. The first row is the title above; these are the
  // others it should also be found under.
  const [alternates, setAlternates] = useState<string[]>(d?.alternateTitles ?? []);

  // A refusal is announced where the eye already is — the buttons the person
  // just pressed, at the bottom of a long form — rather than as notes scattered
  // up the page that they have to go and find.
  const noteRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (state) noteRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [state]);

  const problem = (field: string) =>
    state && "problems" in state
      ? state.problems.find((p) => p.field === field)?.message
      : undefined;

  const teaching = roleFamily === "teacher";
  const support = roleFamily === "support_staff";

  return (
    // Submitted by hand rather than through `<form action>`: React clears an
    // action form's fields when the action returns, so a refusal ("a teaching
    // role needs a subject") wiped everything the person had just typed. This
    // sends the same FormData — the pressed button included — and leaves the
    // form as it was.
    <form
      className="np"
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
        startTransition(() => action(fd));
      }}
    >
      {postingId && <input type="hidden" name="postingId" value={postingId} />}
      <section className="dash-section">
        <div className="dash-head">
          <h2>What the job is</h2>
        </div>

        <label className="su-field" data-bad={problem("title") || undefined}>
          <span>Title</span>
          <input name="title" required maxLength={200} placeholder="DP Chemistry Teacher" defaultValue={d?.title} />
          {problem("title") && <span className="su-bad">{problem("title")}</span>}
          <span className="su-hint">
            The one the job is advertised under. If it is known by another
            name, add it below rather than squeezing both in here.
          </span>
        </label>

        {/* One role, more than one name. A candidate searching "Deputy
            Principal" has to reach a posting titled "Head of Secondary" —
            these are what it is also found under, not extra jobs. */}
        <div className="su-field">
          <span>Also known as</span>
          {alternates.map((t, i) => (
            <span key={i} className="np-alt">
              <label className="sr-only" htmlFor={`alt-${i}`}>
                Another name for this job
              </label>
              <input
                id={`alt-${i}`}
                name="alternateTitles"
                value={t}
                maxLength={200}
                placeholder="Deputy Principal"
                onChange={(e) =>
                  setAlternates(alternates.map((x, j) => (j === i ? e.target.value : x)))
                }
              />
              <button
                type="button"
                className="tm-drop"
                onClick={() => setAlternates(alternates.filter((_, j) => j !== i))}
              >
                Remove
              </button>
            </span>
          ))}
          <span>
            <button
              type="button"
              className="btn btn-quiet"
              onClick={() => setAlternates([...alternates, ""])}
            >
              {alternates.length ? "Add another name" : "Add another name for this job"}
            </button>
          </span>
          {problem("alternateTitles") && (
            <span className="su-bad">{problem("alternateTitles")}</span>
          )}
        </div>

        <fieldset className="np-fieldset" disabled={lock}>
          <legend className="su-field"><span>Kind of post</span></legend>
          <div className="su-families">
            {ROLE_FAMILIES.map((r) => (
              <label key={r.value} className="su-family">
                <input
                  type="radio"
                  name="roleFamily"
                  value={r.value}
                  checked={roleFamily === r.value}
                  onChange={() => setRoleFamily(r.value)}
                />
                <span>
                  <strong>{r.label}</strong>
                  <br />
                  <span>{r.blurb}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        <Choices
          name="subjects"
          label={teaching ? "Subjects" : "Subjects, if any"}
          hint={
            teaching
              ? "Required. A candidate is matched on these, so a teaching job without one reaches nobody."
              : "Leave empty if this job does not teach."
          }
          options={subjectOptions}
          disabled={lock}
          initial={d?.subjects}
          problem={problem("subjects")}
          filterable
        />

        {!teaching && (
          <Choices
            name="specialisms"
            label={support ? "Specialism" : "Specialism, if any"}
            hint="Counselling, learning support, library, nursing, admissions."
            options={specialismOptions}
            disabled={lock}
            initial={d?.specialisms}
            problem={problem("specialisms")}
          />
        )}

        {/* The form always says where the role will be, and asks only when
            there is something to ask. Hiding the field outright for a school
            with one campus meant "no choice" and "the field failed to render"
            looked identical — which is exactly how it was first reported. */}
        <label className="su-field">
          <span>Campus</span>
          {campuses.length > 1 ? (
            <>
              <select name="campusId" defaultValue={d?.campusId ?? campuses[0]?.id ?? ""}>
                {campuses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.city && c.city !== c.name ? `${c.name} — ${c.city}` : c.name}
                  </option>
                ))}
              </select>
              <span className="su-hint">
                Where this job actually is. It is what a candidate reads first,
                and what they are deciding to move to.
              </span>
            </>
          ) : (
            <>
              <span className="su-static">
                {campuses[0]
                  ? [campuses[0].name, campuses[0].city].filter(
                      (v, i, a) => v && a.indexOf(v) === i,
                    ).join(" · ")
                  : "Your school's address"}
              </span>
              <span className="su-hint">
                Your only campus, so there is nothing to choose.{" "}
                <a href="/dashboard/school/profile">Add another</a> and this
                becomes a question on every posting.
              </span>
            </>
          )}
        </label>

        <div className="su-fields two">
          <label className="su-field">
            <span>Division</span>
            <select name="division" defaultValue={d?.division ?? ""}>
              <option value="">Not specified</option>
              {DIVISIONS.map((d) => (
                <option key={d.value} value={d.value}>{d.label}</option>
              ))}
            </select>
          </label>
          <label className="su-field">
            <span>Academic year</span>
            <input name="academicYear" placeholder="2027-2028" maxLength={20} defaultValue={d?.academicYear ?? ""} />
          </label>
        </div>

        <Choices
          name="gradeLevels"
          label="Grade levels"
          options={GRADE_LEVELS.map((g) => ({ id: g.value, label: g.label }))}
          disabled={lock}
          initial={d?.gradeLevels}
          problem={problem("gradeLevels")}
        />
        <Choices
          name="curriculumRequired"
          label="Curricula required"
          hint="Schools filter hard on this, and so does the ranking."
          options={CURRICULA.map((c) => ({ id: c.value, label: c.label }))}
          disabled={lock}
          initial={d?.curriculumRequired}
          problem={problem("curriculumRequired")}
        />
      </section>

      <section className="dash-section">
        <div className="dash-head">
          <h2>Who it is for, and when</h2>
        </div>

        <div className="su-fields two">
          <label className="su-field">
            <span>Employment</span>
            <select name="employmentType" disabled={lock} defaultValue={d?.employmentType ?? "full_time"}>
              {EMPLOYMENT_TYPES.map((e) => (
                <option key={e.value} value={e.value}>{e.label}</option>
              ))}
            </select>
          </label>
          <label className="su-field">
            <span>How certain is it?</span>
            <select name="likelihood" defaultValue={d?.likelihood ?? "definite"}>
              {LIKELIHOODS.map((l) => (
                <option key={l.value} value={l.value}>{l.label} — {l.blurb}</option>
              ))}
            </select>
          </label>
        </div>

        <div className="su-fields two">
          <label className="su-field" data-bad={problem("applyByDate") || undefined}>
            <span>Applications close</span>
            <input type="date" name="applyByDate" defaultValue={d?.applyByDate ?? ""} />
            {problem("applyByDate") && <span className="su-bad">{problem("applyByDate")}</span>}
          </label>
          <label className="su-field">
            <span>Starts</span>
            <input type="date" name="startDate" defaultValue={d?.startDate ?? ""} />
          </label>
        </div>

        <div className="su-fields two">
          <label className="su-field">
            <span>Openings</span>
            <input type="number" name="openingsAvailable" min={1} defaultValue={d?.openingsAvailable ?? 1} />
          </label>
          <label className="su-field">
            <span>Contract length, years</span>
            <input type="number" name="contractLengthYears" min={1} placeholder="2" defaultValue={d?.contractLengthYears ?? ""} />
          </label>
        </div>

        <label className="su-field">
          <span>Minimum years of experience</span>
          <input type="number" name="minYearsExperience" disabled={lock} min={0} defaultValue={d?.minYearsExperience ?? 0} />
          <span className="su-hint">
            A filter, not a ranking criterion. Set it low unless it is genuinely
            a bar.
          </span>
        </label>

        <div className="su-field">
          <span>Nationalities you cannot hire</span>
          <CountryListField name="excludedNationalities" initial={d?.excludedNationalities} disabled={lock} />
          <span className="su-hint">
            Work-permit reasons only. Candidates are told before they apply,
            rather than rejected silently afterwards.
          </span>
        </div>

        <label className="pf-bool">
          <input type="checkbox" name="coverLetterRequired" disabled={lock} defaultChecked={d?.coverLetterRequired} />
          <span>Require a cover letter</span>
        </label>
      </section>

      <section className="dash-section">
        <div className="dash-head">
          <h2>Package</h2>
          <p>Shown as a range. It filters which candidates the posting reaches.</p>
        </div>

        <div className="su-fields two">
          <label className="su-field">
            <span>Gross salary from, USD</span>
            <input type="number" name="salaryMinUsd" min={0} defaultValue={d?.salaryMinUsd ?? ""} />
            <span className="su-hint">Before tax, which is what a school quotes.</span>
          </label>
          <label className="su-field" data-bad={problem("salaryMaxUsd") || undefined}>
            <span>to</span>
            <input type="number" name="salaryMaxUsd" min={0} defaultValue={d?.salaryMaxUsd ?? ""} />
            {problem("salaryMaxUsd") && <span className="su-bad">{problem("salaryMaxUsd")}</span>}
          </label>
        </div>

        {/* Both, because they are not the same question. A teacher compares
            take-home across countries whose tax takes very different bites;
            a school knows the gross figure it budgeted. Either may be left
            empty, and the database refuses a net figure above the gross. */}
        <div className="su-fields two">
          <label className="su-field">
            <span>Net salary from, USD</span>
            <input type="number" name="salaryNetMinUsd" min={0} defaultValue={d?.salaryNetMinUsd ?? ""} />
            <span className="su-hint">
              Take-home, after local tax. This is the figure candidates compare.
            </span>
          </label>
          <label className="su-field" data-bad={problem("salaryNetMaxUsd") || undefined}>
            <span>to</span>
            <input type="number" name="salaryNetMaxUsd" min={0} defaultValue={d?.salaryNetMaxUsd ?? ""} />
            {problem("salaryNetMaxUsd") && (
              <span className="su-bad">{problem("salaryNetMaxUsd")}</span>
            )}
          </label>
        </div>

        {/* Housing has three answers in this market and used to have two. A
            stipend saved as "no housing" is the answer most likely to lose a
            candidate who was comparing two offers. */}
        <fieldset className="su-field" style={{ border: 0, padding: 0, margin: 0 }}>
          <legend><span>Housing</span></legend>
          <div className="su-sides" style={{ marginTop: 8 }}>
            {HOUSING.map((h) => (
              <label key={h.value} className="su-side" data-chosen={housing === h.value || undefined}>
                <input
                  type="radio"
                  name="housing"
                  value={h.value}
                  checked={housing === h.value}
                  onChange={() => setHousing(h.value)}
                />
                <strong>{h.label}</strong>
                <span>{h.blurb}</span>
              </label>
            ))}
          </div>
        </fieldset>

        {housing === "stipend" && (
          <label className="su-field" data-bad={problem("housingStipendUsd") || undefined}>
            <span>Housing allowance, USD a month</span>
            <input type="number" name="housingStipendUsd" min={0} defaultValue={d?.housingStipendUsd ?? ""} />
            {problem("housingStipendUsd") && (
              <span className="su-bad">{problem("housingStipendUsd")}</span>
            )}
            <span className="su-hint">
              Monthly, so it can be read against local rent rather than against
              another school&rsquo;s annual figure.
            </span>
          </label>
        )}

        <label className="su-field">
          <span>Dependents whose tuition is covered</span>
          <input type="number" name="dependentTuitionCovered" min={0} defaultValue={d?.dependentTuitionCovered ?? 0} />
          <span className="su-hint">
            A number, not a yes. Candidates compare it against their own
            dependents.
          </span>
        </label>
      </section>

      <section className="dash-section">
        <div className="dash-head">
          <h2>How candidates should be ordered</h2>
          <p>
            Ranking changes the order and nothing else — it never rejects,
            filters or hides anybody. You can reorder these later without
            reposting, and the list recomputes.
          </p>
        </div>

        <fieldset className="np-lockset" disabled={live ? !live.canEditCriteria : false}>
        <CriteriaPicker options={criteria} initial={d?.rankingCriteria} problem={problem("rankingCriteria")} />

        <div className="pf-bool-block">
        <label className="pf-bool">
          <input
            type="checkbox"
            name="aiRankingEnabled"
            defaultChecked={rankingAllowed && (d ? d.aiRankingEnabled : true)}
            disabled={!rankingAllowed}
          />
          <span>
            Order candidates by these criteria
            {!rankingAllowed && " — your plan does not include ranking"}
          </span>
        </label>
        <span className="su-hint">
          With this off, candidates arrive in the order they applied. The
          criteria are still stored, so turning it on later needs no edit.
        </span>
        </div>
        </fieldset>
      </section>

      <div ref={noteRef}>
        {state && "error" in state && (
          <p className="note" data-bad role="alert">{state.error}</p>
        )}
        {state && "problems" in state && (
          <div className="note" data-bad role="alert">
            <strong>
              {state.problems.length === 1 ? "One thing needs" : `${state.problems.length} things need`}{" "}
              a fix before this can be saved:
            </strong>
            <ul className="np-problems">
              {state.problems.map((p) => (
                <li key={p.field + p.message}>
                  <b>{FIELD_LABEL[p.field] ?? p.field}</b> {p.message}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <section className="dash-section pf-save">
        {live ? (
          <button className="btn btn-accent" type="submit" name="status" value="posted" disabled={pending}>
            {pending ? "Saving…" : "Save changes"}
          </button>
        ) : (
        <button
          className="btn btn-accent"
          type="submit"
          name="status"
          value="posted"
          disabled={pending || !canPublish}
          title={canPublish ? undefined : "Your school is still being verified"}
        >
          {pending ? "Working…" : "Publish the posting"}
        </button>
        )}
        {!live && (
        <button className="btn btn-quiet" type="submit" name="status" value="draft" disabled={pending}>
          {editing ? "Save changes" : "Save as a draft"}
        </button>
        )}
        <span className="readout">
          {live ? "Candidates see the change straight away." : canPublish
            ? "Published postings are visible to candidates straight away. A draft only needs a title."
            : "Drafts only until the school is verified. A draft only needs a title."}
        </span>
      </section>
    </form>
  );
}

function Choices({
  name,
  label,
  hint,
  options,
  problem,
  filterable,
  initial,
  disabled,
}: {
  name: string;
  label: string;
  hint?: string;
  options: Option[];
  problem?: string;
  filterable?: boolean;
  initial?: string[];
  disabled?: boolean;
}) {
  const [filter, setFilter] = useState("");
  // Held here, and sent as hidden inputs, rather than left to the checkboxes
  // themselves: a filtered-out checkbox leaves the DOM, and a checkbox that is
  // not in the DOM is not submitted — so filtering "chem" used to silently
  // un-pick every other subject that was ticked.
  const [selected, setSelected] = useState<string[]>(initial ?? []);
  const shown = filter
    ? options.filter((o) => o.label.toLowerCase().includes(filter.toLowerCase()))
    : options;
  const toggle = (id: string) =>
    setSelected((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));

  return (
    <fieldset className="su-field np-lockset" data-bad={problem || undefined} disabled={disabled}>
      <span>{label}</span>
      {selected.map((id) => (
        <input key={`v-${id}`} type="hidden" name={name} value={id} />
      ))}
      {filterable && options.length > 12 && (
        <input
          className="pf-filter"
          type="search"
          placeholder={`Filter ${options.length} options`}
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
      )}
      <span className="pf-group" role="group" aria-label={label}>
        {shown.map((o) => (
          <label key={o.id} className="pf-opt">
            <input type="checkbox" checked={selected.includes(o.id)} onChange={() => toggle(o.id)} />
            <span>{o.label}</span>
          </label>
        ))}
      </span>
      {problem ? <span className="su-bad">{problem}</span> : hint && <span className="su-hint">{hint}</span>}
    </fieldset>
  );
}

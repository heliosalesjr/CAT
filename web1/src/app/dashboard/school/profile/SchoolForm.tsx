"use client";

import { CountryOptions } from "@/components/CountryOptions";
import { useActionState, useState } from "react";
import {
  addCampusAction,
  closeCampusAction,
  saveSchoolAction,
  updateCampusAction,
  type SchoolResult,
} from "./actions";
import type { Campus, School } from "@/lib/db/school-profile";

function Said({ state }: { state: SchoolResult }) {
  if (!state) return null;
  return (
    <p className={"tm-said " + ("error" in state ? "tm-bad" : "tm-ok")} role="alert">
      {"error" in state ? state.error : state.ok}
    </p>
  );
}

function CountryField({ value }: { value: string | null | undefined }) {
  return (
    <label className="sp-field">
      <span>Country</span>
      <select name="country" defaultValue={value ?? ""}>
        <CountryOptions current={value} />
      </select>
    </label>
  );
}

function Field({
  name,
  label,
  value,
  hint,
  ...rest
}: {
  name: string;
  label: string;
  /** Null is what the column holds; the input wants an empty string. */
  value: string | number | null | undefined;
  hint?: string;
  // `value` is omitted from the passthrough or it intersects with the one
  // above and quietly stops accepting the null every column can hold.
} & Omit<React.InputHTMLAttributes<HTMLInputElement>, "value">) {
  return (
    <label className="sp-field">
      <span>{label}</span>
      <input name={name} defaultValue={value ?? ""} {...rest} />
      {hint && <span className="pf-hint">{hint}</span>}
    </label>
  );
}

/**
 * The school's own page: what a candidate reads about the institution, and
 * where its campuses are kept.
 *
 * Split in two on purpose. The description is one save of one record, so it
 * is one form with one button. A campus is a separate thing that exists or
 * does not, so each is its own form — the same argument the team screen
 * makes about people.
 */
export function SchoolForm({
  school,
  campuses,
}: {
  school: School;
  campuses: Campus[];
}) {
  const [saved, save, saving] = useActionState<SchoolResult, FormData>(
    saveSchoolAction,
    null,
  );
  const [added, add, adding] = useActionState<SchoolResult, FormData>(addCampusAction, null);
  const [changed, change] = useActionState<SchoolResult, FormData>(updateCampusAction, null);
  const [closed, close] = useActionState<SchoolResult, FormData>(closeCampusAction, null);
  const [editing, setEditing] = useState<string | null>(null);

  return (
    <>
      <section className="dash-section">
        <div className="dash-head">
          <h2>What a candidate reads</h2>
          <p>
            This is the school, not a job posting. It appears beside every posting you
            open, so it is worth more than one sitting.
          </p>
        </div>

        <Said state={saved} />

        <form action={save} className="sp-form">
          <div className="sp-grid">
            <Field name="name" label="Name" value={school.name} maxLength={200} required />
            <Field
              name="shortName"
              label="Short name"
              value={school.shortName}
              maxLength={60}
              hint="What people call it. Used where the full name will not fit."
            />
            <Field name="website" label="Website" value={school.website} maxLength={300} />
            <Field name="phone" label="Phone" value={school.phone} maxLength={40} />
            <Field
              name="foundedYear"
              label="Founded"
              value={school.foundedYear}
              type="number"
              min={1500}
            />
            <Field
              name="studentCount"
              label="Students"
              value={school.studentCount}
              type="number"
              min={0}
              hint="Across every campus. Your plan is priced on this."
            />
          </div>

          <label className="sp-field">
            <span>About the school</span>
            <textarea
              name="description"
              rows={5}
              maxLength={2000}
              defaultValue={school.description ?? ""}
            />
            <span className="pf-hint">
              What makes working here different. A candidate moving continents
              reads this before they read the salary.
            </span>
          </label>

          <label className="sp-field">
            <span>What you offer staff</span>
            <textarea
              name="benefitsSummary"
              rows={4}
              maxLength={2000}
              defaultValue={school.benefitsSummary ?? ""}
            />
            <span className="pf-hint">
              Housing, flights, tuition for dependents, insurance — in your own
              words. The package filters are separate and live on each posting.
            </span>
          </label>

          <div className="dash-head" style={{ marginBottom: 0 }}>
            <h3>The institution&rsquo;s address</h3>
            <p>
              Where the school is registered, for billing and for the people who
              verify it. Where a <em>job</em> is comes from its campus, below.
            </p>
          </div>
          <div className="sp-grid">
            <Field name="addressLine" label="Address" value={school.addressLine} maxLength={200} />
            <Field name="postalCode" label="Postcode" value={school.postalCode} maxLength={30} />
            <Field name="city" label="City" value={school.city} maxLength={100} />
            <CountryField value={school.country} />
          </div>

          <div className="su-actions">
            <button type="submit" className="btn btn-accent" disabled={saving}>
              {saving ? "Saving…" : "Save the school page"}
            </button>
          </div>
        </form>
      </section>

      {/* --------------------------------------------------------- campuses */}

      <section className="dash-section">
        <div className="dash-head">
          <h2>Campuses</h2>
          <p>
            A job posting is opened at one of these. With a single campus nobody is
            asked to choose — the field only appears on the posting form once
            there is a second.
          </p>
          <span className="readout">
            {campuses.length} {campuses.length === 1 ? "campus" : "campuses"}
          </span>
        </div>

        <Said state={changed} />
        <Said state={closed} />

        <ul className="sp-campuses">
          {campuses.map((c) => {
            const id = String(c.id);
            const open = editing === id;
            return (
              <li key={id} className="sp-campus">
                <span className="tm-who">
                  <strong>
                    {c.name}
                    {c.isPrimary && <span className="readout sp-primary">Default</span>}
                  </strong>
                  <span className="readout">
                    {[c.city, c.country].filter(Boolean).join(", ") || "No city yet"}
                    {c.addressLine ? ` · ${c.addressLine}` : ""}
                  </span>
                </span>

                <span className="tm-set">
                  <button
                    type="button"
                    className="tm-link-btn"
                    onClick={() => setEditing(open ? null : id)}
                  >
                    {open ? "Close" : "Edit"}
                  </button>
                  {!c.isPrimary && (
                    <form action={close}>
                      <input type="hidden" name="campusId" value={id} />
                      <input type="hidden" name="name" value={c.name ?? ""} />
                      <button type="submit" className="tm-drop">
                        Close it
                      </button>
                    </form>
                  )}
                </span>

                {open && (
                  <form action={change} className="sp-campus-form">
                    <input type="hidden" name="campusId" value={id} />
                    <div className="sp-grid">
                      <Field name="name" label="Campus name" value={c.name} required />
                      <Field name="city" label="City" value={c.city} />
                      <CountryField value={c.country} />
                      <Field name="address" label="Address" value={c.addressLine} />
                    </div>
                    <div className="su-actions">
                      <button type="submit" className="btn btn-quiet">
                        Save this campus
                      </button>
                    </div>
                  </form>
                )}
              </li>
            );
          })}
        </ul>

        <Said state={added} />

        <form action={add} className="sp-campus-form sp-add">
          <h3>Add a campus</h3>
          <div className="sp-grid">
            <Field name="name" label="Campus name" value="" placeholder="Busan" required />
            <Field name="city" label="City" value="" />
            <CountryField value="" />
            <Field name="address" label="Address" value="" />
          </div>
          <div className="su-actions">
            <button type="submit" className="btn btn-quiet" disabled={adding}>
              {adding ? "Adding…" : "Add this campus"}
            </button>
          </div>
        </form>
      </section>
    </>
  );
}

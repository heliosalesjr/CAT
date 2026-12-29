"use client";

import { COUNTRIES } from "@/lib/countries";

/**
 * Several countries, each picked from the list: passports held, nationalities a
 * posting cannot hire. One hidden input per country, so a form posts them as it
 * would any repeated field. Controlled; see `CountryListField` for a form that
 * keeps no state of its own.
 */
export function CountryList({
  name,
  values,
  onChange,
  disabled,
}: {
  name: string;
  values: string[];
  onChange: (v: string[]) => void;
  disabled?: boolean;
}) {
  return (
    <span className="country-list">
      {values.length > 0 && (
        <span className="pf-tags">
          {values.map((v) => (
            <span key={v} className="pf-chip">
              <input type="hidden" name={name} value={v} disabled={disabled} />
              {v}
              {!disabled && (
                <button type="button" aria-label={`Remove ${v}`}
                        onClick={() => onChange(values.filter((x) => x !== v))}>
                  &times;
                </button>
              )}
            </span>
          ))}
        </span>
      )}
      {/* Outside the box of chosen ones: inside it, it stretched to fill
          whatever room the last row had left. */}
      {!disabled ? (
        <select
          aria-label="Add a country"
          value=""
          onChange={(e) => e.target.value && onChange([...values, e.target.value])}
        >
          <option value="">{values.length ? "Add another" : "Choose a country"}</option>
          {COUNTRIES.filter((c) => !values.includes(c)).map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
      ) : values.length === 0 ? (
        <span className="pf-hint">None</span>
      ) : null}
    </span>
  );
}

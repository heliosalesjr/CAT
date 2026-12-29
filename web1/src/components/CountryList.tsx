"use client";

import { useEffect, useId, useRef, useState } from "react";
import { COUNTRIES } from "@/lib/countries";

/** "cote" finds "Côte d'Ivoire". */
const fold = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

/**
 * Several countries, each picked from the list: passports held, nationalities a
 * posting cannot hire. One field holds the chosen ones and a search that adds
 * the next; typing narrows the list, and only a listed country can be added.
 * One hidden input per country, so a form posts them as it would any repeated
 * field. Controlled; see `CountryListField` for a form that keeps no state of
 * its own.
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
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const listId = useId();
  const listRef = useRef<HTMLSpanElement>(null);

  const q = fold(query.trim());
  const left = COUNTRIES.filter((c) => !values.includes(c) && fold(c).includes(q));
  // Names that start with what was typed come before names that only contain it.
  const matches = q
    ? [...left.filter((c) => fold(c).startsWith(q)), ...left.filter((c) => !fold(c).startsWith(q))]
    : left;

  useEffect(() => {
    listRef.current?.children[active]?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const add = (c: string) => {
    onChange([...values, c]);
    setQuery("");
    setActive(0);
  };
  const remove = (c: string) => onChange(values.filter((x) => x !== c));

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) return setOpen(true);
      const step = e.key === "ArrowDown" ? 1 : -1;
      setActive((i) => Math.min(Math.max(i + step, 0), Math.max(matches.length - 1, 0)));
    } else if (e.key === "Enter") {
      // Never submits the form: Enter here means "this country".
      e.preventDefault();
      if (open && matches[active]) add(matches[active]);
    } else if (e.key === "Escape") {
      setOpen(false);
      setQuery("");
    } else if (e.key === "Backspace" && !query && values.length) {
      remove(values[values.length - 1]);
    }
  }

  if (disabled && values.length === 0) return <span className="pf-hint">None</span>;

  return (
    <span className="country-list" data-disabled={disabled || undefined}>
      <span
        className="cl-box"
        onMouseDown={(e) => {
          // Anywhere in the field that is not a control puts you in the search.
          if (e.target !== e.currentTarget) return;
          e.preventDefault();
          e.currentTarget.querySelector<HTMLInputElement>(".cl-input")?.focus();
        }}
      >
        {values.map((v) => (
          <span key={v} className="pf-chip">
            <input type="hidden" name={name} value={v} disabled={disabled} />
            {v}
            {!disabled && (
              <button type="button" aria-label={`Remove ${v}`} onClick={() => remove(v)}>
                &times;
              </button>
            )}
          </span>
        ))}
        {!disabled && (
          <input
            type="text"
            className="cl-input"
            role="combobox"
            aria-label="Add a country"
            aria-expanded={open}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={open && matches[active] ? `${listId}-${active}` : undefined}
            autoComplete="off"
            placeholder={values.length ? "Add another…" : "Search for a country…"}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActive(0);
              setOpen(true);
            }}
            onFocus={() => setOpen(true)}
            onClick={() => setOpen(true)}
            onBlur={() => {
              setOpen(false);
              setQuery("");
            }}
            onKeyDown={onKeyDown}
          />
        )}
      </span>
      {!disabled && open && (
        // Keeps the focus in the search while the list is clicked or scrolled.
        <span className="cl-menu" onMouseDown={(e) => e.preventDefault()}>
          <span className="cl-list" role="listbox" id={listId} aria-label="Countries" ref={listRef}>
            {matches.map((c, i) => (
              <span
                key={c}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={i === active}
                className="cl-option"
                onMouseMove={() => setActive(i)}
                onClick={() => add(c)}
              >
                {c}
              </span>
            ))}
          </span>
          {matches.length === 0 && <span className="cl-none">No country matches “{query}”.</span>}
        </span>
      )}
    </span>
  );
}

import { COUNTRIES } from "@/lib/countries";

/**
 * The options of a country `<select>`. A stored value the list does not know
 * stays selectable, so opening a form and saving it cannot blank it.
 */
export function CountryOptions({ current }: { current?: string | null }) {
  const unknown = current && !(COUNTRIES as readonly string[]).includes(current);
  return (
    <>
      <option value="">Choose a country</option>
      {unknown && <option value={current}>{current}</option>}
      {COUNTRIES.map((c) => (
        <option key={c} value={c}>{c}</option>
      ))}
    </>
  );
}

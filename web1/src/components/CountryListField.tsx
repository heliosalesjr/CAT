"use client";

import { useState } from "react";
import { CountryList } from "./CountryList";

export function CountryListField({
  name,
  initial,
  disabled,
}: {
  name: string;
  initial?: string[];
  disabled?: boolean;
}) {
  const [values, setValues] = useState(initial ?? []);
  return <CountryList name={name} values={values} onChange={setValues} disabled={disabled} />;
}

import { type FieldErrors, set } from "react-hook-form";

/** Turns `lines.0.quantity` into nested errors. An error about all the lines wins over those inside it. */
export function nestErrors<T extends object>(errors: Record<string, string>): FieldErrors<T> {
  const nested = {};
  for (const [name, message] of Object.entries(errors)) {
    if (!(name.includes(".") && errors[name.split(".")[0]])) set(nested, name, { type: "rule", message });
  }
  return nested as FieldErrors<T>;
}

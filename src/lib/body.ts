// Body basics on the client card: start weight, height, target weight.

/** A form value like "82,5" or "82.5" as a number with one decimal, or null when empty or not a number. */
export function decimalField(form: FormData, key: string): number | null {
  const raw = String(form.get(key) ?? "").trim().replace(",", ".");
  if (!raw) return null;
  const n = Number(raw);
  return Number.isFinite(n) ? Math.round(n * 10) / 10 : null;
}

/** Body mass index from weight (kg) and height (cm), or null when either is missing. */
export function bmi(weightKg: number | null | undefined, heightCm: number | null | undefined): number | null {
  if (!weightKg || !heightCm) return null;
  const m = heightCm / 100;
  return Math.round((weightKg / (m * m)) * 10) / 10;
}

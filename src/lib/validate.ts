export class ValidationError extends Error {}

type Body = Record<string, unknown>;

export function text(body: Body, key: string, opts: { required?: boolean; max?: number; label?: string } = {}): string {
  const raw = body[key];
  const value = typeof raw === "string" ? raw.trim() : raw == null ? "" : String(raw).trim();
  const label = opts.label ?? key;
  if (opts.required && value === "") throw new ValidationError(`${label} is required`);
  if (value.length > (opts.max ?? 500)) throw new ValidationError(`${label} is too long`);
  return value;
}

export function integer(
  body: Body,
  key: string,
  opts: { required?: boolean; min?: number; max?: number; label?: string } = {},
): number | null {
  const raw = body[key];
  const label = opts.label ?? key;
  if (raw === undefined || raw === null || raw === "") {
    if (opts.required) throw new ValidationError(`${label} is required`);
    return null;
  }
  const n = typeof raw === "number" ? raw : Number(String(raw).trim());
  if (!Number.isInteger(n)) throw new ValidationError(`${label} must be a whole number`);
  if (opts.min !== undefined && n < opts.min) throw new ValidationError(`${label} must be at least ${opts.min}`);
  if (n > (opts.max ?? 1_000_000_000)) throw new ValidationError(`${label} is too large`);
  return n;
}

export function decimal(body: Body, key: string, label = key): number {
  const raw = body[key];
  if (raw === undefined || raw === null || raw === "") return 0;
  const n = Number(String(raw).replace(/[$,]/g, "").trim());
  if (!Number.isFinite(n) || n < 0 || n > 10_000_000) throw new ValidationError(`${label} must be a positive amount`);
  return Math.round(n * 100) / 100;
}

export function date(body: Body, key: string, label = key): string | null {
  const value = text(body, key, { max: 10, label });
  if (value === "") return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(Date.parse(value)))
    throw new ValidationError(`${label} must be a date (YYYY-MM-DD)`);
  return value;
}

export function oneOf<T extends string>(body: Body, key: string, values: readonly T[], label = key): T {
  const value = text(body, key, { label });
  if (!(values as readonly string[]).includes(value)) throw new ValidationError(`${label} is not valid`);
  return value as T;
}

export function has(body: Body, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(body, key);
}

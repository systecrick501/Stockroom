import "server-only";
import { one } from "./db";
import { DEFAULT_TARGET_MARKUP_PERCENT, parseTargetMarkupPercent } from "./margin";

export async function getTargetMarkupPercent(): Promise<number> {
  const row = await one<{ value: string }>("select value from app_settings where key = 'target_markup_percent'");
  if (!row) return DEFAULT_TARGET_MARKUP_PERCENT;
  try {
    return parseTargetMarkupPercent(row.value);
  } catch {
    return DEFAULT_TARGET_MARKUP_PERCENT;
  }
}

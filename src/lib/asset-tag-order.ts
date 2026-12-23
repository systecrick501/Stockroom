/** SQL order for asset tags: prefix, then the number after the prefix, then the raw tag. */
export function assetTagOrderSql(column: string): string {
  if (!/^[a-z_][a-z0-9_.]*$/i.test(column)) throw new Error("Invalid asset tag column");
  return `lower(regexp_replace(${column}, '[0-9]+$', '')),
    case
      when substring(${column} from '([0-9]+)$') is null then null
      else substring(${column} from '([0-9]+)$')::numeric
    end nulls last,
    lower(${column})`;
}

/** Same order as assetTagOrderSql, for checks that do not open the database. */
export function compareAssetTags(a: string, b: string): number {
  const left = splitAssetTag(a);
  const right = splitAssetTag(b);
  const prefix = left.prefix.localeCompare(right.prefix);
  if (prefix !== 0) return prefix;
  if (left.number === null && right.number === null) return left.raw.localeCompare(right.raw);
  if (left.number === null) return 1;
  if (right.number === null) return -1;
  if (left.number !== right.number) return left.number < right.number ? -1 : 1;
  return left.raw.localeCompare(right.raw);
}

function splitAssetTag(tag: string): { prefix: string; number: number | null; raw: string } {
  const raw = tag.trim().toLowerCase();
  const match = /^(.*?)([0-9]+)$/.exec(raw);
  if (!match) return { prefix: raw, number: null, raw };
  return { prefix: match[1], number: Number(match[2]), raw };
}

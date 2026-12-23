/** Asset tag plus hostname, the way a device is named in lists and pickers. */
export function deviceChoiceLabel(assetTag: string, hostname?: string | null): string {
  const name = hostname?.trim() ?? "";
  return name ? `${assetTag} · ${name}` : assetTag;
}

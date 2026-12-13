/**
 * A multi-project filter's picks. Null is every project, so projects added later show too.
 * Picking every project returns to null; the last pick can't be cleared, so the list never
 * filters to nothing.
 */
export function toggleProjectFilterKey(
  selected: ReadonlyArray<string> | null,
  key: string,
  allKeys: ReadonlyArray<string>,
): ReadonlyArray<string> | null {
  const current = selected ?? allKeys;
  const next = current.includes(key)
    ? current.filter((candidate) => candidate !== key)
    : allKeys.filter((candidate) => candidate === key || current.includes(candidate));
  if (next.length === 0) return selected;
  return allKeys.every((candidate) => next.includes(candidate)) ? null : next;
}

export function isProjectFilterKeySelected(
  selected: ReadonlyArray<string> | null,
  key: string,
): boolean {
  return selected === null || selected.includes(key);
}

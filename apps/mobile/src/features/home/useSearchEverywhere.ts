import { useState } from "react";

interface ListFilters<EnvironmentId> {
  readonly selectedEnvironmentId: EnvironmentId | null;
  readonly selectedProjectKeys: ReadonlyArray<string> | null;
}

/** Lets one search look past the project and machine filters, until the query is cleared. */
export function useSearchEverywhere<EnvironmentId, Filters extends ListFilters<EnvironmentId>>(
  filters: Filters,
  searching: boolean,
) {
  const [everywhere, setEverywhere] = useState(false);
  if (everywhere && !searching) setEverywhere(false);
  const filtered = filters.selectedEnvironmentId !== null || filters.selectedProjectKeys !== null;
  const lifted = everywhere && searching && filtered;
  return {
    filters: lifted
      ? { ...filters, selectedEnvironmentId: null, selectedProjectKeys: null }
      : filters,
    searchEverywhere: searching && filtered && !lifted ? () => setEverywhere(true) : undefined,
  };
}

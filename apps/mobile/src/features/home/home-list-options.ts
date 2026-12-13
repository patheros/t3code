import type { EnvironmentId, SidebarProjectGroupingMode } from "@t3tools/contracts";
import { DEFAULT_SIDEBAR_PROJECT_SORT_ORDER } from "@t3tools/contracts";
import { RegistryContext, useAtomValue } from "@effect/atom-react";
import { Atom, type AtomRegistry } from "effect/reactivity";
import { createContext, createElement, useContext, useState, type PropsWithChildren } from "react";

import type { ThreadListFilters } from "../../persistence/mobile-preferences";
import { saveMobilePreferences } from "../../state/preferences";
import { useAtomCommand } from "../../state/use-atom-command";
import type { HomeProjectSortOrder } from "./homeThreadList";

export interface HomeListOptions {
  readonly selectedEnvironmentId: EnvironmentId | null;
  /** Null: every project, including ones added later. */
  readonly selectedProjectKeys: ReadonlyArray<string> | null;
  /** Hides threads with no activity in this many hours. Null: no limit. */
  readonly activityWithinHours: number | null;
  readonly projectSortOrder: HomeProjectSortOrder;
}

export interface ResolvedHomeListOptions extends HomeListOptions {
  readonly projectGroupingMode: SidebarProjectGroupingMode;
}

export const THREAD_ACTIVITY_WINDOW_HOURS = [1, 8, 24, 72, 168] as const;

function savedProjectKeys(filters: ThreadListFilters | undefined): ReadonlyArray<string> | null {
  if (filters === undefined) return null;
  if (filters.projectKeys !== undefined) return filters.projectKeys;
  return filters.projectKey === null ? null : [filters.projectKey];
}

function defaultHomeListOptions(filters?: ThreadListFilters): HomeListOptions {
  return {
    selectedEnvironmentId: filters?.environmentId ?? null,
    selectedProjectKeys: savedProjectKeys(filters),
    activityWithinHours: filters?.activityWithinHours ?? null,
    projectSortOrder:
      DEFAULT_SIDEBAR_PROJECT_SORT_ORDER === "manual"
        ? "updated_at"
        : DEFAULT_SIDEBAR_PROJECT_SORT_ORDER,
  };
}

// App-wide, so the project picker sheet (a stack screen outside the list's provider) edits it.
const sharedHomeListOptionsAtom = Atom.make<HomeListOptions | null>(null).pipe(Atom.keepAlive);

function toSavedFilters(options: HomeListOptions): ThreadListFilters {
  const keys = options.selectedProjectKeys;
  return {
    environmentId: options.selectedEnvironmentId,
    projectKey: keys !== null && keys.length === 1 ? (keys[0] ?? null) : null,
    projectKeys: keys,
    activityWithinHours: options.activityWithinHours,
  };
}

/** Updates the shared list options; several in one event each build on the last. */
function useUpdateSharedHomeListOptions() {
  const registry = useContext(RegistryContext);
  const savePreferences = useAtomCommand(saveMobilePreferences);
  // Only the scope persists; the sort order is per session.
  return (patch: Partial<HomeListOptions>) => {
    const current = registry.get(sharedHomeListOptionsAtom) ?? defaultHomeListOptions();
    const next = { ...current, ...patch };
    registry.set(sharedHomeListOptionsAtom, next);
    const before = toSavedFilters(current);
    const after = toSavedFilters(next);
    if (JSON.stringify(before) !== JSON.stringify(after)) {
      void savePreferences({ threadListFilters: after });
    }
  };
}

function initializeSharedOptions(registry: AtomRegistry.AtomRegistry, saved?: ThreadListFilters) {
  if (registry.get(sharedHomeListOptionsAtom) === null) {
    registry.set(sharedHomeListOptionsAtom, defaultHomeListOptions(saved));
  }
}

interface HomeListOptionsContextValue {
  readonly options: HomeListOptions;
  readonly updateOptions: (patch: Partial<HomeListOptions>) => void;
  readonly projectGroupingMode: SidebarProjectGroupingMode;
}

const HomeListOptionsContext = createContext<HomeListOptionsContextValue | null>(null);

export function HomeListOptionsProvider({
  children,
  projectGroupingMode,
  savedFilters,
}: PropsWithChildren<{
  readonly projectGroupingMode: SidebarProjectGroupingMode;
  readonly savedFilters?: ThreadListFilters | undefined;
}>) {
  const registry = useContext(RegistryContext);
  useState(() => initializeSharedOptions(registry, savedFilters));
  const options = useAtomValue(sharedHomeListOptionsAtom) ?? defaultHomeListOptions(savedFilters);
  const updateOptions = useUpdateSharedHomeListOptions();
  const value = { options, updateOptions, projectGroupingMode };
  return createElement(HomeListOptionsContext, { value }, children);
}

/** The thread list's picked projects, for screens outside the list's provider. */
export function useHomeListProjectSelection() {
  const options = useAtomValue(sharedHomeListOptionsAtom) ?? defaultHomeListOptions();
  const updateOptions = useUpdateSharedHomeListOptions();
  return {
    selectedProjectKeys: options.selectedProjectKeys,
    setSelectedProjectKeys: (value: ReadonlyArray<string> | null) =>
      updateOptions({ selectedProjectKeys: value }),
  } as const;
}

export function useHomeListOptions(availableEnvironmentIds: ReadonlySet<EnvironmentId>) {
  const shared = useContext(HomeListOptionsContext);
  const [localOptions, setLocalOptions] = useState<HomeListOptions>(defaultHomeListOptions);
  const options = shared?.options ?? localOptions;
  const updateOptions =
    shared?.updateOptions ??
    ((patch: Partial<HomeListOptions>) => setLocalOptions((current) => ({ ...current, ...patch })));
  const selectedEnvironmentId =
    options.selectedEnvironmentId !== null &&
    availableEnvironmentIds.has(options.selectedEnvironmentId)
      ? options.selectedEnvironmentId
      : null;
  const availableOptions =
    selectedEnvironmentId === options.selectedEnvironmentId
      ? options
      : { ...options, selectedEnvironmentId };
  const resolvedOptions: ResolvedHomeListOptions = {
    ...availableOptions,
    projectGroupingMode: shared?.projectGroupingMode ?? "repository",
  };

  const setSelectedEnvironmentId = (value: EnvironmentId | null) => {
    updateOptions({ selectedEnvironmentId: value });
  };
  const setSelectedProjectKeys = (value: ReadonlyArray<string> | null) => {
    updateOptions({ selectedProjectKeys: value });
  };
  const setActivityWithinHours = (value: number | null) => {
    updateOptions({ activityWithinHours: value });
  };
  const setProjectSortOrder = (value: HomeProjectSortOrder) => {
    updateOptions({ projectSortOrder: value });
  };
  return {
    options: resolvedOptions,
    setSelectedEnvironmentId,
    setSelectedProjectKeys,
    setActivityWithinHours,
    setProjectSortOrder,
  } as const;
}

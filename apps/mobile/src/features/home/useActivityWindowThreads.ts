import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import {
  countThreadsOutsideActivityWindow,
  isThreadInActivityWindow,
} from "@t3tools/client-runtime/state/thread-activity-window";
import { useMemo, useState } from "react";

import { useNowMinuteMs } from "../../lib/clock";

const EMPTY_PROJECT_KEYS: ReadonlySet<string> = new Set();

/**
 * Trims the resting list to the activity window. A project folder can bring back its older
 * threads, until the window changes; folders get counts of what the window hides.
 */
export function useActivityWindowThreads(
  loadedThreads: ReadonlyArray<EnvironmentThreadShell>,
  activityWithinHours: number | null,
) {
  // Rechecked each minute, so a thread ages out without new activity elsewhere.
  const nowMs = useNowMinuteMs(activityWithinHours !== null);
  const [shownOlder, setShownOlder] = useState<{
    readonly hours: number | null;
    readonly projectKeys: ReadonlySet<string>;
  }>({ hours: null, projectKeys: EMPTY_PROJECT_KEYS });
  const shownOlderKeys =
    shownOlder.hours === activityWithinHours ? shownOlder.projectKeys : EMPTY_PROJECT_KEYS;
  const { threads, olderCountByProject } = useMemo(() => {
    if (activityWithinHours === null) {
      return { threads: loadedThreads, olderCountByProject: undefined };
    }
    const window = { nowMs, withinHours: activityWithinHours };
    const shown = (thread: EnvironmentThreadShell) =>
      shownOlderKeys.has(`${thread.environmentId}:${thread.projectId}`);
    return {
      threads: loadedThreads.filter(
        (thread) => shown(thread) || isThreadInActivityWindow(thread, window),
      ),
      olderCountByProject: countThreadsOutsideActivityWindow(
        loadedThreads.filter((thread) => !shown(thread)),
        window,
      ),
    };
  }, [loadedThreads, activityWithinHours, nowMs, shownOlderKeys]);
  return {
    threads,
    olderCountByProject,
    showOlderInProjects: (projectKeys: ReadonlyArray<string>) =>
      setShownOlder({
        hours: activityWithinHours,
        projectKeys: new Set([...shownOlderKeys, ...projectKeys]),
      }),
  };
}

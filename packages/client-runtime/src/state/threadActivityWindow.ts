import type { EnvironmentThreadShell } from "./models.ts";
import { resolveThreadActivityTimestamp } from "./threadSort.ts";
import {
  hasUnseenCompletion,
  resolveThreadListStatus,
  type ThreadListStatus,
  type ThreadListStatusInput,
  type ThreadUnseenCompletionInput,
} from "./threadStatus.ts";

export type ThreadActivityWindowInput = ThreadListStatusInput &
  ThreadUnseenCompletionInput &
  Pick<EnvironmentThreadShell, "latestUserMessageAt" | "latestRun" | "updatedAt" | "pinnedAt">;

// Running, or waiting on the user: hiding these would hide work in flight.
const ALWAYS_SHOWN_STATUSES: ReadonlySet<ThreadListStatus> = new Set([
  "approval",
  "input",
  "request",
  "preparing",
  "working",
]);

/** Open threads an activity window hides, counted by `environmentId:projectId`. */
export function countThreadsOutsideActivityWindow(
  threads: ReadonlyArray<
    ThreadActivityWindowInput &
      Pick<EnvironmentThreadShell, "environmentId" | "projectId" | "settledOverride">
  >,
  input: { readonly nowMs: number; readonly withinHours: number | null },
): Map<string, number> {
  const counts = new Map<string, number>();
  if (input.withinHours === null) return counts;
  for (const thread of threads) {
    if (thread.settledOverride === "settled" || isThreadInActivityWindow(thread, input)) continue;
    const key = `${thread.environmentId}:${thread.projectId}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return counts;
}

/**
 * Whether a thread stays listed under an activity window. Pinned, running, unread threads and
 * ones waiting on the user stay whatever their age.
 */
export function isThreadInActivityWindow(
  thread: ThreadActivityWindowInput,
  input: { readonly nowMs: number; readonly withinHours: number | null },
): boolean {
  if (input.withinHours === null) return true;
  if (thread.pinnedAt != null) return true;
  const status = resolveThreadListStatus(thread);
  if (ALWAYS_SHOWN_STATUSES.has(status)) return true;
  if (status === "waiting" && thread.runtime?.status !== "idle") return true;
  if (hasUnseenCompletion(thread)) return true;
  const activity = resolveThreadActivityTimestamp(thread);
  if (activity === null) return true;
  const activityMs = Date.parse(activity);
  return input.nowMs - activityMs <= input.withinHours * 60 * 60 * 1000;
}

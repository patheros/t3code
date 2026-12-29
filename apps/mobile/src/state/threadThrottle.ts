import type { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { Atom } from "effect/reactivity";

import { appAtomRegistry } from "./atom-registry";
import { serverEnvironment } from "./server";

/**
 * Whether a chat is throttled to its usage pace; null when its server has no throttling.
 * A boolean per chat, so thread rows re-render only when their own state flips.
 */
export const threadThrottledAtom = Atom.family((key: string) => {
  const [environmentId, threadId] = key.split("\u0000") as [EnvironmentId, ThreadId];
  return Atom.make((get) => {
    const ids = get(serverEnvironment.configValueAtom(environmentId))?.settings.throttledThreadIds;
    return ids === undefined ? null : ids.includes(threadId);
  });
});

export function threadThrottleKey(environmentId: EnvironmentId, threadId: ThreadId): string {
  return `${environmentId}\u0000${threadId}`;
}

/** The settings patch that throttles a chat, or stops throttling it. */
export function throttlePatch(environmentId: EnvironmentId, threadId: ThreadId, next: boolean) {
  const ids =
    appAtomRegistry.get(serverEnvironment.configValueAtom(environmentId))?.settings
      .throttledThreadIds ?? [];
  return {
    throttledThreadIds: next
      ? [...ids.filter((id) => id !== threadId), threadId]
      : ids.filter((id) => id !== threadId),
  };
}

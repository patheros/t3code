import type { ProviderInstanceId, ThreadId } from "@t3tools/contracts";
import { paceHold } from "@t3tools/shared/usageLimits";
import * as Context from "effect/Context";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schedule from "effect/Schedule";
import * as Stream from "effect/Stream";

import * as ProviderRegistry from "../provider/ProviderRegistry.ts";
import * as ServerSettings from "../serverSettings.ts";

/**
 * Whether a throttled chat's next turn waits: while the account it runs on is ahead of its usage
 * pace, the time it is back on pace, else null. Unthrottled chats and accounts with no pace never
 * wait. Kept in settings, not the event log, so the database stays the official app's format.
 */
export class ThreadThrottleGate extends Context.Reference<{
  readonly holdsUntil: (
    threadId: ThreadId,
    instanceId: ProviderInstanceId,
    model: string | null,
  ) => Effect.Effect<number | null>;
}>("t3/orchestration/ThreadThrottleGate", {
  defaultValue: () => ({ holdsUntil: () => Effect.succeed(null) }),
}) {}

export const layer = Layer.effect(
  ThreadThrottleGate,
  Effect.gen(function* () {
    const settings = yield* ServerSettings.ServerSettingsService;
    const providers = yield* ProviderRegistry.ProviderRegistry;
    return {
      holdsUntil: Effect.fn("ThreadThrottleGate.holdsUntil")(
        function* (threadId, instanceId, model) {
          const current = yield* settings.getSettings;
          if (!current.throttledThreadIds.includes(threadId)) return null;
          const provider = (yield* providers.getProviders).find(
            (candidate) => candidate.instanceId === instanceId,
          );
          return (
            paceHold(provider?.usageLimits, model, DateTime.toEpochMillis(yield* DateTime.now))
              ?.until ?? null
          );
        },
        // A gate that cannot read settings lets the turn run, as an unthrottled chat would.
        Effect.orElseSucceed(() => null),
      ),
    };
  }),
);

/**
 * Starts throttled chats' waiting turns once they are back on pace: every minute, and when
 * settings change, so turning a chat's throttle off starts its waiting turn at once.
 */
export const wakeThrottledThreads = Effect.fn("ThreadThrottle.wake")(function* (
  resume: (threadId: ThreadId) => Effect.Effect<void>,
) {
  const settings = yield* ServerSettings.ServerSettingsService;
  let previous: ReadonlyArray<ThreadId> = [];
  const wake = Effect.gen(function* () {
    const current = (yield* settings.getSettings).throttledThreadIds;
    // A chat just unthrottled still has its turn waiting.
    const threadIds = new Set([...previous, ...current]);
    previous = current;
    for (const threadId of threadIds) yield* resume(threadId);
  }).pipe(Effect.ignore);
  yield* Effect.all(
    [
      Stream.runForEach(settings.streamChanges, () => wake),
      wake.pipe(Effect.repeat(Schedule.spaced("1 minute"))),
    ],
    { concurrency: "unbounded", discard: true },
  );
});

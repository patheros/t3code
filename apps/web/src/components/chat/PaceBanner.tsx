import {
  AuthSettingsWriteScope,
  type ScopedThreadRef,
  type ServerProvider,
  type ThreadId,
} from "@t3tools/contracts";
import type { TimestampFormat } from "@t3tools/contracts/settings";
import { isAtomCommandInterrupted } from "@t3tools/client-runtime/state/runtime";
import { paceHold } from "@t3tools/shared/usageLimits";
import * as Schema from "effect/Schema";
import { msg, useMessages } from "gt-react";
import { GaugeIcon } from "lucide-react";

import { useLocalStorage } from "../../hooks/useLocalStorage";
import { useNowMinute } from "../../hooks/useNowMinute";
import { formatUpcomingTimestamp } from "../../timestampFormat";
import { serverEnvironment } from "../../state/server";
import { readEnvironmentScope } from "../../state/session";
import { useAtomCommand } from "../../state/use-atom-command";
import { Button } from "../ui/button";
import { toastManager } from "../ui/toast";
import type { ComposerBannerStackItem } from "./ComposerBannerStack";

const DismissedResetSchema = Schema.NullOr(Schema.Number);
const NONE = { item: null, waitUntil: null };

/**
 * Offers to throttle a chat whose provider is ahead of its usage pace. Dismissed, it stays away
 * for this chat until the windows that were ahead reset. A throttled chat gets, instead, when its
 * next message may start.
 */
export function usePaceBannerItem(input: {
  readonly threadRef: ScopedThreadRef | null;
  readonly provider: ServerProvider | null;
  readonly model: string | null;
  readonly throttledThreadIds: ReadonlyArray<ThreadId> | undefined;
  readonly timestampFormat: TimestampFormat;
}): { readonly item: ComposerBannerStackItem | null; readonly waitUntil: number | null } {
  const { threadRef, provider, model, throttledThreadIds, timestampFormat } = input;
  const messages = useMessages();
  const now = Date.parse(useNowMinute());
  const updateServerSettings = useAtomCommand(serverEnvironment.updateSettings, {
    reportFailure: false,
  });
  const [dismissedReset, setDismissedReset] = useLocalStorage(
    `t3code:pace-notice-dismissed:${threadRef?.environmentId ?? ""}:${threadRef?.threadId ?? ""}`,
    null,
    DismissedResetSchema,
  );
  if (threadRef === null || throttledThreadIds === undefined) return NONE;
  const hold = paceHold(provider?.usageLimits, model, now);
  if (hold === null) return NONE;
  if (throttledThreadIds.includes(threadRef.threadId)) return { item: null, waitUntil: hold.until };
  if (!readEnvironmentScope(threadRef.environmentId, AuthSettingsWriteScope)) return NONE;
  if (dismissedReset !== null && dismissedReset >= hold.resetsAt) return NONE;
  const throttle = async () => {
    const result = await updateServerSettings({
      environmentId: threadRef.environmentId,
      input: { patch: { throttledThreadIds: [...throttledThreadIds, threadRef.threadId] } },
    });
    if (result._tag === "Failure" && !isAtomCommandInterrupted(result)) {
      toastManager.add({ type: "error", title: messages(msg("Failed to change throttling")) });
    }
  };
  const providerName = provider?.displayName ?? provider?.driver ?? "";
  const item: ComposerBannerStackItem = {
    id: `pace:${threadRef.threadId}`,
    variant: "info",
    icon: <GaugeIcon />,
    title: messages(msg`${{ provider: providerName }} is ahead of its usage pace`),
    description: messages(
      msg`Back on pace ${{
        time: formatUpcomingTimestamp(
          new Date(hold.until).toISOString(),
          timestampFormat,
          now,
          undefined,
          messages,
        ),
      }}. A throttled chat waits until then before its next message.`,
    ),
    actions: (
      <Button size="xs" variant="ghost" onClick={() => void throttle()}>
        {messages(msg("Throttle this chat"))}
      </Button>
    ),
    dismissLabel: messages(msg("Dismiss usage pace notice")),
    onDismiss: () => setDismissedReset(hold.resetsAt),
  };
  return { item, waitUntil: null };
}

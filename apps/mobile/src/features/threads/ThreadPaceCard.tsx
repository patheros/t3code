import type { EnvironmentId, ServerProvider, ThreadId } from "@t3tools/contracts";
import { paceHold } from "@t3tools/shared/usageLimits";
import { useAtomValue } from "@effect/atom-react";
import { useGT } from "gt-react-native";
import { useState } from "react";
import { Pressable, View } from "react-native";

import { AppText as Text } from "../../components/ui/AppText";
import { useNowMinuteMs } from "../../lib/clock";
import { serverEnvironment } from "../../state/server";
import { useAtomCommand } from "../../state/use-atom-command";

// Per chat, the latest reset of the windows that were ahead when its notice was dismissed.
const dismissedUntilReset = new Map<string, number>();

/**
 * Offers to throttle a chat whose provider is ahead of its usage pace, and for a throttled chat
 * says when its next message may start, with the way back.
 */
export function ThreadPaceCard(props: {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
  readonly provider: ServerProvider | undefined;
  readonly model: string;
  readonly throttledThreadIds: ReadonlyArray<ThreadId> | undefined;
}) {
  const gt = useGT();
  const now = useNowMinuteMs();
  const canUpdate = useAtomValue(
    serverEnvironment.updateSettings.permissionAtom(props.environmentId),
  );
  const updateSettings = useAtomCommand(serverEnvironment.updateSettings, { reportFailure: false });
  const [pending, setPending] = useState(false);
  // State, not only the map: the React Compiler caches a render's read of a module-level map.
  const [dismissal, setDismissal] = useState<{ key: string; resetsAt: number } | null>(null);
  const { throttledThreadIds } = props;
  if (throttledThreadIds === undefined || !canUpdate) return null;
  const throttled = throttledThreadIds.includes(props.threadId);
  const hold = paceHold(props.provider?.usageLimits, props.model, now);
  const dismissKey = `${props.environmentId}:${props.threadId}`;
  const dismissedReset =
    dismissal?.key === dismissKey ? dismissal.resetsAt : dismissedUntilReset.get(dismissKey);
  if (!throttled && (hold === null || (dismissedReset ?? 0) >= hold.resetsAt)) return null;
  const setThrottled = async (next: boolean) => {
    setPending(true);
    await updateSettings({
      environmentId: props.environmentId,
      input: {
        patch: {
          throttledThreadIds: next
            ? [...throttledThreadIds, props.threadId]
            : throttledThreadIds.filter((id) => id !== props.threadId),
        },
      },
    });
    setPending(false);
  };
  const time =
    hold === null
      ? null
      : new Date(hold.until).toLocaleString(undefined, {
          month: "short",
          day: "numeric",
          hour: "numeric",
          minute: "2-digit",
        });
  const providerName = props.provider?.displayName ?? props.provider?.driver ?? "";
  return (
    <View className="mx-3 mb-2 gap-1 rounded-xl border border-border bg-screen p-3">
      <Text className="text-sm text-foreground-muted">
        {throttled
          ? time === null
            ? gt`Throttled to usage pace. Messages send right away while on pace.`
            : gt`Throttled to usage pace. The next message waits until ${{ time }}.`
          : gt`${{ provider: providerName }} is ahead of its usage pace. Back on pace ${{ time }}.`}
      </Text>
      <View className="-mb-3 -mt-2 flex-row flex-wrap gap-x-4">
        <PaceAction
          label={throttled ? gt`Stop throttling` : gt`Throttle this chat`}
          disabled={pending}
          onPress={() => void setThrottled(!throttled)}
        />
        {!throttled && hold !== null ? (
          <PaceAction
            label={gt`Dismiss`}
            disabled={pending}
            onPress={() => {
              dismissedUntilReset.set(dismissKey, hold.resetsAt);
              setDismissal({ key: dismissKey, resetsAt: hold.resetsAt });
            }}
          />
        ) : null}
      </View>
    </View>
  );
}

function PaceAction(props: {
  readonly label: string;
  readonly disabled: boolean;
  readonly onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: props.disabled }}
      disabled={props.disabled}
      hitSlop={{ left: 8, right: 8 }}
      onPress={props.onPress}
      className="min-h-11 justify-center active:opacity-70"
    >
      <Text
        className={
          props.disabled
            ? "text-sm font-t3-medium text-foreground-muted"
            : "text-sm font-t3-medium text-primary"
        }
      >
        {props.label}
      </Text>
    </Pressable>
  );
}

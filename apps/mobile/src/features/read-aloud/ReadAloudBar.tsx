import { useAtomValue } from "@effect/atom-react";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import {
  READ_ALOUD_SPEEDS,
  type EnvironmentId,
  type ScopedThreadRef,
  type ThreadId,
} from "@t3tools/contracts";
import { useGT } from "gt-react-native";
import { useSyncExternalStore } from "react";
import { Pressable, View } from "react-native";
import Animated, { FadeInDown, FadeOut } from "react-native-reanimated";

import { ComposerSurface } from "../../components/ComposerSurface";
import { AppActivityIndicator } from "../../components/ui/AppActivityIndicator";
import { SymbolView, type AppSymbolName } from "../../components/ui/AppSymbol";
import { AppText as Text } from "../../components/ui/AppText";
import { Menu } from "../../components/ui/Menu";
import { useFormattingLocale } from "../../i18n/formattingLocale";
import { saveMobilePreferences } from "../../state/preferences";
import { useAtomCommand } from "../../state/use-atom-command";
import { alertReadAloudError } from "./ReadAloudButton";
import { useReadAloudSettings } from "./useReadAloudSettings";
import { readAloudController } from "./playback";
import { environmentThreadShells } from "../../state/threads";
import { useOpenLinkedThread } from "../threads/useOpenLinkedThread";
import { getReadAloudAway, scrollToReadAloud, subscribeReadAloudAway } from "./readAloudFollow";

// Thumb-sized: the controls are pressed while holding the phone one-handed.
const BAR_SHAPE = { borderRadius: 32, borderCurve: "circular", overflow: "hidden" } as const;

/** The thread a read-aloud id belongs to: `environment:thread:...`; null for the settings preview. */
function readingThread(id: string) {
  const [environmentId, threadId, rest] = id.split(":", 3);
  return environmentId && threadId && rest !== undefined
    ? scopeThreadRef(environmentId as EnvironmentId, threadId as ThreadId)
    : null;
}

/**
 * Controls for what is read aloud, above the composer while it is read: its loudness, speed,
 * pause and stop, and a way back to the word read once it is scrolled away. Reading goes on when
 * you leave its thread, so other threads show the bar too, with a way back to the one read.
 */
export function ReadAloudBar(props: {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
}) {
  const state = useSyncExternalStore(
    readAloudController.subscribe,
    readAloudController.getSnapshot,
  );
  const id = state.id;
  const thread = id ? readingThread(id) : null;
  if (
    !id ||
    !thread ||
    (state.status !== "loading" && state.status !== "playing" && state.status !== "paused")
  )
    return null;
  const here = thread.environmentId === props.environmentId && thread.threadId === props.threadId;
  return (
    <Animated.View
      className="shrink-0 px-3 pb-2"
      entering={FadeInDown.duration(180)}
      exiting={FadeOut.duration(120)}
    >
      <ReadAloudBarControls id={id} status={state.status} elsewhere={here ? null : thread} />
    </Animated.View>
  );
}

function ReadAloudBarControls(props: {
  readonly id: string;
  readonly status: "loading" | "playing" | "paused";
  readonly elsewhere: ScopedThreadRef | null;
}) {
  const { id, status, elsewhere } = props;
  const gt = useGT();
  const savePreferences = useAtomCommand(saveMobilePreferences);
  const settings = useReadAloudSettings();
  const away = useSyncExternalStore(subscribeReadAloudAway, getReadAloudAway);

  const reportError = () => alertReadAloudError(id, gt`Could not read aloud`);
  const changeSpeed = (speed: number) => {
    if (speed === settings.speed) return;
    void savePreferences({ readAloud: { ...settings, speed } });
    void readAloudController.setSpeed(speed)?.then(reportError);
  };
  const speedFormat = new Intl.NumberFormat(useFormattingLocale());
  const speedLabel = gt`${{ speed: speedFormat.format(settings.speed) }}×`;

  return (
    <ComposerSurface animateLayout={false} style={BAR_SHAPE}>
      <View
        accessibilityRole="toolbar"
        accessibilityLabel={gt`Read aloud`}
        className="h-16 flex-row items-center gap-2 px-1.5"
      >
        {status === "loading" ? (
          <View
            accessible
            accessibilityLabel={gt`Preparing speech`}
            accessibilityState={{ busy: true }}
            className="h-13 w-13 items-center justify-center rounded-full bg-primary"
          >
            <AppActivityIndicator size="small" colorClassName="accent-primary-foreground" />
          </View>
        ) : (
          <BarButton
            label={status === "playing" ? gt`Pause reading` : gt`Resume reading`}
            icon={status === "playing" ? "pause.fill" : "play.fill"}
            primary
            onPress={() => {
              if (status === "playing") return readAloudController.pause();
              void readAloudController.resume().then(reportError);
            }}
          />
        )}
        {/* What it is doing; the way back to the word read takes its place once scrolled away. */}
        <View className="min-w-0 flex-1 flex-row items-center">
          {elsewhere ? (
            <ReadingElsewhere thread={elsewhere} />
          ) : away?.id === id ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={gt`Jump to current`}
              className="h-13 min-w-0 shrink flex-row items-center gap-1.5 active:opacity-70"
              onPress={scrollToReadAloud}
            >
              <SymbolView
                name={away.side === "above" ? "arrow.up" : "arrow.down"}
                size={14}
                tintColorClassName="accent-icon"
                type="monochrome"
              />
              <Text
                className="min-w-0 shrink font-t3-medium text-base text-foreground"
                numberOfLines={1}
              >
                {gt`Jump to current`}
              </Text>
            </Pressable>
          ) : (
            <Text
              className="min-w-0 shrink font-t3-medium text-base text-foreground"
              numberOfLines={1}
            >
              {status === "loading"
                ? gt`Preparing to read`
                : status === "paused"
                  ? gt`Paused`
                  : gt`Reading aloud`}
            </Text>
          )}
        </View>
        <Menu
          accessible
          accessibilityRole="button"
          accessibilityLabel={gt`Playback speed: ${{ speed: speedFormat.format(settings.speed) }}×`}
          title={gt`Playback speed`}
          actions={READ_ALOUD_SPEEDS.map((speed) => ({
            id: String(speed),
            title: gt`${{ speed: speedFormat.format(speed) }}×`,
            state: speed === settings.speed ? ("on" as const) : ("off" as const),
          }))}
          onPressAction={({ nativeEvent }) => changeSpeed(Number(nativeEvent.event))}
        >
          {/* As wide as the widest speed, so picking one never moves the buttons. */}
          <View className="h-11 w-18 flex-row items-center justify-center gap-1 rounded-full bg-subtle-strong">
            <Text className="font-t3-medium text-base tabular-nums text-foreground">
              {speedLabel}
            </Text>
            <SymbolView
              name="chevron.down"
              size={10}
              tintColorClassName="accent-icon-muted"
              type="monochrome"
            />
          </View>
        </Menu>
        <BarButton label={gt`Stop reading`} icon="stop.fill" onPress={readAloudController.stop} />
      </View>
    </ComposerSurface>
  );
}

function ReadingElsewhere(props: { readonly thread: ScopedThreadRef }) {
  const gt = useGT();
  const openThread = useOpenLinkedThread();
  const title = useAtomValue(environmentThreadShells.threadShellAtom(props.thread))?.title;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={gt`Open the chat being read`}
      className="h-13 min-w-0 shrink flex-row items-center gap-1.5 active:opacity-70"
      onPress={() =>
        openThread({
          environmentId: String(props.thread.environmentId),
          threadId: String(props.thread.threadId),
        })
      }
    >
      <SymbolView
        name="arrow.up.right"
        size={14}
        tintColorClassName="accent-icon"
        type="monochrome"
      />
      <Text className="min-w-0 shrink font-t3-medium text-base text-foreground" numberOfLines={1}>
        {title ?? gt`Another chat`}
      </Text>
    </Pressable>
  );
}

function BarButton(props: {
  readonly label: string;
  readonly icon: AppSymbolName;
  readonly primary?: boolean;
  readonly onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={props.label}
      className={`h-13 w-13 items-center justify-center rounded-full active:opacity-70 ${props.primary ? "bg-primary" : "bg-subtle-strong"}`}
      onPress={props.onPress}
    >
      <SymbolView
        name={props.icon}
        size={props.primary ? 22 : 16}
        tintColorClassName={props.primary ? "accent-primary-foreground" : "accent-foreground"}
        type="monochrome"
      />
    </Pressable>
  );
}

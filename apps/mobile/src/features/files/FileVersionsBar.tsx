import { useAtomValue } from "@effect/atom-react";
import { Atom } from "effect/reactivity";
import { patchAddedLines } from "@t3tools/client-runtime/file-turn-change";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import type { ThreadCheckpointSummary } from "@t3tools/client-runtime/state/thread-checkpoints";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { useGT } from "gt-react-native";
import { useState } from "react";
import { Pressable, View } from "react-native";

import { SymbolView } from "../../components/ui/AppSymbol";
import { AppText as Text } from "../../components/ui/AppText";
import * as Dialog from "../../components/ui/Dialog";
import { cn } from "../../lib/cn";
import { orchestrationEnvironment } from "../../state/orchestration";
import { projectEnvironment } from "../../state/projects";
import { useEnvironmentQuery } from "../../state/query";
import { useCheckpointDiff } from "../../state/queries";
import { environmentThreadDetails } from "../../state/threads";
import { useAtomCommand } from "../../state/use-atom-command";

const NO_SUMMARIES = Atom.make<ReadonlyArray<ThreadCheckpointSummary>>([]);

/** The turns that changed `relativePath`, oldest first. */
export function useFileVersions(
  environmentId: EnvironmentId | null,
  threadId: ThreadId | null,
  relativePath: string | null,
): ReadonlyArray<ThreadCheckpointSummary> {
  const summaries = useAtomValue(
    environmentId === null || threadId === null
      ? NO_SUMMARIES
      : environmentThreadDetails.checkpointSummariesAtom({ environmentId, threadId }),
  );
  if (relativePath === null) return [];
  return summaries
    .filter(
      (summary) =>
        summary.status === "ready" && summary.files.some((file) => file.path === relativePath),
    )
    .sort((left, right) => left.checkpointTurnCount - right.checkpointTurnCount);
}

/** One version's contents; undefined while it loads. */
export function useFileVersionContents(input: {
  readonly environmentId: EnvironmentId | null;
  readonly threadId: ThreadId | null;
  readonly relativePath: string | null;
  readonly turnCount: number | null;
}): string | null | undefined {
  const file = useEnvironmentQuery(
    input.turnCount === null ||
      input.environmentId === null ||
      input.threadId === null ||
      input.relativePath === null
      ? null
      : orchestrationEnvironment.checkpointFile({
          environmentId: input.environmentId,
          input: { threadId: input.threadId, turnCount: input.turnCount, path: input.relativePath },
        }),
  );
  return file.data?.contents;
}

function IconButton(props: {
  readonly label: string;
  readonly icon: "chevron.left" | "chevron.right";
  readonly disabled: boolean;
  readonly onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={props.label}
      accessibilityState={{ disabled: props.disabled }}
      disabled={props.disabled}
      onPress={props.onPress}
      className={cn(
        "size-9 items-center justify-center rounded-full",
        props.disabled && "opacity-30",
      )}
    >
      <SymbolView name={props.icon} size={14} tintColorClassName="accent-icon" type="monochrome" />
    </Pressable>
  );
}

/** ‹ › through the turns that changed the file, what the shown turn changed, and Restore. */
export function FileVersionsBar(props: {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
  readonly cwd: string;
  readonly relativePath: string;
  readonly versions: ReadonlyArray<ThreadCheckpointSummary>;
  /** Null shows the file as it is now. */
  readonly shownTurn: number | null;
  readonly shownContents: string | null | undefined;
  readonly bottomInset: number;
  readonly onShow: (turnCount: number | null) => void;
  readonly onRestored: () => void;
}) {
  const gt = useGT();
  const { versions, shownTurn } = props;
  const [restoring, setRestoring] = useState(false);
  const canWrite = useAtomValue(projectEnvironment.writeFile.permissionAtom(props.environmentId));
  const writeFile = useAtomCommand(projectEnvironment.writeFile, { reportFailure: false });
  const index =
    shownTurn === null
      ? versions.length
      : versions.findIndex((version) => version.checkpointTurnCount === shownTurn);
  const changeVersion = shownTurn === null ? versions.at(-1) : versions[index];
  const diff = useCheckpointDiff({
    environmentId: props.environmentId,
    threadId: props.threadId,
    fromTurnCount: changeVersion ? Math.max(0, changeVersion.checkpointTurnCount - 1) : null,
    toTurnCount: changeVersion?.checkpointTurnCount ?? null,
    ignoreWhitespace: false,
    cacheScope: changeVersion ? `turn:${changeVersion.runId}` : null,
  });
  if (versions.length === 0) return null;
  const change = diff.data ? patchAddedLines(diff.data.diff, props.relativePath) : null;
  const changedTexts = [
    ...new Set((change?.texts ?? []).map((text) => text.trim()).filter((text) => text.length > 0)),
  ].slice(0, 3);
  const show = (next: number) =>
    props.onShow(next >= versions.length ? null : versions[next]!.checkpointTurnCount);

  const restore = async () => {
    const contents = props.shownContents;
    if (typeof contents !== "string") return;
    setRestoring(true);
    const result = await writeFile({
      environmentId: props.environmentId,
      input: { cwd: props.cwd, relativePath: props.relativePath, contents },
    }).finally(() => setRestoring(false));
    if (result._tag === "Success") {
      props.onRestored();
    } else if (!isAtomCommandInterrupted(result)) {
      Dialog.alert(gt`Could not restore this version`, String(squashAtomCommandFailure(result)));
    }
  };

  return (
    <View
      className="absolute inset-x-3 rounded-[18px] border border-border bg-sheet px-2 py-1.5 shadow-sm"
      style={{ bottom: props.bottomInset + 8 }}
    >
      {changedTexts.length > 0 ? (
        <View className="mx-1 mb-1 gap-0.5 rounded-[10px] border-l-[3px] border-success bg-success/10 px-2 py-1">
          {changedTexts.map((text) => (
            <Text key={text} className="text-xs text-foreground-secondary" numberOfLines={1}>
              {text}
            </Text>
          ))}
        </View>
      ) : null}
      <View className="flex-row items-center gap-1">
        <IconButton
          label={gt`Previous version`}
          icon="chevron.left"
          disabled={index <= 0}
          onPress={() => show(index - 1)}
        />
        <Text className="text-xs font-t3-medium text-foreground-secondary">
          {shownTurn === null
            ? gt`Current`
            : gt`v${{ number: index + 1 }} of ${{ count: versions.length }}`}
        </Text>
        <IconButton
          label={gt`Next version`}
          icon="chevron.right"
          disabled={shownTurn === null}
          onPress={() => show(index + 1)}
        />
        <View className="flex-1" />
        {shownTurn !== null && canWrite && typeof props.shownContents === "string" ? (
          <Pressable
            accessibilityRole="button"
            disabled={restoring}
            onPress={() => void restore()}
            className="rounded-full bg-subtle px-3 py-1.5 active:opacity-70"
          >
            <Text className="text-xs font-t3-bold text-foreground">{gt`Restore this version`}</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import type { ThreadCheckpointSummary } from "@t3tools/client-runtime/state/thread-checkpoints";
import type { EnvironmentId, ScopedThreadRef } from "@t3tools/contracts";
import { useGT } from "gt-react";
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { useState } from "react";

import { orchestrationEnvironment } from "~/state/orchestration";
import { projectEnvironment } from "~/state/projects";
import { useEnvironmentQuery } from "~/state/query";
import { useAtomCommand } from "~/state/use-atom-command";

import { Button } from "../ui/button";
import { toastManager } from "../ui/toast";
import { FileMarkdownPreview } from "./FileMarkdownPreview";
import { FileSurfaceAction, FileSurfaceLoading } from "./fileSurfaceChrome";
import { markChangedRenderedBlocks, markChangedSourceLines, useFileTurnChange } from "./lastChange";
import SourceFilePreview from "./ReadOnlySourcePreview";

/** ‹ › through the turns that changed the file; null is the file as it is now. */
export function FileVersionNav(props: {
  versions: ReadonlyArray<ThreadCheckpointSummary>;
  shown: number | null;
  onShow: (turnCount: number | null) => void;
}) {
  const gt = useGT();
  const { versions, shown } = props;
  if (versions.length === 0) return null;
  const index =
    shown === null
      ? versions.length
      : versions.findIndex((version) => version.checkpointTurnCount === shown);
  const show = (next: number) =>
    props.onShow(next >= versions.length ? null : versions[next]!.checkpointTurnCount);
  return (
    <div className="flex shrink-0 items-center">
      <FileSurfaceAction
        label={gt`Previous version`}
        disabled={index <= 0}
        onPress={() => show(index - 1)}
      >
        <ChevronLeftIcon className="size-3.5" />
      </FileSurfaceAction>
      <span className="px-0.5 text-muted-foreground text-xs tabular-nums">
        {shown === null
          ? gt`Current`
          : gt`v${{ number: index + 1 }} of ${{ count: versions.length }}`}
      </span>
      <FileSurfaceAction
        label={gt`Next version`}
        disabled={shown === null}
        onPress={() => show(index + 1)}
      >
        <ChevronRightIcon className="size-3.5" />
      </FileSurfaceAction>
    </div>
  );
}

/** The file as one turn left it, with that turn's change marked and a way to restore it. */
export function FileVersionView(props: {
  environmentId: EnvironmentId;
  threadRef: ScopedThreadRef;
  cwd: string;
  relativePath: string;
  version: ThreadCheckpointSummary;
  rendered: boolean;
  canRestore: boolean;
  onBackToCurrent: () => void;
  onRestored: () => void;
}) {
  const gt = useGT();
  const [restoring, setRestoring] = useState(false);
  const file = useEnvironmentQuery(
    orchestrationEnvironment.checkpointFile({
      environmentId: props.environmentId,
      input: {
        threadId: props.threadRef.threadId,
        turnCount: props.version.checkpointTurnCount,
        path: props.relativePath,
      },
    }),
  );
  const change = useFileTurnChange({
    environmentId: props.environmentId,
    threadRef: props.threadRef,
    relativePath: props.relativePath,
    version: props.version,
  });
  const writeProjectFile = useAtomCommand(projectEnvironment.writeFile, { reportFailure: false });
  const contents = file.data?.contents ?? null;

  const restore = async () => {
    if (contents === null) return;
    setRestoring(true);
    const result = await writeProjectFile({
      environmentId: props.environmentId,
      input: { cwd: props.cwd, relativePath: props.relativePath, contents },
    });
    setRestoring(false);
    if (result._tag === "Success") {
      toastManager.add({ type: "success", title: gt`Version restored` });
      props.onRestored();
      return;
    }
    if (!isAtomCommandInterrupted(result)) {
      toastManager.add({
        type: "error",
        title: gt`Could not restore this version`,
        description: String(squashAtomCommandFailure(result)),
      });
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 items-center gap-2 border-b bg-info/8 px-3 py-1.5 text-xs">
        <span className="min-w-0 flex-1 truncate text-muted-foreground">
          {gt`Version from turn ${{ turn: props.version.checkpointTurnCount }}. Green marks what that turn changed.`}
        </span>
        <Button size="xs" variant="ghost" onClick={props.onBackToCurrent}>
          {gt`Back to current`}
        </Button>
        {props.canRestore && contents !== null ? (
          <Button size="xs" variant="outline" disabled={restoring} onClick={() => void restore()}>
            {gt`Restore this version`}
          </Button>
        ) : null}
      </div>
      {file.data === undefined ? (
        file.error ? (
          <p className="p-4 text-muted-foreground text-sm">{gt`Could not load this version.`}</p>
        ) : (
          <FileSurfaceLoading />
        )
      ) : contents === null ? (
        <p className="p-4 text-muted-foreground text-sm">
          {gt`The file did not exist at this turn.`}
        </p>
      ) : props.rendered ? (
        <div
          className="min-h-0 flex-1 overflow-auto [&_[data-last-change]]:rounded-sm [&_[data-last-change]]:bg-success/15"
          ref={(root) => {
            if (!root || !change) return;
            const mark = () => markChangedRenderedBlocks(root, change.texts);
            mark();
            // The preview renders its Markdown after mounting.
            const observer = new MutationObserver(mark);
            observer.observe(root, { childList: true, subtree: true });
            return () => observer.disconnect();
          }}
        >
          <FileMarkdownPreview
            cwd={props.cwd}
            relativePath={props.relativePath}
            text={contents}
            threadRef={props.threadRef}
            workspaceMutationId={null}
          />
        </div>
      ) : (
        <SourceFilePreview
          name={props.relativePath}
          text={contents}
          cacheKey={`version:${props.threadRef.threadId}:${props.version.checkpointTurnCount}:${props.relativePath}`}
          onPostRender={(container) => markChangedSourceLines(container, change?.lines)}
        />
      )}
    </div>
  );
}

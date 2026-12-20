import type { EnvironmentId, ScopedThreadRef } from "@t3tools/contracts";

import type { ThreadCheckpointSummary } from "@t3tools/client-runtime/state/thread-checkpoints";

import { useCheckpointDiff } from "~/state/queries";
import { useThreadCheckpointSummaries } from "~/state/entities";

export const LAST_CHANGE_ATTRIBUTE = "data-last-change";

export interface FileLastChange {
  /** 1-based lines of the file that the change added or rewrote. */
  readonly lines: ReadonlySet<number>;
  readonly texts: ReadonlyArray<string>;
}

/** Lines one file's section of a unified diff adds, numbered in the new file. */
export function patchAddedLines(diff: string, path: string): FileLastChange | null {
  const lines = new Set<number>();
  const texts: string[] = [];
  let inFile = false;
  let found = false;
  let newLine = 0;
  for (const line of diff.split("\n")) {
    if (line.startsWith("diff --git ")) {
      inFile = false;
      continue;
    }
    if (line.startsWith("+++ ")) {
      const target = line.slice(4).replace(/^b\//, "").trimEnd();
      inFile = target === path;
      found ||= inFile;
      continue;
    }
    if (!inFile || line.startsWith("--- ")) continue;
    const hunk = /^@@ -\d+(?:,\d+)? \+(\d+)/.exec(line);
    if (hunk) {
      newLine = Number(hunk[1]);
      continue;
    }
    if (line.startsWith("+")) {
      lines.add(newLine);
      texts.push(line.slice(1));
      newLine += 1;
    } else if (line.startsWith(" ")) {
      newLine += 1;
    }
  }
  return found ? { lines, texts } : null;
}

/** The turns that changed `relativePath`, oldest first. */
export function useFileVersions(
  threadRef: ScopedThreadRef,
  relativePath: string | null,
): ReadonlyArray<ThreadCheckpointSummary> {
  const summaries = useThreadCheckpointSummaries(threadRef);
  if (relativePath === null) return [];
  return summaries
    .filter(
      (summary) =>
        summary.status === "ready" && summary.files.some((file) => file.path === relativePath),
    )
    .toSorted((left, right) => left.checkpointTurnCount - right.checkpointTurnCount);
}

/** What one turn added to `relativePath`. */
export function useFileTurnChange(input: {
  readonly environmentId: EnvironmentId;
  readonly threadRef: ScopedThreadRef;
  readonly relativePath: string | null;
  readonly version: ThreadCheckpointSummary | undefined;
}): FileLastChange | null {
  const { version } = input;
  const diff = useCheckpointDiff(
    {
      environmentId: input.environmentId,
      threadId: input.threadRef.threadId,
      fromTurnCount: version ? Math.max(0, version.checkpointTurnCount - 1) : null,
      toTurnCount: version?.checkpointTurnCount ?? null,
      ignoreWhitespace: false,
      cacheScope: version ? `turn:${version.runId}` : null,
    },
    { enabled: version !== undefined },
  );
  if (!version || input.relativePath === null || !diff.data) return null;
  return patchAddedLines(diff.data.diff, input.relativePath);
}

/** Marks a code view's rows for the changed lines. */
export function markChangedSourceLines(
  fileContainer: HTMLElement,
  lines: ReadonlySet<number> | undefined,
): void {
  const root = fileContainer.shadowRoot ?? fileContainer;
  for (const element of root.querySelectorAll(`[${LAST_CHANGE_ATTRIBUTE}]`)) {
    element.removeAttribute(LAST_CHANGE_ATTRIBUTE);
  }
  if (!lines) return;
  for (const line of lines) {
    for (const element of root.querySelectorAll(
      `[data-line="${line}"], [data-column-number="${line}"]`,
    )) {
      element.setAttribute(LAST_CHANGE_ATTRIBUTE, "");
    }
  }
}

function plainMarkdownLine(text: string): string {
  return text
    .replace(/^\s*(?:[#>]+|[-*+]|\d+[.)])\s*(?:\[[ xX]\]\s*)?/, "")
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[*_`~]/g, "")
    .replace(/<[^>]+>/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

const RENDERED_BLOCKS = "p, li, h1, h2, h3, h4, h5, h6, td, th, pre";

/** Marks rendered Markdown blocks whose text came from a changed line. */
export function markChangedRenderedBlocks(root: HTMLElement, texts: ReadonlyArray<string>): void {
  for (const element of root.querySelectorAll(`[${LAST_CHANGE_ATTRIBUTE}]`)) {
    element.removeAttribute(LAST_CHANGE_ATTRIBUTE);
  }
  const needles = texts.map(plainMarkdownLine).filter((text) => text.length >= 3);
  if (needles.length === 0) return;
  for (const block of root.querySelectorAll<HTMLElement>(RENDERED_BLOCKS)) {
    if (block.querySelector(RENDERED_BLOCKS)) continue;
    const text = (block.textContent ?? "").replace(/\s+/g, " ").trim();
    if (text.length === 0) continue;
    if (needles.some((needle) => text.includes(needle.slice(0, 80)))) {
      block.setAttribute(LAST_CHANGE_ATTRIBUTE, "");
    }
  }
}

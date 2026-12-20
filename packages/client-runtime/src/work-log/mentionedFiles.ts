import type { OrchestrationV2TurnItem } from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";
import { isAbsolutePath, workspaceRelativeFilePath } from "@t3tools/shared/path";
import { collectToolFilePaths } from "@t3tools/shared/toolActivity";

export interface ThreadMentionedFile {
  /** Workspace-relative path. */
  readonly path: string;
  /** The thread changed this file at least once. */
  readonly changed: boolean;
  readonly lastAt: string;
}

interface MentionItem {
  readonly type: OrchestrationV2TurnItem["type"];
  readonly updatedAt?: DateTime.Utc;
  readonly changes?: ReadonlyArray<{ readonly path: string }> | undefined;
  readonly fileName?: string;
  readonly files?: ReadonlyArray<{ readonly path: string }>;
  readonly input?: unknown;
}

function itemPaths(item: MentionItem): { paths: readonly string[]; changed: boolean } {
  switch (item.type) {
    case "file_change":
      return {
        paths: item.changes?.length
          ? item.changes.map((change) => change.path)
          : item.fileName
            ? [item.fileName]
            : [],
        changed: true,
      };
    case "checkpoint":
      return { paths: (item.files ?? []).map((file) => file.path), changed: true };
    case "dynamic_tool":
      return { paths: collectToolFilePaths({ input: item.input }), changed: false };
    default:
      return { paths: [], changed: false };
  }
}

function relativeTo(path: string, workspaceRoot: string): string | null {
  if (path.includes("*")) return null;
  if (isAbsolutePath(path)) return workspaceRelativeFilePath(path, workspaceRoot);
  const relative = path.replaceAll("\\", "/").replace(/^\.\/+/, "");
  return relative.split("/").includes("..") ? null : relative;
}

/** Files the thread's agent read or changed, newest first. Paths outside the workspace are left out. */
export function threadMentionedFiles(
  items: ReadonlyArray<{ readonly item: MentionItem }>,
  workspaceRoot: string,
  limit = 50,
): ThreadMentionedFile[] {
  const byPath = new Map<string, { changed: boolean; lastAt: string }>();
  for (let index = items.length - 1; index >= 0; index -= 1) {
    const item = items[index]!.item;
    const { paths, changed } = itemPaths(item);
    for (const raw of paths) {
      const path = relativeTo(raw, workspaceRoot);
      if (path === null || path === "." || path === "") continue;
      const existing = byPath.get(path);
      if (existing) {
        if (changed) existing.changed = true;
        continue;
      }
      if (byPath.size >= limit) continue;
      byPath.set(path, {
        changed,
        lastAt: item.updatedAt ? DateTime.formatIso(item.updatedAt) : "",
      });
    }
  }
  return [...byPath].map(([path, entry]) => ({ path, ...entry }));
}

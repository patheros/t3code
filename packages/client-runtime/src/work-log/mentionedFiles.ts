import type { OrchestrationV2TurnItem } from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";
import { isAbsolutePath, workspaceRelativeFilePath } from "@t3tools/shared/path";
import {
  extractMarkdownLinkHrefs,
  resolveMarkdownFileLink,
  spacedPathLinkMatches,
} from "@t3tools/shared/markdownLinks";
import { collectToolFilePaths } from "@t3tools/shared/toolActivity";

export interface ThreadMentionedFile {
  /**
   * Workspace-relative path, or an absolute one (with `/`) for a file outside the workspace.
   * For a web link, its URL.
   */
  readonly path: string;
  /** Set for a web link the agent posted rather than a file. */
  readonly url?: string;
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
  readonly text?: string;
}

/** Files the agent's reply links to, such as `[notes.md](/repo/notes.md)`. */
function linkedPaths(text: string, workspaceRoot: string): string[] {
  if (!text.includes("](") && !text.includes("<")) return [];
  // A path with spaces written without `<...>` would otherwise read as a link to its first word.
  const spaced = spacedPathLinkMatches(text);
  let rest = text;
  for (const match of [...spaced].reverse()) {
    rest = rest.slice(0, match.index) + rest.slice(match.index + match.length);
  }
  const hrefs = [...extractMarkdownLinkHrefs(rest), ...spaced.map((match) => `<${match.path}>`)];
  return hrefs.flatMap((href) => {
    const link = resolveMarkdownFileLink(href, workspaceRoot);
    return link ? [link.position.path] : [];
  });
}

const FENCED_CODE = /^ {0,3}(`{3,}|~{3,})[^\n]*\n[\s\S]*?(?:^ {0,3}\1[^\n]*$|(?![\s\S]))/gm;
const INLINE_CODE = /(`+)[^`]*?\1/g;
const WEB_URL = /https?:\/\/[^\s<>"'`[\]{}|\\^]+/g;

/** Web pages the agent's reply links to, in markdown links or as bare URLs. Code is skipped. */
function linkedUrls(text: string): string[] {
  if (!text.includes("http")) return [];
  const prose = text.replace(FENCED_CODE, "").replace(INLINE_CODE, "");
  return [...prose.matchAll(WEB_URL)].flatMap(([match]) => {
    let url = match.replace(/[.,;:!?*_~]+$/, "");
    // A URL closing a markdown link or a parenthesis keeps only its own balanced `)`.
    while (url.endsWith(")") && url.split("(").length < url.split(")").length) {
      url = url.slice(0, -1).replace(/[.,;:!?*_~]+$/, "");
    }
    try {
      const { hostname } = new URL(url);
      return hostname === "localhost" || hostname === "127.0.0.1" ? [] : [url];
    } catch {
      return [];
    }
  });
}

/** A web link's row text: its last path segment, under its host. */
export function webLinkLabel(url: string): { readonly name: string; readonly host: string } {
  try {
    const { hostname, pathname } = new URL(url);
    const host = hostname.replace(/^www\./, "");
    const segment = pathname.split("/").findLast((part) => part !== "");
    if (segment === undefined) return { name: host, host: "" };
    try {
      return { name: decodeURIComponent(segment), host };
    } catch {
      return { name: segment, host };
    }
  } catch {
    return { name: url, host: "" };
  }
}

function itemPaths(
  item: MentionItem,
  workspaceRoot: string,
): {
  paths: readonly string[];
  changed: boolean;
  readOnly?: boolean;
  urls?: readonly string[];
} {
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
      // Agents read plenty outside the workspace (skills, settings); only workspace reads count.
      return { paths: collectToolFilePaths({ input: item.input }), changed: false, readOnly: true };
    case "assistant_message":
      return {
        paths: linkedPaths(item.text ?? "", workspaceRoot),
        changed: false,
        urls: linkedUrls(item.text ?? ""),
      };
    default:
      return { paths: [], changed: false };
  }
}

function listedPath(path: string, workspaceRoot: string, outside: boolean): string | null {
  if (path.includes("*")) return null;
  if (isAbsolutePath(path)) {
    return (
      workspaceRelativeFilePath(path, workspaceRoot) ??
      (outside ? path.replaceAll("\\", "/") : null)
    );
  }
  const relative = path.replaceAll("\\", "/").replace(/^\.\/+/, "");
  return relative.split("/").includes("..") ? null : relative;
}

/**
 * Files the thread's agent read, changed or linked to, and web pages it linked to, newest first.
 * Files outside the workspace are kept by absolute path when changed or linked, but not when
 * only read.
 */
export function threadMentionedFiles(
  items: ReadonlyArray<{ readonly item: MentionItem }>,
  workspaceRoot: string,
  limit = 50,
): ThreadMentionedFile[] {
  const byPath = new Map<string, { changed: boolean; lastAt: string; url?: string }>();
  for (let index = items.length - 1; index >= 0; index -= 1) {
    const item = items[index]!.item;
    const { paths, changed, readOnly, urls = [] } = itemPaths(item, workspaceRoot);
    const lastAt = item.updatedAt ? DateTime.formatIso(item.updatedAt) : "";
    for (const url of urls) {
      if (byPath.has(url) || byPath.size >= limit) continue;
      byPath.set(url, { changed: false, lastAt, url });
    }
    for (const raw of paths) {
      const path = listedPath(raw, workspaceRoot, readOnly !== true);
      if (path === null || path === "." || path === "") continue;
      const existing = byPath.get(path);
      if (existing) {
        if (changed) existing.changed = true;
        continue;
      }
      if (byPath.size >= limit) continue;
      byPath.set(path, { changed, lastAt });
    }
  }
  return [...byPath].map(([path, entry]) => ({ path, ...entry }));
}

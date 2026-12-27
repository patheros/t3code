import {
  threadMentionedFiles,
  webLinkLabel,
} from "@t3tools/client-runtime/work-log/mentioned-files";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { fileDisplayName } from "@t3tools/shared/path";
import { useGT } from "gt-react";
import { GlobeIcon } from "lucide-react";
import { Schema } from "effect";
import type { ReactNode } from "react";

import { useLocalStorage } from "~/hooks/useLocalStorage";
import { cn } from "~/lib/utils";
import { useQuietThreadVisibleTurnItems } from "~/state/entities";

import { RelativeTime } from "../RelativeTime";
import { Toggle, ToggleGroup } from "../ui/toggle-group";

const ExplorerTab = Schema.Literals(["recent", "all"]);

/** The explorer's Recent / All files tabs; reopens on the tab used last. */
export function ExplorerTabs(props: {
  /** Off for host folders outside the workspace. */
  enabled: boolean;
  threadRef: ScopedThreadRef;
  cwd: string;
  selectedPath: string | null;
  onOpenFile: (relativePath: string) => void;
  children: ReactNode;
}) {
  const gt = useGT();
  const [tab, setTab] = useLocalStorage("t3code.fileExplorerTab", "all", ExplorerTab);
  if (!props.enabled) return props.children;
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <div className="flex shrink-0 px-2 pt-2">
        <ToggleGroup
          aria-label={gt`File list`}
          value={[tab]}
          onValueChange={(next) => {
            const value = next[0];
            if (value === "recent" || value === "all") setTab(value);
          }}
        >
          <Toggle value="recent">{gt`Recent`}</Toggle>
          <Toggle value="all">{gt`All files`}</Toggle>
        </ToggleGroup>
      </div>
      {tab === "recent" ? (
        <RecentFiles
          threadRef={props.threadRef}
          cwd={props.cwd}
          selectedPath={props.selectedPath}
          onOpenFile={props.onOpenFile}
        />
      ) : (
        props.children
      )}
    </div>
  );
}

function RecentFiles(props: {
  threadRef: ScopedThreadRef;
  cwd: string;
  selectedPath: string | null;
  onOpenFile: (relativePath: string) => void;
}) {
  const gt = useGT();
  const items = useQuietThreadVisibleTurnItems(props.threadRef);
  const files = threadMentionedFiles(items, props.cwd);
  if (files.length === 0) {
    return (
      <p className="px-3 py-4 text-muted-foreground text-sm">
        {gt`Files the agent reads or changes in this chat show here.`}
      </p>
    );
  }
  return (
    <ul className="min-h-0 flex-1 overflow-y-auto p-1" aria-label={gt`Recent files`}>
      {files.map((file) => {
        if (file.url !== undefined) {
          const web = webLinkLabel(file.url);
          return (
            <li key={file.path}>
              <a
                href={file.url}
                target="_blank"
                rel="noreferrer"
                className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-accent"
              >
                <GlobeIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
                <span className="min-w-0 flex-1 truncate">
                  {web.name}
                  {web.host ? (
                    <span className="ms-1.5 text-muted-foreground text-xs">{web.host}</span>
                  ) : null}
                </span>
                {file.lastAt ? (
                  <span className="shrink-0 text-muted-foreground text-xs">
                    <RelativeTime timestamp={file.lastAt} />
                  </span>
                ) : null}
              </a>
            </li>
          );
        }
        const name = fileDisplayName(file.path);
        const folder = file.path.slice(0, file.path.length - name.length).replace(/\/$/, "");
        return (
          <li key={file.path}>
            <button
              type="button"
              onClick={() => props.onOpenFile(file.path)}
              className={cn(
                "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-accent",
                props.selectedPath === file.path && "bg-accent",
              )}
            >
              <span
                aria-label={file.changed ? gt`Changed in this chat` : undefined}
                className={cn(
                  "size-1.5 shrink-0 rounded-full",
                  file.changed ? "bg-warning" : "bg-transparent",
                )}
              />
              <span className="min-w-0 flex-1 truncate">
                {name}
                {folder ? (
                  <span className="ms-1.5 text-muted-foreground text-xs">{folder}</span>
                ) : null}
              </span>
              {file.lastAt ? (
                <span className="shrink-0 text-muted-foreground text-xs">
                  <RelativeTime timestamp={file.lastAt} />
                </span>
              ) : null}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

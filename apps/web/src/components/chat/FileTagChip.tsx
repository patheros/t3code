import type { ReactNode } from "react";
import type { EnvironmentId } from "@t3tools/contracts";
import { ContextChipLabel } from "../ContextChip";
import { WorkspaceEntryIcon } from "./WorkspaceEntryIcon";

export function FileTagChipContent(props: {
  icon?: ReactNode;
  path: string;
  label: string;
  /** Where the folder before the name ends; that part shows dimmed. */
  folderEnd?: number | undefined;
  theme: "light" | "dark";
  environmentId?: EnvironmentId | null | undefined;
  cwd?: string | undefined;
}) {
  return (
    <>
      {props.icon ?? (
        <WorkspaceEntryIcon
          path={props.path}
          environmentId={props.environmentId}
          cwd={props.cwd}
          theme={props.theme}
        />
      )}
      <ContextChipLabel>
        {props.folderEnd ? (
          <>
            <span className="opacity-60">{props.label.slice(0, props.folderEnd)}</span>
            {props.label.slice(props.folderEnd)}
          </>
        ) : (
          props.label
        )}
      </ContextChipLabel>
    </>
  );
}

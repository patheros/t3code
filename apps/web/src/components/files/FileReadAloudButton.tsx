import { useEffect, useSyncExternalStore } from "react";
import { useGT } from "gt-react";
import { Volume2Icon } from "lucide-react";
import { readAloudButtonAction } from "@t3tools/client-runtime/read-aloud";

import { useClientSettings } from "~/hooks/useSettings";
import { readAloudController, warmReadAloud } from "~/speech/readAloud";
import { readAloudSourceAt } from "~/speech/readAloudHighlight";
import { toastReadAloudError } from "../chat/ReadAloudButton";
import { FileSurfaceAction } from "./fileSurfaceChrome";

/** The text a file is read aloud as. */
export const fileReadAloudId = (environmentId: string, threadId: string, path: string) =>
  `file:${environmentId}:${threadId}:${path}`;

/**
 * Reads a rendered markdown file aloud, from the start or from the selected text. While it reads,
 * the same button stops it, and a click on a word reads from there.
 */
export function FileReadAloudButton(props: { readonly id: string; readonly markdown: string }) {
  const gt = useGT();
  const settings = useClientSettings((value) => value.readAloud);
  const state = useSyncExternalStore(
    readAloudController.subscribe,
    readAloudController.getSnapshot,
  );
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Loading the environment's local model while the file is open hides its startup from the first click.
  useEffect(() => warmReadAloud(settings), [settings]);
  if (settings.provider === "off") return null;
  const action = readAloudButtonAction(state, props.id);
  const label =
    action === "cancel"
      ? gt`Cancel speech generation`
      : action === "stop"
        ? gt`Stop reading`
        : action === "resume"
          ? gt`Resume reading`
          : gt`Read aloud, from the selected text if any`;
  const read = () => {
    const selection = window.getSelection();
    const range = selection && !selection.isCollapsed ? selection.getRangeAt(0) : null;
    const from = range
      ? readAloudSourceAt(props.id, props.markdown, range.startContainer, range.startOffset)
      : null;
    return from === null
      ? readAloudController.start(props.id, props.markdown, settings)
      : readAloudController.start(props.id, props.markdown, settings, from, true);
  };
  return (
    <FileSurfaceAction
      label={label}
      pressed={action !== "read"}
      onPress={() => {
        const done =
          action === "read"
            ? read()
            : readAloudController.toggle(props.id, props.markdown, settings);
        void done.then(() => toastReadAloudError(props.id, gt`Could not read aloud`));
      }}
    >
      <Volume2Icon className="size-3.5" />
    </FileSurfaceAction>
  );
}

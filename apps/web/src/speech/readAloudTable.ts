import { createContext } from "react";
import type { ReadAloudSettings } from "@t3tools/contracts";
import type { ReadAloudTablePart } from "@t3tools/shared/read-aloud";

import { readAloudController } from "./readAloud";

/** The reply a rendered table belongs to, so the table can be read aloud on its own. */
export const ReadAloudTableContext = createContext<{
  readonly id: string;
  readonly markdown: string;
} | null>(null);

/** The table cell holding `node`: its row's markdown offset, its column, and whether it heads. */
export function tableCellAt(node: Node) {
  const element = node instanceof Element ? node : node.parentElement;
  const cell = element?.closest("td, th");
  const row = cell?.closest<HTMLElement>("tr[data-speech-start]");
  if (!cell || !row) return null;
  return {
    at: Number(row.dataset.speechStart),
    column: [...row.children].indexOf(cell),
    header: cell.localName === "th",
  };
}

/** The markdown offset of `table`'s first row, which names the table to read. */
export function tableStartAt(table: HTMLTableElement) {
  const row = table.querySelector<HTMLElement>("tr[data-speech-start]");
  return row ? Number(row.dataset.speechStart) : null;
}

export function readAloudTablePart(
  reply: { readonly id: string; readonly markdown: string },
  settings: ReadAloudSettings,
  part: ReadAloudTablePart,
) {
  return readAloudController.start(
    reply.id,
    reply.markdown,
    settings,
    undefined,
    false,
    false,
    part,
  );
}

import { createContext } from "react";
import type { ReadAloudSettings } from "@t3tools/contracts";
import { readAloudTableRowStart, type ReadAloudTablePart } from "@t3tools/shared/read-aloud";

import { readAloudController } from "./readAloud";

/** The reply a rendered table belongs to, so the table can be read aloud on its own. */
export const ReadAloudTableContext = createContext<{
  readonly id: string;
  readonly markdown: string;
} | null>(null);

/** The table cell holding `node`: its table, its row (0 is the header), its column, and whether it heads. */
export function tableCellAt(node: Node) {
  const element = node instanceof Element ? node : node.parentElement;
  const cell = element?.closest("td, th");
  const row = cell?.closest("tr");
  const table = row?.closest("table");
  if (!cell || !row || !table) return null;
  return {
    table,
    row: [...table.rows].indexOf(row),
    column: [...row.children].indexOf(cell),
    header: cell.localName === "th",
  };
}

export type TableCell = NonNullable<ReturnType<typeof tableCellAt>>;

const headerCells = (table: HTMLTableElement) =>
  [...(table.rows[0]?.cells ?? [])].map((cell) => cell.textContent ?? "");

/** The markdown offset of row `row` (0 is the header) of `table`, rendered from `markdown`. */
export function tableRowStart(markdown: string, table: HTMLTableElement, row: number) {
  // Words writes no source range on table rows, so a table is found by its header and order.
  const reply = table.closest("[data-thread-find-text]");
  const tables = reply ? [...reply.querySelectorAll("table")] : [table];
  const index = tables.indexOf(table);
  return readAloudTableRowStart(markdown, tables.map(headerCells), Math.max(index, 0), row);
}

/** What reading `cell`'s table, row, or column reads, or null when its table is not in `markdown`. */
export function tablePartAt(
  markdown: string,
  cell: TableCell,
  read: "table" | "row" | "column",
): ReadAloudTablePart | null {
  const at = tableRowStart(markdown, cell.table, read === "row" ? cell.row : 0);
  if (at === null) return null;
  if (read === "column") return { at, read, column: cell.column };
  return { at, read: read === "row" && cell.row > 0 ? "row" : "table" };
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

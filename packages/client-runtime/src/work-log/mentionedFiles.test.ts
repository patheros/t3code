import * as DateTime from "effect/DateTime";
import { describe, expect, it } from "vite-plus/test";

import { threadMentionedFiles } from "./mentionedFiles.ts";

const at = (minute: number) =>
  DateTime.makeUnsafe(`2026-12-19T10:${String(minute).padStart(2, "0")}:00Z`);

describe("threadMentionedFiles", () => {
  it("lists read and changed files newest first, inside the workspace only", () => {
    const files = threadMentionedFiles(
      [
        {
          item: { type: "dynamic_tool", updatedAt: at(1), input: { file_path: "/repo/notes.txt" } },
        },
        {
          item: {
            type: "file_change",
            updatedAt: at(2),
            fileName: "drafts.md",
            changes: [{ path: "/repo/cards/drafts.md" }],
          },
        },
        {
          item: {
            type: "dynamic_tool",
            updatedAt: at(3),
            input: { file_path: "/elsewhere/secret.md" },
          },
        },
        {
          item: { type: "dynamic_tool", updatedAt: at(4), input: { file_path: "/repo/notes.txt" } },
        },
      ],
      "/repo",
    );
    expect(files.map((file) => [file.path, file.changed])).toEqual([
      ["notes.txt", false],
      ["cards/drafts.md", true],
    ]);
  });
});

import { describe, expect, it } from "vite-plus/test";

import { patchAddedLines } from "./fileTurnChange.ts";

describe("patchAddedLines", () => {
  it("numbers one file's added lines in the new file", () => {
    const diff = [
      "diff --git a/other.md b/other.md",
      "--- a/other.md",
      "+++ b/other.md",
      "@@ -1 +1 @@",
      "-a",
      "+b",
      "diff --git a/cards/drafts.md b/cards/drafts.md",
      "--- a/cards/drafts.md",
      "+++ b/cards/drafts.md",
      "@@ -3,3 +3,3 @@ heading",
      " keep",
      "-Thank you for the book.",
      "+Thank you for the stories.",
      " Love, Sam",
    ].join("\n");
    const change = patchAddedLines(diff, "cards/drafts.md");
    expect([...(change?.lines ?? [])]).toEqual([4]);
    expect(change?.texts).toEqual(["Thank you for the stories."]);
    expect(patchAddedLines(diff, "missing.md")).toBeNull();
  });
});

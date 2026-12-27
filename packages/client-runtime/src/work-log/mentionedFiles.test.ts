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

  it("lists files and web pages the agent's replies link to, also files outside the workspace", () => {
    const files = threadMentionedFiles(
      [
        {
          item: {
            type: "assistant_message",
            updatedAt: at(5),
            text: "See [Ch 01](G:\\Drive\\Story\\Chapters\\Chapter 01.md), [notes](notes.md:4) and [site](https://example.com).",
          },
        },
        {
          item: {
            type: "assistant_message",
            updatedAt: at(6),
            text: "Clip: <C:\\Projects\\Game\\clip.mp4> (from https://store.example.com/app/1/Game_(2024)/). Run `curl https://skip.example.com`.",
          },
        },
      ],
      "G:\\Drive\\Story",
    );
    expect(files.map((file) => [file.path, file.url !== undefined])).toEqual([
      ["https://store.example.com/app/1/Game_(2024)/", true],
      ["C:/Projects/Game/clip.mp4", false],
      ["https://example.com", true],
      ["notes.md", false],
      ["Chapters/Chapter 01.md", false],
    ]);
  });
});

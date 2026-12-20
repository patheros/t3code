export interface FileLastChange {
  /** 1-based lines of the file that the change added or rewrote. */
  readonly lines: ReadonlySet<number>;
  readonly texts: ReadonlyArray<string>;
}

/** Lines one file's section of a unified diff adds, numbered in the new file. */
export function patchAddedLines(diff: string, path: string): FileLastChange | null {
  const lines = new Set<number>();
  const texts: string[] = [];
  let inFile = false;
  let found = false;
  let newLine = 0;
  for (const line of diff.split("\n")) {
    if (line.startsWith("diff --git ")) {
      inFile = false;
      continue;
    }
    if (line.startsWith("+++ ")) {
      const target = line.slice(4).replace(/^b\//, "").trimEnd();
      inFile = target === path;
      found ||= inFile;
      continue;
    }
    if (!inFile || line.startsWith("--- ")) continue;
    const hunk = /^@@ -\d+(?:,\d+)? \+(\d+)/.exec(line);
    if (hunk) {
      newLine = Number(hunk[1]);
      continue;
    }
    if (line.startsWith("+")) {
      lines.add(newLine);
      texts.push(line.slice(1));
      newLine += 1;
    } else if (line.startsWith(" ")) {
      newLine += 1;
    }
  }
  return found ? { lines, texts } : null;
}

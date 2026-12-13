import { describe, expect, it } from "vite-plus/test";

import {
  isThreadInActivityWindow,
  type ThreadActivityWindowInput,
} from "./threadActivityWindow.ts";

const nowMs = Date.parse("2026-03-09T12:00:00.000Z");

function makeThread(overrides: Partial<ThreadActivityWindowInput> = {}): ThreadActivityWindowInput {
  return {
    hasPendingApprovals: false,
    hasPendingUserInput: false,
    pendingSubagentRequest: null,
    runtime: null,
    connectionPhase: "connected",
    remoteWorking: false,
    latestRun: null,
    latestUserMessageAt: "2026-03-07T12:00:00.000Z",
    updatedAt: "2026-03-07T12:00:00.000Z",
    pinnedAt: null,
    ...overrides,
  };
}

describe("isThreadInActivityWindow", () => {
  it("hides a thread idle longer than the window but keeps pinned and waiting-on-you ones", () => {
    const window = { nowMs, withinHours: 24 };
    expect(isThreadInActivityWindow(makeThread(), window)).toBe(false);
    expect(
      isThreadInActivityWindow(
        makeThread({ latestUserMessageAt: "2026-03-09T02:00:00.000Z" }),
        window,
      ),
    ).toBe(true);
    expect(
      isThreadInActivityWindow(makeThread({ pinnedAt: "2026-03-01T00:00:00.000Z" }), window),
    ).toBe(true);
    expect(isThreadInActivityWindow(makeThread({ hasPendingApprovals: true }), window)).toBe(true);
    expect(isThreadInActivityWindow(makeThread({ hasPendingUserInput: true }), window)).toBe(true);
  });
});

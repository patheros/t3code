import { describe, expect, it } from "vite-plus/test";

import { toggleProjectFilterKey } from "./home-list-project-filter";

const all = ["a", "b", "c"];

describe("toggleProjectFilterKey", () => {
  it("unpicks one project from all, keeps list order, and returns to all once every project is picked", () => {
    const withoutB = toggleProjectFilterKey(null, "b", all);
    expect(withoutB).toEqual(["a", "c"]);
    expect(toggleProjectFilterKey(withoutB, "b", all)).toBeNull();
  });

  it("keeps the last picked project", () => {
    expect(toggleProjectFilterKey(["a"], "a", all)).toEqual(["a"]);
  });
});

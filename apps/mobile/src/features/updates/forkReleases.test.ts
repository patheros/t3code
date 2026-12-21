import { describe, expect, it } from "vite-plus/test";

import { newestForkRelease } from "./forkReleases";

const apk = (code: number) => ({
  name: "T3-Code-Fork.apk",
  browser_download_url: `https://example.test/${code}.apk`,
});

describe("newestForkRelease", () => {
  it("picks the newest published android release with an APK above the installed build", () => {
    const releases = [
      { tag_name: "desktop-latest", prerelease: true, assets: [apk(999)] },
      { tag_name: "android-300", draft: true, assets: [apk(300)] },
      { tag_name: "android-250", assets: [{ name: "notes.txt", browser_download_url: "x" }] },
      { tag_name: "android-200", assets: [apk(200)] },
      { tag_name: "android-150", assets: [apk(150)] },
    ];
    expect(newestForkRelease(releases, 100)).toEqual({
      versionCode: 200,
      apkUrl: "https://example.test/200.apk",
    });
    expect(newestForkRelease(releases, 200)).toBeNull();
  });
});

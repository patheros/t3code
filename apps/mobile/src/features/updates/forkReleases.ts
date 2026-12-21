export interface ForkRelease {
  readonly versionCode: number;
  readonly apkUrl: string;
}

interface GitHubRelease {
  readonly tag_name?: unknown;
  readonly draft?: unknown;
  readonly prerelease?: unknown;
  readonly assets?: ReadonlyArray<{
    readonly name?: unknown;
    readonly browser_download_url?: unknown;
  }>;
}

const RELEASE_TAG = /^android-(\d+)$/;
/** The newest published `android-<versionCode>` release with an APK, if newer than installed. */
export function newestForkRelease(
  releases: ReadonlyArray<GitHubRelease>,
  installed: number,
): ForkRelease | null {
  let newest: ForkRelease | null = null;
  for (const release of releases) {
    if (release.draft === true || release.prerelease === true) continue;
    const match = typeof release.tag_name === "string" ? RELEASE_TAG.exec(release.tag_name) : null;
    if (!match) continue;
    const versionCode = Number(match[1]);
    if (versionCode <= installed || (newest && versionCode <= newest.versionCode)) continue;
    const apk = release.assets?.find(
      (asset) => typeof asset.name === "string" && asset.name.endsWith(".apk"),
    );
    if (typeof apk?.browser_download_url !== "string") continue;
    newest = { versionCode, apkUrl: apk.browser_download_url };
  }
  return newest;
}

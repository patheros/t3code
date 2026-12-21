import * as Application from "expo-application";
import Constants from "expo-constants";
import { File, Paths } from "expo-file-system";
import { getContentUriAsync } from "expo-file-system/legacy";
import { msg } from "gt-react-native";
import { Platform } from "react-native";

import { m } from "../../i18n/messages";
import { type ForkRelease, newestForkRelease } from "./forkReleases";

const FLAG_GRANT_READ_URI_PERMISSION = 1;

/** The GitHub repo fork builds update from; null on store builds and iOS. */
export function forkReleasesRepo(): string | null {
  if (Platform.OS !== "android") return null;
  const repo: unknown = Constants.expoConfig?.extra?.forkReleasesRepo;
  return typeof repo === "string" && repo.length > 0 ? repo : null;
}

export function installedVersionCode(): number {
  return Number(Application.nativeBuildVersion ?? 0) || 0;
}

export async function findForkUpdate(repo: string): Promise<ForkRelease | null> {
  const response = await fetch(`https://api.github.com/repos/${repo}/releases?per_page=30`, {
    headers: { Accept: "application/vnd.github+json" },
  });
  if (!response.ok) throw new Error(`GitHub answered ${response.status}`);
  const releases: unknown = await response.json();
  return Array.isArray(releases) ? newestForkRelease(releases, installedVersionCode()) : null;
}

/** Downloads the APK and hands it to Android's package installer. */
export async function installForkUpdate(release: ForkRelease): Promise<void> {
  const file = new File(Paths.cache, `T3-Code-Fork-${release.versionCode}.apk`);
  await File.downloadFileAsync(release.apkUrl, file, { idempotent: true });
  const contentUri = await getContentUriAsync(file.uri);
  const IntentLauncher = await import("expo-intent-launcher");
  void IntentLauncher.startActivityAsync("android.intent.action.VIEW", {
    data: contentUri,
    type: "application/vnd.android.package-archive",
    flags: FLAG_GRANT_READ_URI_PERMISSION,
  });
}

export async function confirmForkInstall(): Promise<boolean> {
  const Dialog = await import("../../components/ui/Dialog");
  return new Promise<boolean>((resolve) => {
    Dialog.alert(
      m(msg("Update available")),
      m(msg("A new T3 Code Fork build is on GitHub. Download and install it now?")),
      [
        { onPress: () => resolve(false), style: "cancel", text: m(msg("Later")) },
        { onPress: () => resolve(true), text: m(msg("Install")) },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    );
  });
}

/** Asks once per launch when a newer fork build is published. Failures stay quiet. */
export function installForkUpdateChecks(): () => void {
  const repo = forkReleasesRepo();
  if (!repo) return () => undefined;
  void (async () => {
    try {
      const release = await findForkUpdate(repo);
      if (release && (await confirmForkInstall())) await installForkUpdate(release);
    } catch {
      // Offline or rate limited; Settings → About checks again on demand.
    }
  })();
  return () => undefined;
}

import { LegendList } from "@legendapp/list/react-native";
import {
  threadMentionedFiles,
  webLinkLabel,
  type ThreadMentionedFile,
} from "@t3tools/client-runtime/work-log/mentioned-files";
import { fileDisplayName } from "@t3tools/shared/path";
import { useAtomValue } from "@effect/atom-react";
import { useGT } from "gt-react-native";
import type { ReactNode } from "react";
import { Platform, Pressable, View } from "react-native";

import { PierreEntryIcon } from "../../components/PierreEntryIcon";
import { RelativeTime } from "../../components/RelativeTime";
import { SymbolView } from "../../components/ui/AppSymbol";
import { AppText as Text } from "../../components/ui/AppText";
import { SegmentedControl } from "../../components/ui/SegmentedControl";
import { useContentBottomInset, useContentTopInset } from "../../components/ui/useBarInset";
import { cn } from "../../lib/cn";
import { tryOpenWebLink } from "../../lib/openExternalUrl";
import { NativeScrollView } from "../../native/NativeScrollViewMarker";
import { fileListTabAtom, saveMobilePreferences } from "../../state/preferences";
import { useAtomCommand } from "../../state/use-atom-command";
import { useSelectedThreadVisibleTurnItems } from "../../state/use-thread-detail";

export function useFileListTab() {
  const tab = useAtomValue(fileListTabAtom);
  const savePreferences = useAtomCommand(saveMobilePreferences, { reportFailure: false });
  return [tab, (next: "recent" | "all") => void savePreferences({ fileListTab: next })] as const;
}

export function FileListTabs(props: {
  readonly tab: "recent" | "all";
  readonly onSelect: (tab: "recent" | "all") => void;
}) {
  const gt = useGT();
  return (
    <View className="px-4 pb-1 pt-2">
      <SegmentedControl
        role="tab"
        size="compact"
        options={[
          { value: "recent", label: gt`Recent` },
          { value: "all", label: gt`All files` },
        ]}
        selected={props.tab}
        onSelect={props.onSelect}
      />
    </View>
  );
}

function RecentFileRow(props: {
  readonly file: ThreadMentionedFile;
  readonly onPress: () => void;
}) {
  const gt = useGT();
  const web = props.file.url === undefined ? null : webLinkLabel(props.file.url);
  const name = web?.name ?? fileDisplayName(props.file.path);
  const folder =
    web?.host ?? props.file.path.slice(0, props.file.path.length - name.length).replace(/\/$/, "");
  return (
    <Pressable
      accessibilityRole={web ? "link" : "button"}
      accessibilityLabel={
        props.file.changed ? `${props.file.path}, ${gt`Changed in this chat`}` : props.file.path
      }
      onPress={props.onPress}
      className="mx-2 min-h-[46px] flex-row items-center gap-2 rounded-[12px] px-2 active:bg-subtle android:min-h-[48px]"
    >
      <View
        className={cn(
          "size-1.5 rounded-full",
          props.file.changed ? "bg-warning" : "bg-transparent",
        )}
      />
      {web ? (
        <SymbolView
          name="globe"
          size={15}
          tintColorClassName="accent-icon-muted"
          type="monochrome"
        />
      ) : (
        <PierreEntryIcon path={props.file.path} kind="file" size={17} />
      )}
      <View className="min-w-0 flex-1">
        <Text className="text-sm font-t3-medium text-foreground-secondary" numberOfLines={1}>
          {name}
        </Text>
        {folder ? (
          <Text className="text-xs text-foreground-muted" numberOfLines={1}>
            {folder}
          </Text>
        ) : null}
      </View>
      {props.file.lastAt ? (
        <Text className="text-xs text-foreground-muted">
          <RelativeTime timestamp={props.file.lastAt} />
        </Text>
      ) : null}
    </Pressable>
  );
}

/** Files the agent read, changed or linked to in the selected thread, and web pages it linked to, newest first. */
export function RecentFilesList(props: {
  readonly cwd: string;
  readonly header: ReactNode;
  readonly onSelectFile: (path: string) => void;
}) {
  const gt = useGT();
  const headerInset = useContentTopInset();
  const bottomInset = useContentBottomInset();
  const items = useSelectedThreadVisibleTurnItems();
  const files = threadMentionedFiles(items, props.cwd);
  return (
    <LegendList
      renderScrollComponent={NativeScrollView}
      nestedScrollEnabled={false}
      contentInset={{ top: headerInset, bottom: bottomInset }}
      alwaysBounceVertical
      className="flex-1"
      data={files}
      keyExtractor={(file) => file.path}
      contentInsetAdjustmentBehavior="never"
      automaticallyAdjustsScrollIndicatorInsets
      estimatedItemSize={Platform.OS === "android" ? 48 : 46}
      contentContainerStyle={{ paddingTop: 8, paddingBottom: 8 }}
      renderItem={({ item }) => (
        <RecentFileRow
          file={item}
          onPress={() =>
            item.url === undefined ? props.onSelectFile(item.path) : void tryOpenWebLink(item.url)
          }
        />
      )}
      ListHeaderComponent={<>{props.header}</>}
      ListEmptyComponent={
        <Text className="mx-4 my-4 text-sm text-foreground-muted">
          {gt`Files the agent reads or changes in this chat show here.`}
        </Text>
      }
    />
  );
}

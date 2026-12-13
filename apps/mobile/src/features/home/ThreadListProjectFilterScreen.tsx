import { LegendList } from "@legendapp/list/react-native";
import type { StaticScreenProps } from "@react-navigation/native";
import { useGT } from "gt-react-native";
import { useState } from "react";
import { Platform, Pressable, View } from "react-native";

import { SymbolView } from "../../components/ui/AppSymbol";
import { AppText as Text } from "../../components/ui/AppText";
import { NavigationRow } from "../../components/ui/NavigationRow";
import { NativeScrollView } from "../../native/NativeScrollViewMarker";
import { PullRequestSearchSheet } from "../pull-requests/PullRequestSearchSheet";
import { useHomeListProjectSelection } from "./home-list-options";
import { isProjectFilterKeySelected, toggleProjectFilterKey } from "./home-list-project-filter";

export type ThreadListProjectFilterParams = {
  /** The filter's project choices, in the list's order. */
  readonly projects: ReadonlyArray<{ readonly key: string; readonly label: string }>;
};

const ALL_ROW_KEY = "\u0000all";

export function ThreadListProjectFilterScreen({
  route,
}: StaticScreenProps<ThreadListProjectFilterParams>) {
  const gt = useGT();
  const { selectedProjectKeys, setSelectedProjectKeys } = useHomeListProjectSelection();
  const [query, setQuery] = useState("");
  const allKeys = route.params.projects.map((project) => project.key);
  const normalizedQuery = query.trim().toLocaleLowerCase();
  const rows = [
    ...(normalizedQuery === "" ? [{ key: ALL_ROW_KEY, label: gt`All projects` }] : []),
    ...route.params.projects.filter((project) =>
      project.label.toLocaleLowerCase().includes(normalizedQuery),
    ),
  ];
  const checkmark = (selected: boolean) =>
    selected ? <SymbolView name="checkmark" size={20} tintColorClassName="accent-focus" /> : null;
  return (
    <PullRequestSearchSheet
      title={gt({ context: "thread list project filter sheet title" })`Projects`}
      placeholder={gt`Search projects`}
      closeAccessibilityLabel={gt`Close project filter`}
      clearAccessibilityLabel={gt`Clear project search`}
      query={query}
      onQueryChange={setQuery}
    >
      {({ paddingBottom }) => (
        <LegendList
          renderScrollComponent={NativeScrollView}
          data={rows}
          keyExtractor={(row) => row.key}
          extraData={selectedProjectKeys}
          estimatedItemSize={56}
          className="flex-1"
          contentInsetAdjustmentBehavior="automatic"
          automaticallyAdjustKeyboardInsets={Platform.OS === "ios"}
          keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 16, paddingBottom }}
          renderItem={({ item, index }) => {
            const isAll = item.key === ALL_ROW_KEY;
            const selected = isAll
              ? selectedProjectKeys === null
              : isProjectFilterKeySelected(selectedProjectKeys, item.key);
            return (
              <NavigationRow
                className={
                  index === rows.length - 1
                    ? "bg-grouped-card"
                    : "border-b border-border-subtle bg-grouped-card"
                }
                title={item.label}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: selected }}
                onPress={() =>
                  setSelectedProjectKeys(
                    isAll ? null : toggleProjectFilterKey(selectedProjectKeys, item.key, allKeys),
                  )
                }
                trailing={
                  <View className="flex-row items-center gap-3">
                    {isAll ? null : (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={gt`Show only ${{ project: item.label }}`}
                        hitSlop={8}
                        onPress={() => setSelectedProjectKeys([item.key])}
                      >
                        <Text className="text-sm font-t3-medium text-foreground-muted">
                          {gt({ context: "show only this project" })`Only`}
                        </Text>
                      </Pressable>
                    )}
                    <View className="w-5">{checkmark(selected)}</View>
                  </View>
                }
              />
            );
          }}
        />
      )}
    </PullRequestSearchSheet>
  );
}

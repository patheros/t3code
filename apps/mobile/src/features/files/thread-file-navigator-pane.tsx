import { resolveFilesystemReadAccess } from "@t3tools/client-runtime/state/filesystem";
import { environmentSession } from "../../state/session";
import type { EnvironmentId } from "@t3tools/contracts";
import { AppBar } from "../../components/ui/AppBar";
import { ScreenContent } from "../../components/ui/ScreenContent";
import { useGT, useMessages } from "gt-react-native";
import { useState } from "react";
import { SheetPane } from "../../components/ui/SheetPane";

import { useEnvironmentQuery } from "../../state/query";
import { useEnvironmentPresentation } from "../../state/presentation";
import { useAppearancePreferences } from "../settings/appearance/AppearancePreferencesProvider";
import { FileTreeBrowser } from "./FileTreeBrowser";
import { FileListTabs, RecentFilesList, useFileListTab } from "./RecentFilesList";
import { useFileTreeEntries } from "./useFileTreeEntries";
import { preloadWorkspaceFileContents } from "./preload-workspace-file";

export function ThreadFileNavigatorPane(props: {
  readonly cwd: string;
  readonly environmentId: EnvironmentId;
  readonly projectName: string;
  readonly selectedPath: string | null;
  readonly onSelectFile: (path: string) => void;
}) {
  const gt = useGT();
  const workspaceKey = JSON.stringify([props.environmentId, props.cwd]);
  // The pane stays mounted across thread switches; a query only filters the workspace it was typed in.
  const [search, setSearch] = useState({ workspaceKey, query: "" });
  const searchQuery = search.workspaceKey === workspaceKey ? search.query : "";
  const setSearchQuery = (query: string) => setSearch({ workspaceKey, query });
  const [fileListTab, setFileListTab] = useFileListTab();
  const { themeAppearance: highlightTheme } = useAppearancePreferences();
  const messages = useMessages();
  const fileAccessSession = useEnvironmentQuery(
    environmentSession.sessionStateAtom(props.environmentId),
  );
  const fileEnvironment = useEnvironmentPresentation(props.environmentId);
  const fileAccess = resolveFilesystemReadAccess(
    {
      isCatalogReady: fileEnvironment.isReady,
      connection: fileEnvironment.presentation?.connection ?? null,
      session: fileAccessSession.data,
      sessionError: fileAccessSession.error,
    },
    messages,
  );
  const { canReadFiles } = fileAccess;
  const entriesQuery = useFileTreeEntries({
    environmentId: props.environmentId,
    cwd: canReadFiles ? props.cwd : null,
    searchQuery,
  });
  const handlePreviewFile = (relativePath: string) => {
    preloadWorkspaceFileContents({
      cwd: props.cwd,
      environmentId: props.environmentId,
      relativePath,
      theme: highlightTheme,
    });
  };
  const tabs =
    searchQuery === "" ? <FileListTabs tab={fileListTab} onSelect={setFileListTab} /> : null;
  const fileTree =
    tabs && fileListTab === "recent" ? (
      <RecentFilesList cwd={props.cwd} header={tabs} onSelectFile={props.onSelectFile} />
    ) : (
      <FileTreeBrowser
        {...(tabs ? { listHeader: tabs } : {})}
        key={workspaceKey}
        scrollMemoryKey={workspaceKey}
        revealSelection={entriesQuery.revealSelection}
        expandedPaths={entriesQuery.expandedPaths}
        setExpandedPaths={entriesQuery.setExpandedPaths}
        entries={entriesQuery.entries}
        loadingDirectories={entriesQuery.loadingDirectories}
        onLoadDirectory={entriesQuery.loadDirectory}
        error={
          canReadFiles
            ? entriesQuery.error
            : fileAccess.isPending
              ? null
              : (fileAccess.error ?? gt`This connection cannot read host files.`)
        }
        isPending={fileAccess.isPending || entriesQuery.isPending}
        isRefreshing={entriesQuery.isRefreshing}
        searchQuery={searchQuery}
        searchResultPaths={entriesQuery.searchResultPaths}
        searchTruncated={entriesQuery.searchTruncated}
        selectedPath={props.selectedPath ?? entriesQuery.selectedPath}
        onPreviewFile={handlePreviewFile}
        onRefresh={entriesQuery.refresh}
        onSelectFile={(path) => {
          entriesQuery.selectPath(path);
          props.onSelectFile(path);
        }}
      />
    );

  return (
    <SheetPane>
      <AppBar
        title={gt({ context: "screen title, workspace files" })`Files`}
        subtitle={props.projectName}
        search={{
          value: searchQuery,
          onChangeText: setSearchQuery,
          placeholder: gt`Search files`,
        }}
        refresh={{ accessibilityLabel: gt`Refresh files`, onPress: entriesQuery.refresh }}
      />
      <ScreenContent insetHorizontal>{fileTree}</ScreenContent>
    </SheetPane>
  );
}

import { executeAtomQuery, settlePromise } from "@t3tools/client-runtime/state/runtime";
import {
  needsWorkspaceBasenameLookup,
  pickWorkspaceBasenameMatch,
  WORKSPACE_BASENAME_LOOKUP_LIMIT,
} from "@t3tools/client-runtime/workspace-basename-lookup";
import { appAtomRegistry } from "../../state/atom-registry";
import { projectEnvironment } from "../../state/projects";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { resolveMobileMarkdownMediaSource } from "../../lib/markdownMediaSource";
import { getBrowseDirectoryPath } from "@t3tools/client-runtime/state/projects";
import { maskMarkdownFrontmatter } from "@t3tools/shared/markdownFrontmatter";
import { useGT } from "gt-react-native";
import { useEffect, useRef, useState } from "react";
import { StackActions, useNavigation } from "@react-navigation/native";
import { View, type ViewInstance } from "react-native";
import { LegendList, type LegendListRef } from "@legendapp/list/react-native";
import {
  LARGE_MARKDOWN_CHUNK_MAX_CHARS,
  splitMarkdown,
  withMarkdownDefinitions,
} from "@t3tools/shared/markdownChunks";
import { NativeScrollView } from "../../native/NativeScrollViewMarker";
import { RefreshControl } from "../../components/ui/RefreshControl";

import { tryOpenWebLink } from "../../lib/openExternalUrl";
import { resolveNativeMarkdownTypography } from "../../lib/appearancePreferences";
import { useUniwindTheme } from "../../lib/useUniwindTheme";
import {
  ThreadMarkdownImage,
  ThreadMarkdownImageView,
  ThreadMarkdownImageUnavailable,
} from "../threads/ThreadMarkdownImage";
import { ThreadMarkdownVideo } from "../threads/ThreadMarkdownVideo";
import { markdownFileEmbedLabel, resolveMarkdownMediaPreview } from "../../lib/markdownMedia";
import {
  normalizeNativeMarkdownUrl,
  resolveMarkdownLinkPresentation,
} from "../../lib/markdownLinks";
import { AppText as Text } from "../../components/ui/AppText";
import { VideoPreviewModal, type VideoPreviewSource } from "../../components/ui/VideoPreviewModal";
import { FilePreviewModal, type FilePreviewSource } from "../../components/ui/FilePreviewModal";
import { useMarkdownImageSource } from "../../native/useMarkdownImageSource";
import { useAppearancePreferences } from "../settings/appearance/AppearancePreferencesProvider";
import {
  SelectableMarkdownText,
  type MarkdownImageRenderer,
  type NativeMarkdownTextStyle,
} from "../../native/SelectableMarkdownText";
import {
  fileRoutePathSegments,
  resolveMarkdownFileLinkPath,
  resolveWorkspaceFilePath,
} from "./filePath";
import { SourceFileSurface } from "./SourceFileSurface";
import { ReadAloudMarkdownText } from "../read-aloud/ReadAloudMarkdownText";
import {
  markReadAloudUserScroll,
  readAloudFeedScrolled,
  registerReadAloudFeed,
} from "../read-aloud/readAloudFollow";

interface MarkdownPreviewStyles {
  readonly nativeTextStyle: NativeMarkdownTextStyle;
}

export function useMarkdownPreviewStyles(): MarkdownPreviewStyles {
  const { appearance, fontFamilies, monoFontFamily } = useAppearancePreferences();
  const nativeMarkdownTypography = resolveNativeMarkdownTypography(appearance.baseFontSize);
  const theme = useUniwindTheme();
  const body = theme["--color-md-body"];
  const strong = theme["--color-md-strong"];
  const link = theme["--color-md-link"];
  const blockquoteBorder = theme["--color-md-blockquote-border"];
  const codeBackground = theme["--color-md-code-bg"];
  const codeText = theme["--color-md-code-text"];
  const horizontalRule = theme["--color-md-hr"];
  const regularFontFamily = fontFamilies.regular;
  const boldFontFamily = fontFamilies.bold;

  return {
    nativeTextStyle: {
      color: body,
      strongColor: strong,
      mutedColor: body,
      linkColor: link,
      inlineCodeColor: codeText,
      codeColor: codeText,
      codeBackgroundColor: codeBackground,
      codeBlockBackgroundColor: codeBackground,
      fileTextColor: codeText,
      quoteMarkerColor: blockquoteBorder,
      dividerColor: horizontalRule,
      fontSize: nativeMarkdownTypography.fontSize,
      lineHeight: nativeMarkdownTypography.lineHeight,
      headingFontSizes: nativeMarkdownTypography.headingFontSizes,
      fontFamily: regularFontFamily,
      headingFontFamily: boldFontFamily,
      boldFontFamily,
      monoFontFamily,
    },
  };
}

export function FileMarkdownPreview(props: {
  readonly cwd: string;
  readonly captured?: boolean;
  readonly environmentId: EnvironmentId;
  readonly markdown: string;
  readonly relativePath: string;
  readonly threadId: ThreadId | null;
  readonly onRefresh?: () => Promise<void> | void;
  /** The id the file is read aloud under; its pieces highlight and read on as one text. */
  readonly readAloudId?: string | undefined;
  readonly onCiteText?: ((text: string) => void) | undefined;
}) {
  const navigation = useNavigation();
  const gt = useGT();
  const [isPullRefreshing, setIsPullRefreshing] = useState(false);
  const [expandedFile, setExpandedFile] = useState<FilePreviewSource | null>(null);
  const [expandedVideo, setExpandedVideo] = useState<VideoPreviewSource | null>(null);
  const handlePullToRefresh = async () => {
    if (!props.onRefresh) {
      return;
    }
    setIsPullRefreshing(true);
    // RefreshControl only needs the spinner cleared; the caller surfaces its own errors.
    await settlePromise(async () => props.onRefresh?.());
    setIsPullRefreshing(false);
  };
  const markdownDirectory = getBrowseDirectoryPath(
    resolveWorkspaceFilePath(props.cwd, props.relativePath),
  );
  const renderImage: MarkdownImageRenderer = (image) => {
    const media = resolveMobileMarkdownMediaSource(image.href, {
      threadId: props.threadId ?? undefined,
      workspaceRoot: markdownDirectory,
      imageEmbed: true,
    });
    const preview = resolveMarkdownMediaPreview(image.href, {
      environmentId: props.environmentId,
      threadId: props.threadId ?? undefined,
      workspaceRoot: markdownDirectory,
      captured: props.captured,
      imageEmbed: true,
    });
    const fileLink = resolveMarkdownLinkPresentation(image.href);
    if (
      (preview && preview.kind !== "image" && preview.kind !== "video") ||
      (!props.captured && fileLink.kind === "file" && fileLink.line !== undefined)
    ) {
      const name =
        preview?.source.name ?? (fileLink.kind === "file" ? fileLink.label : gt`Open file`);
      return (
        <Text
          accessibilityRole="link"
          accessibilityLabel={gt`Open ${{ name }}`}
          onPress={() => openMedia(image.href, true)}
          style={{ color: styles.nativeTextStyle.linkColor }}
        >
          {name}
        </Text>
      );
    }
    if (media?.access === "direct") {
      if (media.kind === "video") {
        return (
          <ThreadMarkdownVideo
            source={{
              type: "media",
              name: media.name,
              mimeType: media.mimeType,
              uri: normalizeNativeMarkdownUrl(media.uri),
              actionsSource: preview?.source.actionsSource,
            }}
            thumbnailVisible
          />
        );
      }
      return (
        <ThreadMarkdownImageView
          uri={normalizeNativeMarkdownUrl(media.uri)}
          sourceKey={media.uri}
          unavailable={false}
          alt={image.alt}
          format={media.mimeType === "image/svg+xml" ? "svg" : undefined}
          actionsSource={preview?.source.actionsSource}
          onPressPreview={setExpandedFile}
        />
      );
    }
    if (props.captured || media === null || media.access === "unavailable") {
      return <ThreadMarkdownImageUnavailable alt={image.alt} />;
    }
    if (media.kind === "video") {
      return preview?.kind === "video" ? (
        <ThreadMarkdownVideo source={preview.source} thumbnailVisible />
      ) : (
        <ThreadMarkdownImageUnavailable alt={image.alt} />
      );
    }
    return (
      <ThreadMarkdownImage
        environmentId={props.environmentId}
        resource={media.resource}
        alt={image.alt}
        srcFragment={media.srcFragment}
        actionsSource={preview?.source.actionsSource}
        onPressPreview={setExpandedFile}
      />
    );
  };
  const styles = useMarkdownPreviewStyles();
  const resolveImageSource = useMarkdownImageSource({
    environmentId: props.environmentId,
    threadId: props.threadId,
    workspaceRoot: markdownDirectory,
    captured: props.captured,
  });
  // A bare name, as Obsidian's `[[Note]]` writes it, opens the note beside this file, else the
  // one file of that name elsewhere in the project.
  const findNoteByName = async (name: string, beside: string) => {
    const result = await executeAtomQuery(
      appAtomRegistry,
      projectEnvironment.searchEntries({
        environmentId: props.environmentId,
        input: {
          cwd: props.cwd,
          query: name,
          kind: "file",
          limit: WORKSPACE_BASENAME_LOOKUP_LIMIT,
        },
      }),
      { reportFailure: false, reportDefect: false },
    );
    if (result._tag !== "Success") return beside;
    const entries = result.value.entries;
    const slashes = (path: string) => path.replaceAll("\\", "/");
    if (
      entries.some(
        (entry) => slashes(resolveWorkspaceFilePath(props.cwd, entry.path)) === slashes(beside),
      )
    ) {
      return beside;
    }
    const match = pickWorkspaceBasenameMatch(name, entries);
    return match === null ? beside : resolveWorkspaceFilePath(props.cwd, match);
  };
  const openMedia = (href: string, imageEmbed = false) => {
    const media = resolveMarkdownMediaPreview(href, {
      environmentId: props.environmentId,
      threadId: props.threadId ?? undefined,
      workspaceRoot: markdownDirectory,
      captured: props.captured,
      imageEmbed,
    });
    if (!media || media.kind === "file") {
      const fileLink = resolveMarkdownLinkPresentation(href);
      if (props.captured || fileLink.kind !== "file") return false;
      const target = resolveMarkdownFileLinkPath(props.cwd, markdownDirectory, fileLink.path);
      if (target === null) return false;
      const openAt = (path: string) => {
        const params = {
          environmentId: String(props.environmentId),
          path: fileRoutePathSegments(path),
          ...(fileLink.line ? { line: String(fileLink.line) } : {}),
        };
        if (props.threadId) {
          navigation.navigate("ThreadFile", { ...params, threadId: String(props.threadId) });
        } else {
          navigation.dispatch(StackActions.push("NewTaskFile", { ...params, cwd: props.cwd }));
        }
      };
      if (needsWorkspaceBasenameLookup(fileLink.path)) {
        void findNoteByName(fileLink.path, target).then(openAt);
      } else {
        openAt(target);
      }
      return true;
    }
    if (media.kind === "video") setExpandedVideo(media.source);
    else setExpandedFile(media.source);
    return true;
  };
  const onImagePress = (href: string) => {
    openMedia(href, true);
  };
  const onLinkPress = (href: string) => {
    if (!openMedia(href)) void tryOpenWebLink(href, "markdown-link");
  };

  const refreshControl = props.onRefresh ? (
    <RefreshControl refreshing={isPullRefreshing} onRefresh={() => void handlePullToRefresh()} />
  ) : undefined;
  const listRef = useRef<LegendListRef>(null);
  const viewportRef = useRef<ViewInstance>(null);
  const { readAloudId } = props;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- registers this list so read aloud can scroll the word it reads into view
  useEffect(() => {
    if (!readAloudId) return;
    return registerReadAloudFeed({
      measure: (callback) =>
        viewportRef.current?.measureInWindow((_x, top, _width, height) =>
          callback({ top, height }),
        ),
      offset: () => listRef.current?.getState().scroll ?? 0,
      scrollBy: (delta) => {
        const list = listRef.current;
        if (list)
          void list.scrollToOffset({
            offset: Math.max(0, list.getState().scroll + delta),
            animated: true,
          });
      },
    });
  }, [readAloudId]);
  const renderMarkdown = (
    markdown: string,
    piece?: { readonly offset: number; readonly document: string },
  ) => {
    const textProps = {
      markdown,
      fileEmbedLabel: (href: string) =>
        markdownFileEmbedLabel(
          href,
          {
            environmentId: props.environmentId,
            threadId: props.threadId ?? undefined,
            workspaceRoot: markdownDirectory,
            captured: props.captured,
          },
          false,
        ),
      onLinkPress,
      renderImage,
      resolveImageSource,
      onImagePress,
      onCiteText: props.onCiteText,
      textStyle: styles.nativeTextStyle,
    };
    return readAloudId && piece ? (
      <ReadAloudMarkdownText
        {...textProps}
        readAloud={{ id: readAloudId, markdown, readable: true, piece }}
      />
    ) : (
      <SelectableMarkdownText {...textProps} />
    );
  };
  const modals = (
    <>
      <FilePreviewModal source={expandedFile} onRequestClose={() => setExpandedFile(null)} />
      <VideoPreviewModal source={expandedVideo} onRequestClose={() => setExpandedVideo(null)} />
    </>
  );
  const markdown = maskMarkdownFrontmatter(props.markdown);

  // Only chunks near the viewport mount, so only they pay for the JS rewrites and native parse.
  const { chunks, definitions } = splitMarkdown(markdown);
  // Where each piece starts in the text read aloud; shared definitions go before each piece.
  const pieceOffsets: number[] = [];
  let pieceStart = 0;
  for (const chunk of chunks) {
    pieceOffsets.push(pieceStart - (definitions ? definitions.length + 2 : 0));
    pieceStart += chunk.text.length + (chunk.separator ?? "\n").length;
  }
  if (chunks.some((chunk) => chunk.text.length > LARGE_MARKDOWN_CHUNK_MAX_CHARS)) {
    return (
      <SourceFileSurface
        contents={props.markdown}
        path={props.relativePath}
        onRefresh={props.onRefresh}
      />
    );
  }
  return (
    <View ref={viewportRef} collapsable={false} className="flex-1 bg-sheet">
      <LegendList
        ref={listRef}
        {...(readAloudId
          ? { onScroll: readAloudFeedScrolled, onScrollBeginDrag: markReadAloudUserScroll }
          : {})}
        renderScrollComponent={NativeScrollView}
        contentInsetAdjustmentBehavior="automatic"
        refreshControl={refreshControl}
        data={chunks}
        keyExtractor={(_chunk, index) => String(index)}
        estimatedItemSize={
          (styles.nativeTextStyle.lineHeight *
            chunks.reduce((lines, chunk) => lines + chunk.lines, 0)) /
          chunks.length
        }
        recycleItems={false}
        contentContainerStyle={{ paddingHorizontal: 18, paddingVertical: 18 }}
        ItemSeparatorComponent={ChunkSeparator}
        renderItem={({ item, index }) => (
          <View className="mx-auto w-full max-w-[760px]">
            {renderMarkdown(withMarkdownDefinitions(item.text, definitions), {
              offset: pieceOffsets[index] ?? 0,
              document: markdown,
            })}
          </View>
        )}
      />
      {modals}
    </View>
  );
}

function ChunkSeparator() {
  return <View className="h-5" />;
}

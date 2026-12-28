import { T, useGT } from "gt-react-native";

import { Button } from "./Button";
import * as Dialog from "./Dialog";
import { createContext, useContext, useEffect, useEffectEvent, useRef, useState } from "react";
import { Modal, Pressable, View } from "react-native";
import ImageViewing from "react-native-image-viewing";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { openAttachmentInViewer } from "../../lib/attachmentDownload";
import { nativeSvgPreviewUri } from "../../lib/svgDataUrl";
import { useRefreshAssetUrl } from "../../state/assets";
import { useMediaActions } from "../../state/mediaActions";
import { useRotationUnlocked } from "../../lib/useRotationUnlocked";
import type {
  FilePreviewImages,
  FilePreviewModalProps,
  FilePreviewViewerProps,
  ResolvedFilePreviewDocument,
} from "./FilePreviewModal.types";
import { FilePreviewSession } from "./FilePreviewSession";
import { ImageFeedbackSheet, type ImageViewport } from "../ImageFeedbackSheet";
import { MediaPreviewHeader } from "../MediaPreviewHeader";
import { SymbolView } from "./AppSymbol";

export type {
  FilePreviewItem,
  FilePreviewSource,
  ResolvedFilePreviewSource,
} from "./FilePreviewModal.types";
import { PdfPreview } from "../PdfPreview";
import { SheetHeader } from "./SheetHeader";
import { AppText as Text } from "./AppText";

function PdfDocumentPreview(props: {
  readonly source: ResolvedFilePreviewDocument;
  readonly onRequestClose: () => void;
  readonly onAttachFile?: FilePreviewViewerProps["onAttachFile"];
}) {
  const gt = useGT();
  const insets = useSafeAreaInsets();
  const media = useMediaActions(props.source.actionsSource, props.onRequestClose, {
    onAttachFile: props.onAttachFile,
  });
  const remote =
    props.source.actionsSource && "resource" in props.source.actionsSource
      ? props.source.actionsSource
      : null;
  const refreshAssetUrl = useRefreshAssetUrl(
    remote?.environmentId ?? null,
    remote?.resource ?? null,
  );
  const save = media.actions.find((action) => action.id === "save");
  const addToChat = media.actions.find((action) => action.id === "add-to-chat");
  return (
    <Modal
      animationType="slide"
      onRequestClose={props.onRequestClose}
      statusBarTranslucent
      navigationBarTranslucent
    >
      <View
        className="flex-1 bg-card"
        style={{ paddingTop: insets.top, paddingBottom: insets.bottom }}
      >
        <SheetHeader
          presentation="inline"
          title={props.source.name ?? gt`PDF`}
          onClose={props.onRequestClose}
          actions={[
            ...(addToChat
              ? [
                  {
                    accessibilityLabel: addToChat.title,
                    icon: "plus.bubble" as const,
                    disabled: addToChat.disabled,
                    onPress: addToChat.run,
                  },
                ]
              : []),
            ...(save
              ? [
                  {
                    accessibilityLabel: gt`Save or share`,
                    icon: "square.and.arrow.up" as const,
                    disabled: save.disabled,
                    loading: media.sharing,
                    onPress: () => void save.run(),
                  },
                ]
              : []),
          ]}
        />
        <PdfPreview
          uri={props.source.uri}
          {...(remote
            ? {
                refreshUri: async () => {
                  const url = await refreshAssetUrl();
                  return url ? url + (props.source.srcFragment ?? "") : null;
                },
              }
            : {})}
        />
      </View>
    </Modal>
  );
}

function DocumentPreview(props: {
  readonly source: ResolvedFilePreviewDocument;
  readonly onRequestClose: () => void;
  readonly onOpenError?: (error: unknown) => void;
}) {
  const gt = useGT();
  const { uri, name } = props.source;
  const onRequestClose = useEffectEvent(props.onRequestClose);
  const onOpenError = useEffectEvent((error: unknown) => {
    if (props.onOpenError) props.onOpenError(error);
    else
      Dialog.alert(
        gt`Could not open document`,
        gt`A compatible viewer must be installed. Check your connection and try again.`,
      );
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- opens the attachment in an external viewer and aborts the open on cleanup
  useEffect(() => {
    const controller = new AbortController();
    const input = {
      uri,
      attachment: {
        name: name ?? "Document",
        mimeType:
          props.source.mimeType ??
          (props.source.kind === "pdf" ? "application/pdf" : "application/octet-stream"),
      },
      signal: controller.signal,
    };
    const opened = openAttachmentInViewer(input);
    void opened
      .catch((error: unknown) => {
        if (!controller.signal.aborted) onOpenError(error);
      })
      .finally(() => {
        if (!controller.signal.aborted) onRequestClose();
      });
    return () => controller.abort();
  }, [uri, name, props.source.mimeType, props.source.kind]);
  return (
    <Modal transparent animationType="fade" onRequestClose={props.onRequestClose}>
      <View className="flex-1 items-center justify-center bg-backdrop p-6">
        <View className="w-full max-w-sm gap-4 rounded-2xl bg-sheet-solid p-6">
          <Text className="font-t3-semibold text-foreground">
            <T>Opening document…</T>
          </Text>
          <Text className="text-foreground-muted" numberOfLines={2}>
            {name ?? gt`Document`}
          </Text>
          <View className="items-end">
            <Button label={gt`Cancel`} tone="text" onPress={props.onRequestClose} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

type ImagePreviewProps = Pick<FilePreviewViewerProps, "onAttachFile" | "onImageNote"> & {
  readonly source: FilePreviewImages;
  readonly onRequestClose: () => void;
};

const ImagePreviewContext = createContext<
  | (ImagePreviewProps & {
      readonly getSaveImageSignal: () => AbortSignal;
      readonly noted: ReadonlySet<number>;
      readonly openFeedback: (index: number) => void;
    })
  | null
>(null);

// Keyed by page so swiping away clears the busy state and aborts pending share preparation.
function ImagePreviewHeader(header: { readonly imageIndex: number }) {
  return <ImagePreviewPageHeader key={header.imageIndex} imageIndex={header.imageIndex} />;
}

function ImagePreviewPageHeader(header: { readonly imageIndex: number }) {
  const props = useContext(ImagePreviewContext)!;
  const source = props.source.images[header.imageIndex];
  const gt = useGT();
  const insets = useSafeAreaInsets();
  const mediaActions = useMediaActions(source?.actionsSource, props.onRequestClose, {
    getSaveImageSignal: props.getSaveImageSignal,
    onAttachFile: props.onAttachFile,
  });
  return (
    <View className="bg-black/70" style={{ paddingTop: insets.top }}>
      <MediaPreviewHeader
        title={source?.name ?? gt`Image`}
        media={mediaActions}
        closeAccessibilityLabel={gt`Close image`}
        onClose={props.onRequestClose}
      />
    </View>
  );
}

function ImagePreviewFooter(footer: { readonly imageIndex: number }) {
  const props = useContext(ImagePreviewContext)!;
  const gt = useGT();
  const insets = useSafeAreaInsets();
  const noted = props.noted.has(footer.imageIndex);
  const count = props.source.images.length;
  return (
    <View
      className="flex-row items-center gap-3 bg-black/70 px-4 pt-2"
      style={{ paddingBottom: insets.bottom + 8 }}
    >
      <Text className="flex-1 text-sm text-white/70">
        {count > 1 ? `${footer.imageIndex + 1} / ${count}` : ""}
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={gt`Comment or draw on this image`}
        disabled={!props.source.images[footer.imageIndex]?.uri}
        onPress={() => props.openFeedback(footer.imageIndex)}
        className="h-11 flex-row items-center gap-2 rounded-full bg-white/15 px-4"
      >
        <SymbolView
          name={noted ? "checkmark.circle.fill" : "text.bubble"}
          size={18}
          tintColor="#ffffff"
          type="monochrome"
        />
        <Text className="font-t3-medium text-white">{noted ? gt`Noted` : gt`Comment`}</Text>
      </Pressable>
    </View>
  );
}

// Images still resolving show the viewer's loading page, and remount by key once their URL arrives.
function imageViewingProps(source: FilePreviewImages) {
  return {
    images: source.images.map(({ uri }) => (uri ? { uri: nativeSvgPreviewUri(uri) } : {})),
    keyExtractor: (_: unknown, index: number) => source.images[index]?.uri ?? `pending:${index}`,
    // Stays fixed: react-native-image-viewing remounts the Modal and replays its fade when it changes.
    imageIndex: source.selectedIndex,
  };
}

function ImagePreview(props: ImagePreviewProps) {
  const saveController = useRef<AbortController | null>(null);
  const getSaveImageSignal = () => {
    if (saveController.current === null) {
      saveController.current = new AbortController();
    }
    return saveController.current.signal;
  };
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- saves survive a page change but stop when the gallery unmounts
  useEffect(
    () => () => {
      saveController.current?.abort();
      saveController.current = null;
    },
    [],
  );
  const [noted, setNoted] = useState<ReadonlySet<number>>(new Set());
  const [feedbackIndex, setFeedbackIndex] = useState<number | null>(null);
  // Each image's zoom and pan in the viewer, so commenting opens on the part being looked at.
  const views = useRef(new Map<string, ImageViewport>());
  const [feedbackView, setFeedbackView] = useState<ImageViewport | undefined>(undefined);
  const openFeedback = (index: number) => {
    const uri = props.source.images[index]?.uri;
    setFeedbackView(uri ? views.current.get(uri) : undefined);
    setFeedbackIndex(index);
  };
  const { onImageNote, onAttachFile } = props;
  const feedbackImage = feedbackIndex === null ? undefined : props.source.images[feedbackIndex];
  return (
    <ImagePreviewContext value={{ ...props, getSaveImageSignal, noted, openFeedback }}>
      <ImageViewing
        {...imageViewingProps(props.source)}
        visible
        presentationStyle="fullScreen"
        onRequestClose={props.onRequestClose}
        swipeToCloseEnabled={false}
        doubleTapToZoomEnabled
        onImageViewChange={(image, view) => {
          if (typeof image === "object" && "uri" in image && image.uri)
            views.current.set(image.uri, view);
        }}
        HeaderComponent={ImagePreviewHeader}
        {...(onImageNote && onAttachFile ? { FooterComponent: ImagePreviewFooter } : {})}
      />
      {feedbackIndex !== null && feedbackImage?.uri && onImageNote && onAttachFile ? (
        <ImageFeedbackSheet
          uri={feedbackImage.uri}
          name={feedbackImage.name ?? `${feedbackIndex + 1}`}
          initialView={feedbackView}
          onAttachFile={onAttachFile}
          onAddNote={(note) => {
            onImageNote(feedbackImage.name ?? `${feedbackIndex + 1}`, note);
            setNoted((current) => new Set(current).add(feedbackIndex));
          }}
          onClose={() => setFeedbackIndex(null)}
        />
      ) : null}
    </ImagePreviewContext>
  );
}

function AndroidFilePreview(props: FilePreviewViewerProps) {
  const { source } = props;
  useRotationUnlocked();
  if (source.kind === "pdf") return <PdfDocumentPreview {...props} source={source} />;
  if (source.kind !== "image") return <DocumentPreview {...props} source={source} />;
  const selected = source.images[source.selectedIndex]!;
  const images = source.images.filter((image) => !image.failed);
  const gallery = { ...source, images, selectedIndex: images.indexOf(selected) };
  if (selected.actionsSource)
    return (
      <ImagePreview
        source={gallery}
        onRequestClose={props.onRequestClose}
        onAttachFile={props.onAttachFile}
        onImageNote={props.onImageNote}
      />
    );
  return (
    <ImageViewing
      {...imageViewingProps(gallery)}
      visible
      onRequestClose={props.onRequestClose}
      swipeToCloseEnabled={false}
      doubleTapToZoomEnabled
    />
  );
}

/** Shows images, PDFs and documents full screen. */
export function FilePreviewModal(props: FilePreviewModalProps) {
  return <FilePreviewSession {...props} progressiveGallery={false} Viewer={AndroidFilePreview} />;
}

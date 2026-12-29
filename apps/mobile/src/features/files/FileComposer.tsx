import type { EnvironmentId, ThreadId } from "@t3tools/contracts";
import {
  collectComposerContextReferences,
  formatComposerContextReference,
  openFileContextRecord,
} from "@t3tools/shared/composerContextReferences";
import { useGT } from "gt-react-native";
import { useState } from "react";
import { Pressable, View } from "react-native";

import { ComposerEditor, type ComposerEditorSelection } from "../../components/ComposerEditor";
import { useComposerTextStyle } from "../../components/ComposerSurface";
import { AppText as Text } from "../../components/ui/AppText";
import { scopedThreadKey } from "../../lib/scopedEntities";
import {
  appendComposerDraftLine,
  clearComposerDraft,
  getComposerDraftSnapshot,
  setComposerDraftText,
  insertComposerDraftContext,
  useComposerDraft,
} from "../../state/use-composer-drafts";
import { useSelectedThreadVisibleTurnItems } from "../../state/use-thread-detail";
import { useComposerTextRole } from "../settings/appearance/useScaledTextRole";
import {
  ComposerDictationButton,
  ComposerDictationError,
} from "../voice-input/ComposerDictationControl";
import { useVoiceInputController } from "../voice-input/useVoiceInputController";
import { resolveVoiceComposerPresentation } from "../voice-input/voiceInputPresentation";

// Many cites make a long draft; past this many lines the box scrolls instead of growing.
const MAX_EDITOR_LINES = 6;

function draftPreview(text: string): string {
  let preview = text;
  const refs = collectComposerContextReferences(text);
  for (let index = refs.length - 1; index >= 0; index -= 1) {
    const ref = refs[index]!;
    preview = `${preview.slice(0, ref.start)}“${ref.label}”${preview.slice(ref.end)}`;
  }
  return preview.replace(/\s+/g, " ").trim();
}

function latestReply(items: ReturnType<typeof useSelectedThreadVisibleTurnItems>): string | null {
  for (let index = items.length - 1; index >= 0; index -= 1) {
    const item = items[index]!.item;
    if (item.type === "assistant_message") {
      const line = item.text.split("\n").find((part) => part.trim().length > 0);
      return line?.trim() ?? null;
    }
  }
  return null;
}

/** The file screen's own draft: cites and notes collect here until Add moves them to the chat. */
export function fileComposerDraftKey(threadKey: string): string {
  return `${threadKey}:file`;
}

/** A thin composer on the file screen. Add puts what it holds into the chat's draft, unsent. */
export function FileComposer(props: {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
  /** Workspace-relative path of the open file. */
  readonly relativePath: string;
}) {
  const gt = useGT();
  const threadKey = scopedThreadKey(props.environmentId, props.threadId);
  const noteKey = fileComposerDraftKey(threadKey);
  const draft = useComposerDraft(threadKey);
  const value = useComposerDraft(noteKey).text;
  const reply = latestReply(useSelectedThreadVisibleTurnItems());
  const preview = draftPreview(draft.text);
  const bodyText = useComposerTextRole();
  const textStyle = useComposerTextStyle(bodyText);
  const [contentHeight, setContentHeight] = useState(0);
  const [selection, setSelection] = useState<ComposerEditorSelection>({ start: 0, end: 0 });

  const changeText = (next: string) => setComposerDraftText(noteKey, next);
  const add = () => {
    const note = getComposerDraftSnapshot(noteKey).text.trim();
    if (note.length === 0) return;
    appendComposerDraftLine(threadKey, note);
    // The chip tells the agent which file the user is looking at; see openFileContextRecord.
    const record = openFileContextRecord(props.relativePath);
    const current = getComposerDraftSnapshot(threadKey).text;
    if (
      !collectComposerContextReferences(current).some((ref) => ref.contextId === record.contextId)
    ) {
      insertComposerDraftContext(
        threadKey,
        {
          text: formatComposerContextReference(record),
          context: { version: 1, records: [record] },
        },
        { text: current, start: current.length, end: current.length },
      );
    }
    clearComposerDraft(noteKey);
  };
  const canAdd = value.trim().length > 0;
  const voiceInput = useVoiceInputController({
    // Its own key, so the chat's composer underneath does not take the transcript.
    ownerKey: `${threadKey}:file`,
    label: props.relativePath,
    readDraftMessage: () => value,
    selection,
    onChangeDraftMessage: changeText,
    onChangeSelection: setSelection,
  });
  const voicePresentation = resolveVoiceComposerPresentation(voiceInput.state);

  return (
    <View className="gap-1.5 rounded-[18px] border border-border bg-sheet px-2.5 py-2 shadow-sm">
      {reply ? (
        <Text className="px-1 text-xs text-foreground-secondary" numberOfLines={1}>
          {reply}
        </Text>
      ) : null}
      {preview.length > 0 ? (
        <Text className="px-1 text-xs text-foreground-muted" numberOfLines={2}>
          {preview}
        </Text>
      ) : null}
      <ComposerDictationError
        error={voiceInput.state.phase === "error" ? voiceInput.state.error : null}
        code={voiceInput.state.errorCode}
        onDismiss={voiceInput.cancel}
      />
      <View className="flex-row items-end gap-1.5">
        <View className="flex-1 py-2">
          <ComposerEditor
            multiline
            scrollEnabled
            value={value}
            onChangeText={changeText}
            onSelectionChange={setSelection}
            placeholder={gt`Message the agent`}
            contentInsetVertical={0}
            onContentSizeChange={({ height }) => setContentHeight(height)}
            style={{
              height: Math.max(
                bodyText.lineHeight,
                Math.min(
                  bodyText.lineHeight * MAX_EDITOR_LINES,
                  value.length === 0 ? 0 : contentHeight,
                ),
              ),
            }}
            textStyle={textStyle}
          />
        </View>
        <ComposerDictationButton
          state={voiceInput.state}
          statusLabel={voicePresentation.statusLabel}
          isAvailable={voiceInput.isAvailable}
          onStart={voiceInput.start}
          onStop={voiceInput.stop}
          onCancel={voiceInput.cancel}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={gt`Add to message`}
          disabled={!canAdd || voiceInput.blocksSubmission}
          onPress={add}
          className="h-10 flex-row items-center justify-center rounded-full bg-primary px-4 active:opacity-70"
          style={{ opacity: canAdd ? 1 : 0.4 }}
        >
          <Text className="font-t3-medium text-primary-foreground">{gt`Add`}</Text>
        </Pressable>
      </View>
    </View>
  );
}

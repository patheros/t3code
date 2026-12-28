import type { EnvironmentId, ThreadId } from "@t3tools/contracts";
import {
  collectComposerContextReferences,
  formatComposerContextReference,
  openFileContextRecord,
} from "@t3tools/shared/composerContextReferences";
import { useGT } from "gt-react-native";
import { useRef, useState } from "react";
import { View } from "react-native";

import { ComposerEditor, type ComposerEditorSelection } from "../../components/ComposerEditor";
import { useComposerTextStyle } from "../../components/ComposerSurface";
import { AppText as Text } from "../../components/ui/AppText";
import { IconButton } from "../../components/ui/IconButton";
import { scopedThreadKey } from "../../lib/scopedEntities";
import {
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
import { threadSend } from "./threadSendRegistry";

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

/** A thin composer on the file screen. It writes to the thread's chat draft and sends it from the chat. */
export function FileComposer(props: {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
  /** Workspace-relative path of the open file. */
  readonly relativePath: string;
  readonly onOpenChat: () => void;
}) {
  const gt = useGT();
  const threadKey = scopedThreadKey(props.environmentId, props.threadId);
  const draft = useComposerDraft(threadKey);
  const reply = latestReply(useSelectedThreadVisibleTurnItems());
  // Plain text is the chat's draft itself. A draft with cites, which a text box cannot show,
  // stays a preview line, and what the user types goes after it as they type.
  const plain = collectComposerContextReferences(draft.text).length === 0;
  const [added, setAdded] = useState("");
  // The draft as it was before this typing: the ref for keystrokes, the state for the preview.
  const base = useRef<string | null>(null);
  const [shownBase, setShownBase] = useState<string | null>(null);
  const bodyText = useComposerTextRole();
  const textStyle = useComposerTextStyle(bodyText);
  const [contentHeight, setContentHeight] = useState(0);
  const [selection, setSelection] = useState<ComposerEditorSelection>({ start: 0, end: 0 });
  const editsDraft = plain && shownBase === null;
  const preview = editsDraft ? "" : draftPreview(shownBase ?? draft.text);

  const changeText = (value: string) => {
    if (editsDraft) {
      setComposerDraftText(threadKey, value);
      return;
    }
    if (base.current === null) {
      base.current = getComposerDraftSnapshot(threadKey).text;
      setShownBase(base.current);
    }
    setAdded(value);
    const before = base.current;
    setComposerDraftText(
      threadKey,
      value.length === 0 ? before : before.trim().length > 0 ? `${before}\n${value}` : value,
    );
  };
  const finishAdding = () => {
    base.current = null;
    setShownBase(null);
    setAdded("");
  };
  const send = () => {
    finishAdding();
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
    const sendDraft = threadSend(threadKey);
    if (sendDraft) sendDraft();
    else props.onOpenChat();
  };
  const canSend = draft.text.trim().length > 0;
  const value = editsDraft ? draft.text : added;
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
            onBlur={finishAdding}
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
        <IconButton
          accessibilityLabel={gt`Send`}
          icon="arrow.up"
          variant="primary"
          disabled={!canSend || voiceInput.blocksSubmission}
          onPress={send}
        />
      </View>
    </View>
  );
}

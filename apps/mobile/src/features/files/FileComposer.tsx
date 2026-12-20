import type { EnvironmentId, ThreadId } from "@t3tools/contracts";
import {
  collectComposerContextReferences,
  formatComposerContextReference,
  openFileContextRecord,
} from "@t3tools/shared/composerContextReferences";
import { useGT } from "gt-react-native";
import { useRef, useState } from "react";
import { View } from "react-native";

import { AppText as Text, AppTextInput as TextInput } from "../../components/ui/AppText";
import { IconButton } from "../../components/ui/IconButton";
import { scopedThreadKey } from "../../lib/scopedEntities";
import {
  appendComposerDraftText,
  getComposerDraftSnapshot,
  insertComposerDraftContext,
  useComposerDraft,
} from "../../state/use-composer-drafts";
import { useSelectedThreadVisibleTurnItems } from "../../state/use-thread-detail";
import { threadSend } from "./threadSendRegistry";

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
  const [text, setText] = useState("");
  // Send and blur can both fire before a rerender; the ref moves the text into the draft once.
  const pending = useRef("");
  const preview = draftPreview(draft.text);

  const changeText = (value: string) => {
    pending.current = value;
    setText(value);
  };
  const keepInDraft = () => {
    const value = pending.current;
    pending.current = "";
    setText("");
    if (value.trim().length === 0) return;
    appendComposerDraftText(threadKey, draft.text.trim().length > 0 ? `\n${value}` : value);
  };
  const send = () => {
    keepInDraft();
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
  const canSend = text.trim().length > 0 || preview.length > 0;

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
      <View className="flex-row items-end gap-1.5">
        <TextInput
          className="min-h-10 flex-1 py-2 text-sm"
          multiline
          value={text}
          onChangeText={changeText}
          onEndEditing={keepInDraft}
          placeholder={gt`Message the agent`}
          accessibilityLabel={gt`Message the agent`}
        />
        <IconButton
          accessibilityLabel={gt`Send`}
          icon="arrow.up"
          variant="primary"
          disabled={!canSend}
          onPress={send}
        />
      </View>
    </View>
  );
}

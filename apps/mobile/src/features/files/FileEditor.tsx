import { useAtomValue } from "@effect/atom-react";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentId } from "@t3tools/contracts";
import { useNavigation, usePreventRemove } from "@react-navigation/native";
import { Atom } from "effect/reactivity";
import { useGT } from "gt-react-native";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { KeyboardAvoidingView } from "react-native-keyboard-controller";

import { AppText as Text, AppTextInput as TextInput } from "../../components/ui/AppText";
import * as Dialog from "../../components/ui/Dialog";
import { cn } from "../../lib/cn";
import { projectEnvironment } from "../../state/projects";
import { useAtomCommand } from "../../state/use-atom-command";

/** Past this a plain text field gets slow to type in on a phone. */
export const FILE_EDITOR_MAX_CHARS = 256 * 1024;

const CANNOT_WRITE_ATOM = Atom.make(false);

export function useCanWriteFiles(environmentId: EnvironmentId | null): boolean {
  return useAtomValue(
    environmentId === null
      ? CANNOT_WRITE_ATOM
      : projectEnvironment.writeFile.permissionAtom(environmentId),
  );
}

/** Plain-text editing of a workspace file, saved over the file on the server. */
export function FileEditor(props: {
  readonly environmentId: EnvironmentId;
  readonly cwd: string;
  readonly relativePath: string;
  readonly initialContents: string;
  readonly onClose: () => void;
  readonly onSaved: () => void;
}) {
  const gt = useGT();
  const navigation = useNavigation();
  const [text, setText] = useState(props.initialContents);
  const [saving, setSaving] = useState(false);
  const writeFile = useAtomCommand(projectEnvironment.writeFile, { reportFailure: false });
  const dirty = text !== props.initialContents;

  const confirmDiscard = (onDiscard: () => void) =>
    Dialog.confirm({
      title: gt`Discard your changes?`,
      confirmText: gt`Discard`,
      destructive: true,
      onConfirm: onDiscard,
    });
  usePreventRemove(dirty && !saving, ({ data }) =>
    confirmDiscard(() => navigation.dispatch(data.action)),
  );

  const save = async () => {
    setSaving(true);
    const result = await writeFile({
      environmentId: props.environmentId,
      input: { cwd: props.cwd, relativePath: props.relativePath, contents: text },
    }).finally(() => setSaving(false));
    if (result._tag === "Success") {
      props.onSaved();
    } else if (!isAtomCommandInterrupted(result)) {
      Dialog.alert(gt`Could not save the file`, String(squashAtomCommandFailure(result)));
    }
  };

  return (
    <KeyboardAvoidingView automaticOffset behavior="height" className="flex-1">
      <View className="flex-row items-center gap-2 border-b border-border px-3 py-2">
        <Pressable
          accessibilityRole="button"
          onPress={() => (dirty ? confirmDiscard(props.onClose) : props.onClose())}
          className="rounded-full px-3 py-1.5 active:opacity-70"
        >
          <Text className="text-sm text-foreground-secondary">{gt`Cancel`}</Text>
        </Pressable>
        <View className="flex-1" />
        <Pressable
          accessibilityRole="button"
          disabled={!dirty || saving}
          onPress={() => void save()}
          className={cn(
            "rounded-full bg-primary px-4 py-1.5 active:opacity-70",
            (!dirty || saving) && "opacity-50",
          )}
        >
          <Text className="text-sm font-t3-bold text-primary-foreground">
            {saving ? gt`Saving…` : gt`Save`}
          </Text>
        </Pressable>
      </View>
      <TextInput
        className="flex-1 rounded-none border-0 bg-transparent px-4 py-3 font-mono text-sm"
        multiline
        scrollEnabled
        textAlignVertical="top"
        autoCapitalize="none"
        autoCorrect={false}
        spellCheck={false}
        value={text}
        onChangeText={setText}
        accessibilityLabel={gt`File contents`}
      />
    </KeyboardAvoidingView>
  );
}

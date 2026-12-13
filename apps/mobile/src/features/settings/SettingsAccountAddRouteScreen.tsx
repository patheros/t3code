import { useNavigation } from "@react-navigation/native";
import { useGT } from "gt-react-native";
import { useState } from "react";
import { TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AppText as Text } from "../../components/ui/AppText";
import { Button } from "../../components/ui/Button";
import { ScreenScrollView as ScrollView } from "../../components/ui/ScreenScrollView";
import {
  type PendingAdditionalSignIn,
  sendAdditionalAccountCode,
  verifyAdditionalAccountCode,
} from "../cloud/additionalAccount";
import { SettingsScreen } from "./components/SettingsScreen";

/** Signs a second T3 account in by a code Clerk emails to it. */
export function SettingsAccountAddRouteScreen() {
  const gt = useGT();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [pending, setPending] = useState<PendingAdditionalSignIn | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const run = async (action: () => Promise<void>) => {
    setError("");
    setBusy(true);
    await action().catch((cause: unknown) => {
      setError(
        cause instanceof Error && cause.message ? cause.message : gt`Sign-in failed. Try again.`,
      );
    });
    setBusy(false);
  };

  const sendCode = () =>
    run(async () => {
      setPending(await sendAdditionalAccountCode(email));
      setCode("");
    });

  const verify = (signIn: PendingAdditionalSignIn) =>
    run(async () => {
      await verifyAdditionalAccountCode(signIn, code);
      navigation.goBack();
    });

  const inputClassName =
    "rounded-lg border border-border-subtle px-3 py-2 text-base text-foreground";

  return (
    <SettingsScreen title={gt`Add account`}>
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        className="flex-1"
        contentContainerClassName="gap-4 px-5 pt-4"
        contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 18) + 18 }}
      >
        {pending === null ? (
          <View className="gap-3">
            <Text className="text-foreground-muted">
              {gt`Enter the email of the T3 account to add. We’ll email it a sign-in code.`}
            </Text>
            <TextInput
              accessibilityLabel={gt`Email`}
              placeholder={gt`Email`}
              autoCapitalize="none"
              autoComplete="email"
              autoCorrect={false}
              autoFocus
              inputMode="email"
              className={inputClassName}
              value={email}
              onChangeText={setEmail}
              onSubmitEditing={() => void sendCode()}
            />
            <Button
              label={gt`Send code`}
              tone="contrast"
              loading={busy}
              disabled={!email.includes("@")}
              onPress={() => void sendCode()}
            />
          </View>
        ) : (
          <View className="gap-3">
            <Text className="text-foreground-muted">
              {gt`Enter the code sent to ${{ email: pending.email }}.`}
            </Text>
            <TextInput
              accessibilityLabel={gt`Code`}
              placeholder={gt`Code`}
              autoComplete="one-time-code"
              autoFocus
              inputMode="numeric"
              className={inputClassName}
              value={code}
              onChangeText={setCode}
              onSubmitEditing={() => void verify(pending)}
            />
            <Button
              label={gt`Sign in`}
              tone="contrast"
              loading={busy}
              disabled={code.trim().length === 0}
              onPress={() => void verify(pending)}
            />
            <Button
              label={gt`Use a different email`}
              tone="text"
              disabled={busy}
              onPress={() => setPending(null)}
            />
          </View>
        )}
        {error ? (
          <Text accessibilityRole="alert" className="text-danger-foreground">
            {error}
          </Text>
        ) : null}
      </ScrollView>
    </SettingsScreen>
  );
}

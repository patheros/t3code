import { useAuth, useUser } from "@clerk/expo";
import { useAtomValue } from "@effect/atom-react";
import { useNavigation } from "@react-navigation/native";
import { useGT } from "gt-react-native";
import { useState } from "react";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import * as Dialog from "../../components/ui/Dialog";
import { ScreenScrollView as ScrollView } from "../../components/ui/ScreenScrollView";
import { relayEnvironmentDiscovery } from "../../state/relay";
import { additionalAccountAtom, signOutAdditionalAccount } from "../cloud/additionalAccount";
import { SettingsRow } from "./components/SettingsRow";
import { SettingsScreen } from "./components/SettingsScreen";
import { SettingsSection } from "./components/SettingsSection";

/** Every signed-in T3 account with the servers it lists. */
export function SettingsAccountsRouteScreen() {
  const gt = useGT();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation();
  const { isLoaded, isSignedIn } = useAuth({ treatPendingAsSignedOut: false });
  const { user } = useUser();
  const additional = useAtomValue(additionalAccountAtom);
  const discovery = useAtomValue(relayEnvironmentDiscovery.stateValueAtom);
  const [signingOut, setSigningOut] = useState(false);

  const serverRows = (accountId: string | undefined) =>
    [...discovery.environments.values()]
      .filter((entry) => entry.accountId === accountId)
      .map((entry) => (
        <SettingsRow
          key={entry.environment.environmentId}
          icon="desktopcomputer"
          label={entry.environment.label}
          disabled
        />
      ));

  const confirmSignOut = (email: string) =>
    Dialog.confirm({
      title: gt`Sign out of ${{ email }}?`,
      message: gt`Its servers are removed from this device. Your other account stays signed in.`,
      confirmText: gt`Sign out`,
      destructive: true,
      onConfirm: () => {
        setSigningOut(true);
        void signOutAdditionalAccount()
          .catch((error: unknown) => {
            Dialog.alert(
              gt`Could not finish signing out`,
              error instanceof Error ? error.message : String(error),
            );
          })
          .finally(() => setSigningOut(false));
      },
    });

  return (
    <SettingsScreen title={gt`Accounts`}>
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        showsVerticalScrollIndicator={false}
        className="flex-1"
        contentContainerClassName="gap-3 px-5 pt-4"
        contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 18) + 18 }}
      >
        <SettingsSection
          title={
            isSignedIn
              ? (user?.primaryEmailAddress?.emailAddress ?? gt`Signed in`)
              : gt`Main account`
          }
        >
          {isSignedIn ? serverRows(user?.id) : null}
          <SettingsRow
            icon="person.crop.circle"
            label={isSignedIn ? gt`Manage account` : gt`Sign in`}
            disabled={!isLoaded}
            onPress={() => navigation.navigate("SettingsAuth")}
          />
        </SettingsSection>
        {additional ? (
          <SettingsSection title={additional.email}>
            {serverRows(additional.accountId)}
            <SettingsRow
              icon="arrow.right"
              label={gt`Sign out`}
              disabled={signingOut}
              onPress={() => confirmSignOut(additional.email)}
            />
          </SettingsSection>
        ) : (
          <SettingsSection
            footer={gt`Sign in to a second account by emailed code to reach its servers too.`}
          >
            <SettingsRow
              icon="person.badge.plus"
              label={gt`Add account`}
              disabled={!isSignedIn}
              onPress={() => navigation.navigate("SettingsAccountAdd")}
            />
          </SettingsSection>
        )}
      </ScrollView>
    </SettingsScreen>
  );
}

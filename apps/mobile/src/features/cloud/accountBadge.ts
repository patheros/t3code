import { useAtomValue } from "@effect/atom-react";
import { managedRelaySessionsAtom } from "@t3tools/client-runtime/relay";

import { additionalAccountAtom } from "./additionalAccount";
import { environmentAccountsAtom } from "./environmentAccounts";
import { primaryAccountEmailAtom } from "./primaryAccountEmail";

/** Names the account that lists an environment, only while two accounts are signed in. */
export function useEnvironmentAccountBadge(environmentId: string): string | null {
  const sessions = useAtomValue(managedRelaySessionsAtom);
  const owners = useAtomValue(environmentAccountsAtom);
  const additional = useAtomValue(additionalAccountAtom);
  const primaryEmail = useAtomValue(primaryAccountEmailAtom);
  if (sessions.length < 2) return null;
  const owner = owners.get(environmentId);
  if (owner === undefined) return null;
  const email = owner === additional?.accountId ? additional.email : primaryEmail;
  return email?.split("@")[0] ?? null;
}

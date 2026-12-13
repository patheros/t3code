import { managedRelaySessionsAtom } from "@t3tools/client-runtime/relay";
import type { EnvironmentId } from "@t3tools/contracts";
import * as Option from "effect/Option";
import { Atom } from "effect/reactivity";

import { appAtomRegistry } from "../../state/atom-registry";
import { relayEnvironmentDiscovery } from "../../state/relay";

/**
 * Which signed-in account lists each T3 Connect environment. Discovery empties its
 * state while it relists, so this keeps the last complete listing.
 */
export const environmentAccountsAtom = Atom.make((get): ReadonlyMap<string, string> => {
  const state = get(relayEnvironmentDiscovery.stateValueAtom);
  if (!state.listed) {
    return Option.getOrElse(get.self<ReadonlyMap<string, string>>(), () => new Map());
  }
  return new Map([...state.environments].map(([id, entry]) => [id, entry.accountId]));
}).pipe(Atom.keepAlive, Atom.withLabel("cloud:environment-accounts"));

// Mounted for the app's lifetime so no completed listing is missed.
appAtomRegistry.subscribe(environmentAccountsAtom, () => undefined);

/** Environments that a signed-in account other than `leavingAccountId` lists. */
export function environmentsOfOtherAccounts(
  leavingAccountId: string | null,
): ReadonlySet<EnvironmentId> {
  const remaining = new Set(
    appAtomRegistry
      .get(managedRelaySessionsAtom)
      .map((session) => session.accountId)
      .filter((accountId) => accountId !== leavingAccountId),
  );
  const kept = new Set<EnvironmentId>();
  for (const [environmentId, accountId] of appAtomRegistry.get(environmentAccountsAtom)) {
    if (remaining.has(accountId)) kept.add(environmentId as EnvironmentId);
  }
  return kept;
}

import {
  ManagedRelay,
  managedRelaySessionAtom,
  setManagedRelayAdditionalSessions,
} from "@t3tools/client-runtime/relay";
import { EnvironmentRegistry } from "@t3tools/client-runtime/connection";
import {
  createRuntimeCommand,
  reportAtomCommandResult,
  runAtomCommand,
  settleAsyncResult,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import { Atom } from "effect/reactivity";
import * as SecureStore from "expo-secure-store";
import { msg } from "gt-react-native";

import { connectionAtomRuntime } from "../../connection/runtime";
import { m } from "../../i18n/messages";
import { runtime } from "../../lib/runtime";
import { appAtomRegistry } from "../../state/atom-registry";
import { environmentsOfOtherAccounts } from "./environmentAccounts";
import { resolveCloudPublicConfig, resolveRelayClerkTokenOptions } from "./publicConfig";

/*
 * T3 Code's Clerk instance keeps one session per client, so the primary account's
 * native Clerk client cannot hold a second one. This signs a second account in on
 * its own Clerk client through Clerk's Frontend API, by emailed code, because a
 * social sign-in would need a redirect back to an app Clerk allows.
 */

const STORAGE_KEY = "t3code.cloud.additional-account";

const StoredAccount = Schema.Struct({
  clientToken: Schema.String,
  sessionId: Schema.String,
  accountId: Schema.String,
  email: Schema.String,
});
type StoredAccount = typeof StoredAccount.Type;
const StoredAccountJson = Schema.fromJsonString(StoredAccount);
const encodeStoredAccount = Schema.encodeSync(StoredAccountJson);
const decodeStoredAccount = Schema.decodeSync(StoredAccountJson);

export interface AdditionalAccount {
  readonly accountId: string;
  readonly email: string;
}

export interface PendingAdditionalSignIn {
  readonly clientToken: string;
  readonly signInId: string;
  readonly email: string;
}

export class AdditionalAccountError extends Schema.TaggedError<AdditionalAccountError>()(
  "AdditionalAccountError",
  { message: Schema.String },
) {}

export const additionalAccountAtom = Atom.make<AdditionalAccount | null>(null).pipe(
  Atom.keepAlive,
  Atom.withLabel("cloud:additional-account"),
);

let stored: StoredAccount | null = null;

function frontendApiUrl(): string {
  const key = resolveCloudPublicConfig().clerk.publishableKey ?? "";
  const host = atob(key.replace(/^pk_(live|test)_/, "")).replace(/\$$/, "");
  return `https://${host}/v1`;
}

interface ClerkResponse {
  readonly status: number;
  readonly clientToken: string;
  readonly body: {
    readonly response?: Record<string, unknown>;
    readonly errors?: ReadonlyArray<{ readonly long_message?: string; readonly message?: string }>;
    readonly jwt?: string;
  };
}

async function clerkRequest(
  path: string,
  clientToken: string | null,
  form: Record<string, string> = {},
): Promise<ClerkResponse> {
  let response: Response;
  try {
    response = await fetch(`${frontendApiUrl()}${path}?_is_native=1`, {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        ...(clientToken ? { authorization: clientToken } : {}),
      },
      body: new URLSearchParams(form).toString(),
    });
  } catch {
    throw new AdditionalAccountError({ message: m(msg("Could not reach the sign-in service.")) });
  }
  const body = (await response.json().catch(() => ({}))) as ClerkResponse["body"];
  return {
    status: response.status,
    clientToken: response.headers.get("authorization") ?? clientToken ?? "",
    body,
  };
}

function requireOk(response: ClerkResponse): ClerkResponse {
  if (response.status >= 200 && response.status < 300) return response;
  const error = response.body.errors?.[0];
  throw new AdditionalAccountError({
    message: error?.long_message ?? error?.message ?? m(msg("Sign-in failed. Try again.")),
  });
}

/** Asks Clerk to email a sign-in code to `email`. */
export async function sendAdditionalAccountCode(email: string): Promise<PendingAdditionalSignIn> {
  const client = requireOk(await clerkRequest("/client", null));
  const signIn = requireOk(
    await clerkRequest("/client/sign_ins", client.clientToken, { identifier: email.trim() }),
  );
  const signInId = String(signIn.body.response?.id ?? "");
  const factors = (signIn.body.response?.supported_first_factors ?? []) as ReadonlyArray<{
    readonly strategy?: string;
    readonly email_address_id?: string;
  }>;
  const factor = factors.find((candidate) => candidate.strategy === "email_code");
  if (!signInId || !factor?.email_address_id) {
    throw new AdditionalAccountError({
      message: m(msg("This account cannot sign in with an emailed code.")),
    });
  }
  const prepared = requireOk(
    await clerkRequest(`/client/sign_ins/${signInId}/prepare_first_factor`, signIn.clientToken, {
      strategy: "email_code",
      email_address_id: factor.email_address_id,
    }),
  );
  return { clientToken: prepared.clientToken, signInId, email: email.trim() };
}

/** Finishes the sign-in with the emailed code and activates the account. */
export async function verifyAdditionalAccountCode(
  pending: PendingAdditionalSignIn,
  code: string,
): Promise<void> {
  const attempt = requireOk(
    await clerkRequest(
      `/client/sign_ins/${pending.signInId}/attempt_first_factor`,
      pending.clientToken,
      { strategy: "email_code", code: code.trim() },
    ),
  );
  const sessionId = attempt.body.response?.created_session_id;
  if (attempt.body.response?.status !== "complete" || typeof sessionId !== "string") {
    throw new AdditionalAccountError({
      message: m(msg("This account needs a sign-in step this app does not support.")),
    });
  }
  const { template } = resolveRelayClerkTokenOptions();
  const token = requireOk(
    await clerkRequest(`/client/sessions/${sessionId}/tokens/${template}`, attempt.clientToken),
  );
  const account: StoredAccount = {
    clientToken: token.clientToken,
    sessionId,
    accountId: jwtSubject(token.body.jwt) ?? "",
    email: pending.email,
  };
  if (
    !account.accountId ||
    account.accountId === appAtomRegistry.get(managedRelaySessionAtom)?.accountId
  ) {
    await clerkRequest(`/client/sessions/${sessionId}/remove`, account.clientToken).catch(
      () => undefined,
    );
    throw new AdditionalAccountError({
      message: m(msg("This account is already signed in.")),
    });
  }
  await SecureStore.setItemAsync(STORAGE_KEY, encodeStoredAccount(account));
  activate(account);
}

function jwtSubject(jwt: string | undefined): string | null {
  const payload = jwt?.split(".")[1];
  if (!payload) return null;
  try {
    const claims: unknown = JSON.parse(
      atob(
        payload
          .replace(/-/g, "+")
          .replace(/_/g, "/")
          .padEnd(Math.ceil(payload.length / 4) * 4, "="),
      ),
    );
    return typeof claims === "object" && claims !== null && "sub" in claims
      ? String(claims.sub)
      : null;
  } catch {
    return null;
  }
}

async function readClerkToken(): Promise<string | null> {
  const account = stored;
  if (account === null) return null;
  const { template } = resolveRelayClerkTokenOptions();
  const response = await clerkRequest(
    `/client/sessions/${account.sessionId}/tokens/${template}`,
    account.clientToken,
  );
  if (response.status === 401 || response.status === 404) {
    // Clerk ended the session, so the account is signed out.
    if (stored === account) void signOutAdditionalAccount();
    return null;
  }
  requireOk(response);
  if (stored === account && response.clientToken !== account.clientToken) {
    stored = { ...account, clientToken: response.clientToken };
    void SecureStore.setItemAsync(STORAGE_KEY, encodeStoredAccount(stored));
  }
  return response.body.jwt ?? null;
}

function activate(account: StoredAccount): void {
  stored = account;
  appAtomRegistry.set(additionalAccountAtom, {
    accountId: account.accountId,
    email: account.email,
  });
  setManagedRelayAdditionalSessions(appAtomRegistry, [
    { accountId: account.accountId, readClerkToken },
  ]);
}

const removeAdditionalAccountEnvironments = createRuntimeCommand(connectionAtomRuntime, {
  label: "cloud:remove-additional-account-environments",
  execute: Effect.fn("removeAdditionalAccountEnvironments")(function* (accountId: string) {
    const registry = yield* EnvironmentRegistry.EnvironmentRegistry;
    // Drafts stay in place for when the account signs in again.
    yield* registry.removeRelayEnvironments(environmentsOfOtherAccounts(accountId));
  }),
});

export async function signOutAdditionalAccount(): Promise<void> {
  const account = stored;
  if (account === null) return;
  stored = null;
  appAtomRegistry.set(additionalAccountAtom, null);
  setManagedRelayAdditionalSessions(appAtomRegistry, []);
  await SecureStore.deleteItemAsync(STORAGE_KEY);
  const results = await Promise.all([
    runAtomCommand(appAtomRegistry, removeAdditionalAccountEnvironments, account.accountId, {
      reportFailure: false,
      reportDefect: false,
    }),
    settleAsyncResult(() =>
      runtime.runPromiseExit(
        ManagedRelay.ManagedRelayClient.pipe(Effect.flatMap((client) => client.resetTokenCache)),
      ),
    ),
  ]);
  for (const result of results) {
    reportAtomCommandResult(result, { label: "additional cloud account cleanup" });
  }
  void clerkRequest(`/client/sessions/${account.sessionId}/remove`, account.clientToken).catch(
    () => undefined,
  );
  if (results[0]._tag !== "Success") throw squashAtomCommandFailure(results[0]);
}

/** Signs the saved additional account back in at launch. */
export async function restoreAdditionalAccount(): Promise<void> {
  const encoded = await SecureStore.getItemAsync(STORAGE_KEY);
  if (encoded === null) return;
  try {
    activate(decodeStoredAccount(encoded));
  } catch {
    await SecureStore.deleteItemAsync(STORAGE_KEY);
  }
}

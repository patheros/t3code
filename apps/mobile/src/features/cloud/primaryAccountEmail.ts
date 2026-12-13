import { Atom } from "effect/reactivity";

/** The primary account's email, set while it is signed in. */
export const primaryAccountEmailAtom = Atom.make<string | null>(null).pipe(
  Atom.keepAlive,
  Atom.withLabel("cloud:primary-account-email"),
);

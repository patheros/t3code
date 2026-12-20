/** The open chat screen for each thread registers its send, so other screens can send its draft. */
const senders = new Map<string, () => void>();

export function registerThreadSend(threadKey: string, send: () => void): () => void {
  senders.set(threadKey, send);
  return () => {
    if (senders.get(threadKey) === send) senders.delete(threadKey);
  };
}

export function threadSend(threadKey: string): (() => void) | null {
  return senders.get(threadKey) ?? null;
}

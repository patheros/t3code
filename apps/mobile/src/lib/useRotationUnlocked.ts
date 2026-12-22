import { requireNativeModule } from "expo";
import { useEffect } from "react";

const NativeControls = requireNativeModule<{
  setRotationUnlocked(unlocked: boolean): Promise<void>;
}>("T3NativeControls");

/** Phones are held in portrait; this lets the screen turn with the device (rotation lock still applies) while mounted. */
export function useRotationUnlocked() {
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- holds the activity's orientation unlocked while this screen is open
  useEffect(() => {
    void NativeControls.setRotationUnlocked(true).catch(() => undefined);
    return () => {
      void NativeControls.setRotationUnlocked(false).catch(() => undefined);
    };
  }, []);
}

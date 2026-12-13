import { useGT } from "gt-react";
import { useRef } from "react";

import { Textarea } from "../ui/textarea";
import { SettingsRow, SettingResetButton } from "./settingsLayout";
import { useSettingsScope } from "./SettingsScopeContext";
import { useSearchableSetting } from "./settingsSearch";
import {
  useScopedSettings,
  useScopedSettingsMixed,
  useUpdateScopedSettings,
} from "./useScopedSettings";

/** Instructions the agent reads with each message sent from the mobile app. */
export function PhoneInstructionsSettings() {
  const gt = useGT();
  const searchableSetting = useSearchableSetting();
  const settings = useScopedSettings();
  const { targets } = useSettingsScope();
  const scopeKey = targets.map((target) => `${target.environmentId}:${target.projectId}`).join(",");
  const edited = useRef(false);
  const updateSettings = useUpdateScopedSettings();
  const mixed = useScopedSettingsMixed(["phoneInstructions"]);

  return (
    <SettingsRow
      serverScoped
      settingKeys={["phoneInstructions"]}
      {...searchableSetting("phone-instructions")}
      description={gt`Sent to the agent with each message you send from the mobile app, so it knows you're on your phone.`}
      resetAction={
        mixed || settings.phoneInstructions !== "" ? (
          <SettingResetButton
            ariaLabel={gt`Reset phone instructions to default`}
            onClick={() => updateSettings({ phoneInstructions: "" })}
          />
        ) : null
      }
    >
      <div className="mt-3 max-w-2xl pb-3.5">
        <Textarea
          key={`${scopeKey}:${mixed}:${settings.phoneInstructions}`}
          aria-label={gt`Phone instructions`}
          onChange={() => {
            edited.current = true;
          }}
          rows={4}
          defaultValue={mixed ? "" : settings.phoneInstructions}
          placeholder={
            mixed
              ? gt`Mixed. Enter instructions to apply to all selected targets.`
              : gt`Keep replies short.`
          }
          onBlur={(event) => {
            const value = event.target.value.trim();
            if (edited.current && (mixed || value !== settings.phoneInstructions))
              updateSettings({ phoneInstructions: value });
            edited.current = false;
          }}
        />
      </div>
    </SettingsRow>
  );
}

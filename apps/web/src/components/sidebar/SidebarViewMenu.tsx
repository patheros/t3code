import { part, plural, useGT } from "gt-react";
import { ListFilterIcon } from "lucide-react";

import { updateClientSettings, useClientSettings } from "../../hooks/useSettings";
import {
  Menu,
  MenuCheckboxItem,
  MenuGroup,
  MenuGroupLabel,
  MenuPopup,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuTrigger,
} from "../ui/menu";
import { SidebarHeaderIconButton } from "./SidebarThreadHeader";

const ACTIVITY_WINDOW_HOURS = [1, 8, 24, 72, 168] as const;
const ANY_TIME = "any";

/** Sidebar view options: the Labs project grouping switch and the activity window. */
export function SidebarViewMenu() {
  const gt = useGT();
  const groupingAvailable = useClientSettings((settings) => settings.boringSidebarEnabled);
  const grouped = useClientSettings((settings) => settings.boringSidebarGrouped);
  const activityWindowHours = useClientSettings(
    (settings) => settings.sidebarThreadActivityWindowHours,
  );
  const windowLabel = (hours: number) => {
    if (hours < 24) {
      const count = hours;
      return gt`${plural({ count }, { "=1": "Last hour", other: part`Last ${{ count }} hours` })}`;
    }
    if (hours < 168) {
      const count = Math.round(hours / 24);
      return gt`${plural({ count }, { "=1": "Last day", other: part`Last ${{ count }} days` })}`;
    }
    return gt`Last week`;
  };
  const customized = activityWindowHours !== null || (groupingAvailable && !grouped);
  return (
    <Menu>
      <MenuTrigger render={<SidebarHeaderIconButton label={gt`View options`} />}>
        <ListFilterIcon />
        {customized ? (
          <span aria-hidden className="absolute top-1 right-1 size-1.5 rounded-full bg-primary" />
        ) : null}
      </MenuTrigger>
      <MenuPopup align="end">
        {groupingAvailable ? (
          <>
            <MenuCheckboxItem
              checked={grouped}
              onCheckedChange={(checked) => updateClientSettings({ boringSidebarGrouped: checked })}
            >
              {gt`Group by project`}
            </MenuCheckboxItem>
            <MenuSeparator />
          </>
        ) : null}
        <MenuGroup>
          <MenuGroupLabel>
            {gt({ context: "menu heading: hide threads with no recent activity" })`Activity`}
          </MenuGroupLabel>
          <MenuRadioGroup
            value={activityWindowHours === null ? ANY_TIME : String(activityWindowHours)}
            onValueChange={(value) =>
              updateClientSettings({
                sidebarThreadActivityWindowHours: value === ANY_TIME ? null : Number(value),
              })
            }
          >
            <MenuRadioItem value={ANY_TIME} closeOnClick>
              {gt`Any time`}
            </MenuRadioItem>
            {ACTIVITY_WINDOW_HOURS.map((hours) => (
              <MenuRadioItem key={hours} value={String(hours)} closeOnClick>
                {windowLabel(hours)}
              </MenuRadioItem>
            ))}
          </MenuRadioGroup>
        </MenuGroup>
      </MenuPopup>
    </Menu>
  );
}

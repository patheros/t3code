import { orderPinnedEnvironmentsFirst } from "@t3tools/client-runtime/state/presentation";
import type { EnvironmentId, EnvironmentMachineKind } from "@t3tools/contracts";
import * as Arr from "effect/Array";
import * as Order from "effect/Order";

import { msg, part, plural } from "gt-react-native";

import { ENVIRONMENT_MACHINE_SYMBOLS } from "../../components/EnvironmentMachineSymbol";
import type { AppBarMenuItem } from "../../components/ui/AppBar.types";
import { m, type MessageResolver } from "../../i18n/messages";
import type { WorkspaceEnvironment } from "../../state/workspaceModel";

export interface HomeListFilterMenuEnvironment {
  readonly environmentId: EnvironmentId;
  readonly label: string;
  readonly icon: (typeof ENVIRONMENT_MACHINE_SYMBOLS)[EnvironmentMachineKind];
}

export function homeListFilterEnvironments(
  environments: ReadonlyArray<WorkspaceEnvironment>,
  machineByEnvironmentId: ReadonlyMap<EnvironmentId, EnvironmentMachineKind>,
) {
  return orderPinnedEnvironmentsFirst(
    Arr.sort(
      environments
        .filter((environment) => environment.isEnabled)
        .map((environment) => ({
          environmentId: environment.environmentId,
          label: environment.environmentLabel,
          icon: ENVIRONMENT_MACHINE_SYMBOLS[
            machineByEnvironmentId.get(environment.environmentId) ?? "server"
          ],
          connectionState: environment.connectionState,
          isPinned: environment.isPinned,
        })),
      Order.mapInput(Order.String, (environment: { readonly label: string }) => environment.label),
    ),
    (environment) => environment.isPinned,
  );
}

export interface HomeListFilterMenuProject {
  readonly key: string;
  readonly label: string;
}

/** "All projects", the one picked project's name, or how many are picked. */
export function homeListProjectFilterSummary(
  projects: ReadonlyArray<HomeListFilterMenuProject>,
  selectedProjectKeys: ReadonlyArray<string> | null,
  resolve: MessageResolver = m,
): string {
  if (selectedProjectKeys === null) return resolve(msg("All projects"));
  if (selectedProjectKeys.length === 1) {
    const project = projects.find((candidate) => candidate.key === selectedProjectKeys[0]);
    if (project) return project.label;
  }
  const count = selectedProjectKeys.length;
  return resolve(
    msg`${plural({ count }, { one: part`${{ count }} project`, other: part`${{ count }} projects` })}`,
  );
}

/** The age filter's label for a window in hours, or "Any time" for none. */
export function homeListActivityWindowLabel(
  hours: number | null,
  resolve: MessageResolver = m,
): string {
  if (hours === null) return resolve(msg("Any time"));
  if (hours < 24) {
    const count = hours;
    return resolve(
      msg`${plural({ count }, { "=1": "Last hour", other: part`Last ${{ count }} hours` })}`,
    );
  }
  if (hours < 168) {
    const count = Math.round(hours / 24);
    return resolve(
      msg`${plural({ count }, { "=1": "Last day", other: part`Last ${{ count }} days` })}`,
    );
  }
  return resolve(msg("Last week"));
}

export function buildHomeListFilterMenuItems(
  props: {
    readonly environments: ReadonlyArray<HomeListFilterMenuEnvironment>;
    readonly projects: ReadonlyArray<HomeListFilterMenuProject>;
    readonly selectedEnvironmentId: EnvironmentId | null;
    readonly selectedProjectKeys: ReadonlyArray<string> | null;
    readonly activityWithinHours: number | null;
    readonly activityWindowHours: ReadonlyArray<number>;
    /** Present while the Labs project grouping is on. */
    readonly projectGrouping?: {
      readonly grouped: boolean;
      readonly onToggle: () => void;
    };
    readonly onEnvironmentChange: (environmentId: EnvironmentId | null) => void;
    readonly onOpenProjectPicker: () => void;
    readonly onActivityWindowChange: (hours: number | null) => void;
    readonly onSelectThreads?: () => void;
  },
  resolve: MessageResolver = m,
): AppBarMenuItem[] {
  const items: AppBarMenuItem[] = [
    ...(props.onSelectThreads
      ? [
          {
            id: "select-threads",
            title: resolve(msg("Select threads")),
            icon: "checkmark.circle",
            onPress: props.onSelectThreads,
          },
        ]
      : []),
    ...(props.projectGrouping
      ? [
          {
            id: "group-by-project",
            title: resolve(msg("Group by project")),
            icon: "folder",
            selected: props.projectGrouping.grouped,
            onPress: props.projectGrouping.onToggle,
          },
        ]
      : []),
    {
      id: "environment",
      title: resolve(msg({ context: "filter menu heading" })`Environment`),
      items: [
        {
          id: "all-environments",
          title: resolve(msg("All environments")),
          selected: props.selectedEnvironmentId === null,
          onPress: () => props.onEnvironmentChange(null),
        },
        ...props.environments.map((environment) => ({
          id: `environment:${environment.environmentId}`,
          title: environment.label,
          icon: environment.icon,
          selected: props.selectedEnvironmentId === environment.environmentId,
          onPress: () => props.onEnvironmentChange(environment.environmentId),
        })),
      ],
    },
  ];

  if (props.projects.length > 0) {
    items.push({
      id: "projects",
      title: resolve(msg({ context: "filter menu item that opens the project picker" })`Projects…`),
      subtitle: homeListProjectFilterSummary(props.projects, props.selectedProjectKeys, resolve),
      icon: "folder",
      onPress: props.onOpenProjectPicker,
    });
  }

  items.push({
    id: "activity",
    title: resolve(
      msg({ context: "filter menu heading: hide threads with no recent activity" })`Activity`,
    ),
    items: [null, ...props.activityWindowHours].map((hours) => ({
      id: `activity:${hours ?? "any"}`,
      title: homeListActivityWindowLabel(hours, resolve),
      selected: props.activityWithinHours === hours,
      onPress: () => props.onActivityWindowChange(hours),
    })),
  });

  return items;
}

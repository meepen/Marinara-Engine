import { useSyncExternalStore, type ComponentType } from "react";
import { Puzzle, Sparkles, Sliders, Wrench, Zap, type LucideIcon } from "lucide-react";

export interface CharacterEditorExtensionTabMountContext {
  characterId: string;
}

export interface CharacterEditorExtensionTabDescriptor {
  id: string;
  label: string;
  icon?: string;
  group?: string;
  component?: ComponentType<CharacterEditorExtensionTabMountContext>;
  mount?: (container: HTMLElement, context: CharacterEditorExtensionTabMountContext) => void | (() => void);
}

export interface RegisteredCharacterEditorTab {
  key: string;
  tabId: string;
  extensionId: string;
  label: string;
  icon: LucideIcon;
  group?: string;
  component?: ComponentType<CharacterEditorExtensionTabMountContext>;
  mount?: CharacterEditorExtensionTabDescriptor["mount"];
}

const ICON_MAP: Record<string, LucideIcon> = {
  zap: Zap,
  sparkles: Sparkles,
  sliders: Sliders,
  wrench: Wrench,
  puzzle: Puzzle,
};

const listeners = new Set<() => void>();
let tabs: RegisteredCharacterEditorTab[] = [];

function emit() {
  for (const listener of listeners) listener();
}

export function registerCharacterEditorExtensionTab(
  extensionId: string,
  descriptor: CharacterEditorExtensionTabDescriptor,
): () => void {
  const id = String(descriptor?.id || "").trim();
  const label = String(descriptor?.label || "").trim();
  if (!id || !label || (typeof descriptor?.component !== "function" && typeof descriptor?.mount !== "function")) {
    throw new TypeError("registerCharacterEditorTab requires { id, label } and either component or mount");
  }
  const key = `${extensionId}:${id}`;
  const tabId = `ext:${extensionId}:${id}`;
  const icon = ICON_MAP[(descriptor.icon || "").toLowerCase()] ?? Puzzle;
  const entry: RegisteredCharacterEditorTab = {
    key,
    tabId,
    extensionId,
    label,
    icon,
    group: descriptor.group,
    component: descriptor.component,
    mount: descriptor.mount,
  };
  tabs = [...tabs.filter((t) => t.key !== key), entry];
  emit();
  return () => {
    const next = tabs.filter((t) => t.key !== key);
    if (next.length !== tabs.length) {
      tabs = next;
      emit();
    }
  };
}

export function removeCharacterEditorExtensionTabs(extensionId: string): void {
  const next = tabs.filter((t) => t.extensionId !== extensionId);
  if (next.length !== tabs.length) {
    tabs = next;
    emit();
  }
}

export function useCharacterEditorExtensionTabs(): readonly RegisteredCharacterEditorTab[] {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => tabs,
    () => tabs,
  );
}

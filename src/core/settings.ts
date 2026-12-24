import { StoreManager } from "@core/store-manager";
import type {
  SettingControl,
  SettingDefinition,
  SettingsField,
  SettingsGroup,
  SettingsValues,
} from "@root/types/settings";

export type SettingsOf<S> = S extends SettingsStore<infer T> ? T : never;

export class SettingsStore<T extends object> extends StoreManager<T> {
  constructor(
    private storageKey: string,
    private defaults: T,
    public readonly groups: SettingsGroup<T>[],
  ) {
    super(loadSettings(storageKey, defaults));
    this.subscribe((state) => this.persist(state));
  }

  public restoreDefaults(): void {
    this.reset({ ...this.defaults });
  }

  private persist(state: T): void {
    try {
      const changed = Object.entries(state).filter(([name, value]) => value !== this.defaults[name as keyof T]);
      if (changed.length === 0) localStorage.removeItem(this.storageKey);
      else localStorage.setItem(this.storageKey, JSON.stringify(Object.fromEntries(changed)));
    } catch {}
  }
}

export function defineSettings<D extends Record<string, SettingDefinition>>(
  storageKey: string,
  definitions: D,
): SettingsStore<SettingsValues<D>> {
  const defaults = Object.fromEntries(
    Object.entries(definitions).map(([key, definition]) => [key, definition.value]),
  ) as SettingsValues<D>;

  return new SettingsStore(storageKey, defaults, groupControls<SettingsValues<D>>(definitions));
}

export function groupControls<T extends object>(controls: Record<keyof T, SettingControl>): SettingsGroup<T>[] {
  const groups = new Map<string, SettingsGroup<T>>();

  for (const [key, control] of Object.entries<SettingControl>(controls)) {
    const group = groups.get(control.group) ?? { fields: [], title: control.group };
    group.fields.push(toField<T>(key, control));
    groups.set(control.group, group);
  }

  return [...groups.values()];
}

function toField<T>(key: string, { color, label, max, min, options, step }: SettingControl): SettingsField<T> {
  if (options) return { key, label, options, type: "select" } as SettingsField<T>;
  if (color) return { key, label, type: "color" } as SettingsField<T>;
  if (min !== undefined) return { key, label, max, min, step, type: "range" } as SettingsField<T>;
  return { key, label, type: "toggle" } as SettingsField<T>;
}

function loadSettings<T extends object>(key: string, defaults: T): T {
  try {
    const stored = JSON.parse(localStorage.getItem(key) ?? "{}") as Record<string, unknown>;
    return Object.fromEntries(
      Object.entries(defaults).map(([name, value]) => [name, typeof stored[name] === typeof value ? stored[name] : value]),
    ) as T;
  } catch {
    return { ...defaults };
  }
}

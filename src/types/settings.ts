type KeysOfType<T, V> = { [K in keyof T]: T[K] extends V ? K : never }[keyof T];

type ControlBase = { group: string; label: string };

export type SettingControl = ControlBase & {
  color?: true;
  max?: number;
  min?: number;
  options?: readonly string[];
  step?: number;
};

export type SettingDefinition =
  | (ControlBase & { max: number; min: number; step: number; value: number })
  | (ControlBase & { color: true; value: number })
  | (ControlBase & { options: readonly string[]; value: string })
  | (ControlBase & { value: boolean });

export type SettingsField<T> =
  | { key: KeysOfType<T, number>; label: string; max: number; min: number; step: number; type: "range" }
  | { key: KeysOfType<T, number>; label: string; type: "color" }
  | { key: KeysOfType<T, boolean>; label: string; type: "toggle" }
  | { key: KeysOfType<T, string>; label: string; options: readonly string[]; type: "select" };

export type SettingsGroup<T> = { fields: SettingsField<T>[]; title: string };

type Widen<V> = V extends number ? number : V extends boolean ? boolean : V;

export type SettingsValues<D extends Record<string, SettingDefinition>> = { [K in keyof D]: Widen<D[K]["value"]> };

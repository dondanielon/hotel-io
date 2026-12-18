import { StoreManager } from "@managers/store-manager";

type KeysOfType<T, V> = { [K in keyof T]: T[K] extends V ? K : never }[keyof T];

export type SettingsField<T> =
  | { key: KeysOfType<T, number>; label: string; max: number; min: number; step: number; type: "range" }
  | { key: KeysOfType<T, number>; label: string; type: "color" }
  | { key: KeysOfType<T, boolean>; label: string; type: "toggle" }
  | { key: KeysOfType<T, string>; label: string; options: string[]; type: "select" };

export type SettingsGroup<T> = { fields: SettingsField<T>[]; title: string };

type SettingsControl<T> = { field: SettingsField<T>; inputs: Array<HTMLInputElement | HTMLSelectElement> };

export class SettingsEditor<T extends object> {
  public readonly element: HTMLDivElement;

  private controls: SettingsControl<T>[] = [];
  private unsubscribe: () => void;

  constructor(
    private store: StoreManager<T>,
    groups: SettingsGroup<T>[],
  ) {
    this.element = document.createElement("div");
    this.element.className = "settings";
    this.element.replaceChildren(...groups.map((group) => this.createGroup(group)));
    this.sync(store.getState());
    this.unsubscribe = store.subscribe((state) => this.sync(state));
  }

  public dispose(): void {
    this.unsubscribe();
  }

  private createGroup(group: SettingsGroup<T>): HTMLElement {
    const section = document.createElement("fieldset");
    const legend = document.createElement("legend");

    legend.textContent = group.title;
    section.className = "group";
    section.append(legend, ...group.fields.map((field) => this.createField(field)));

    return section;
  }

  private createField(field: SettingsField<T>): HTMLElement {
    const row = document.createElement("label");
    const name = document.createElement("span");
    const inputs = this.createInputs(field);

    name.textContent = field.label;
    row.className = `field field-${field.type}`;
    row.append(name, ...inputs);
    this.controls.push({ field, inputs });

    return row;
  }

  private createInputs(field: SettingsField<T>): Array<HTMLInputElement | HTMLSelectElement> {
    if (field.type === "select") {
      const select = document.createElement("select");
      select.append(...field.options.map((option) => new Option(option, option)));
      select.addEventListener("change", () => this.set(field.key, select.value));
      return [select];
    }

    if (field.type === "toggle") {
      const checkbox = this.createInput("checkbox");
      checkbox.addEventListener("change", () => this.set(field.key, checkbox.checked));
      return [checkbox];
    }

    if (field.type === "color") {
      const picker = this.createInput("color");
      picker.addEventListener("input", () => this.set(field.key, parseInt(picker.value.slice(1), 16)));
      return [picker];
    }

    const range = this.createInput("range");
    const number = this.createInput("number");

    range.min = String(field.min);
    range.max = String(field.max);
    range.step = String(field.step);
    number.step = String(field.step);

    for (const input of [range, number]) {
      input.addEventListener("input", () => {
        const value = Number(input.value);
        if (input.value !== "" && Number.isFinite(value)) this.set(field.key, value);
      });
    }

    return [range, number];
  }

  private createInput(type: string): HTMLInputElement {
    const input = document.createElement("input");
    input.type = type;
    return input;
  }

  private set(key: keyof T, value: unknown): void {
    this.store.update(key, value as T[keyof T]);
  }

  private sync(state: T): void {
    const active = (this.element.getRootNode() as Document | ShadowRoot).activeElement;

    for (const { field, inputs } of this.controls) {
      const value: unknown = state[field.key];

      for (const input of inputs) {
        if (input === active && input.type === "number") continue;
        if (input instanceof HTMLInputElement && input.type === "checkbox") input.checked = Boolean(value);
        else if (field.type === "color") input.value = `#${Number(value).toString(16).padStart(6, "0")}`;
        else input.value = String(value);
      }
    }
  }
}

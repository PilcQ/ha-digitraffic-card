import { LitElement, css, html, nothing } from "lit";
import { INTEGRATION } from "./incidents";
import { localizer, resolveLanguage, type LocalizeKey } from "./localize";
import { CATEGORIES, type DigitrafficCardConfig, type HomeAssistant } from "./types";
import { register } from "./register";

const DEFAULT_VALUES = {
  types: [...CATEGORIES],
  max_rows: 5,
  show_map: true,
  map_height: 220,
  show_home: true,
  show_people: false,
  touch_pan: "one_finger",
  theme: "auto",
  language: "auto",
};

const MAP_OPTIONS = ["people", "map_height", "touch_pan", "theme", "tile_url"];

export function editorSchema(t: (key: LocalizeKey) => string) {
  return [
    {
      name: "entity",
      selector: { entity: { filter: [{ integration: INTEGRATION, domain: "sensor" }] } },
    },
    { name: "title", selector: { text: {} } },
    {
      name: "types",
      selector: {
        select: {
          multiple: true,
          mode: "list",
          options: CATEGORIES.map((c) => ({ value: c, label: t(`category.${c}`) })),
        },
      },
    },
    {
      type: "grid",
      name: "",
      schema: [
        { name: "max_rows", selector: { number: { min: 1, max: 50, mode: "box" } } },
        {
          name: "language",
          selector: {
            select: {
              mode: "dropdown",
              options: (["auto", "fi", "en"] as const).map((l) => ({
                value: l,
                label: t(`editor.language.${l}`),
              })),
            },
          },
        },
      ],
    },
    {
      type: "grid",
      name: "",
      schema: [
        { name: "show_map", selector: { boolean: {} } },
        { name: "show_home", selector: { boolean: {} } },
        { name: "show_people", selector: { boolean: {} } },
      ],
    },
    { name: "people", selector: { entity: { multiple: true, filter: [{ domain: "person" }] } } },
    {
      name: "map_height",
      selector: {
        number: { min: 100, max: 600, step: 10, mode: "slider", unit_of_measurement: "px" },
      },
    },
    {
      name: "touch_pan",
      selector: {
        select: {
          mode: "dropdown",
          options: (["one_finger", "two_fingers"] as const).map((v) => ({
            value: v,
            label: t(`editor.touch_pan.${v}`),
          })),
        },
      },
    },
    {
      name: "theme",
      selector: {
        select: {
          mode: "dropdown",
          options: (["auto", "light", "dark"] as const).map((v) => ({
            value: v,
            label: t(`editor.theme.${v}`),
          })),
        },
      },
    },
    { name: "tile_url", selector: { text: { type: "url" } } },
  ];
}

export class DigitrafficCardEditor extends LitElement {
  static override properties = {
    hass: { attribute: false },
    _config: { state: true },
  };

  hass?: HomeAssistant;
  private _config?: DigitrafficCardConfig;

  setConfig(config: DigitrafficCardConfig): void {
    this._config = config;
  }

  protected override render() {
    if (!this.hass || !this._config) return nothing;
    const t = localizer(resolveLanguage(this.hass, this._config.language));
    const data = { ...DEFAULT_VALUES, ...this._config };
    const schema = editorSchema(t).filter(
      (s) =>
        (!MAP_OPTIONS.includes(s.name) || data.show_map !== false) &&
        (s.name !== "people" || data.show_people === true),
    );
    return html`
      <ha-form
        .hass=${this.hass}
        .data=${data}
        .schema=${schema}
        .computeLabel=${(s: { name: string }) => t(`editor.${s.name}` as LocalizeKey)}
        .computeHelper=${(s: { name: string }) =>
          s.name === "touch_pan" || s.name === "people" ? t(`editor.${s.name}.help`) : undefined}
        @value-changed=${this._valueChanged}
      ></ha-form>
    `;
  }

  private _valueChanged(ev: CustomEvent<{ value: Record<string, unknown> }>): void {
    ev.stopPropagation();
    const value = { ...ev.detail.value };
    // Keep the YAML short: drop values that equal the defaults.
    for (const [key, def] of Object.entries(DEFAULT_VALUES)) {
      if (JSON.stringify(value[key]) === JSON.stringify(def)) delete value[key];
    }
    if (!value.title) delete value.title;
    if (!value.tile_url) delete value.tile_url;
    if (!(value.people as string[] | undefined)?.length) delete value.people;
    const config = { ...value, type: this._config?.type ?? "custom:digitraffic-card" };
    this.dispatchEvent(
      new CustomEvent("config-changed", { detail: { config }, bubbles: true, composed: true }),
    );
  }

  static override styles = css`
    :host {
      display: block;
    }
  `;
}

register("digitraffic-card-editor", DigitrafficCardEditor);

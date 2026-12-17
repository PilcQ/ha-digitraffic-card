import { LitElement, css, html, nothing, type PropertyValues, type TemplateResult } from "lit";
import {
  areaOf,
  CATEGORY_STYLE,
  collectIncidents,
  durationLabel,
  estimatedLabel,
  findAreaSensors,
  formatDistance,
  KIND_ICONS,
  mapBounds,
  roadLabel,
  shortTitle,
  summary,
} from "./incidents";
import { localizer, resolveLanguage, type LocalizeFunc, type LocalizeKey } from "./localize";
import { ensureHaMap, fitMap, focusOnMap } from "./map";
import type { DigitrafficCardConfig, HomeAssistant, Incident } from "./types";
import "./editor";

declare const __VERSION__: string;
export const CARD_VERSION = __VERSION__;

export const DEFAULTS = {
  max_rows: 5,
  show_map: true,
  map_height: 220,
  show_home: true,
} as const;

export class DigitrafficCard extends LitElement {
  static override properties = {
    hass: { attribute: false },
    _config: { state: true },
    _expanded: { state: true },
    _mapReady: { state: true },
    _showAll: { state: true },
  };

  hass?: HomeAssistant;
  private _config?: DigitrafficCardConfig;
  private _expanded?: string;
  private _mapReady = false;
  private _showAll = false;
  private _mapEl?: HTMLElement & Record<string, unknown>;

  static getConfigElement(): HTMLElement {
    return document.createElement("digitraffic-card-editor");
  }

  static getStubConfig(hass: HomeAssistant): Partial<DigitrafficCardConfig> {
    const [entity] = findAreaSensors(hass);
    return entity ? { entity } : {};
  }

  setConfig(config: DigitrafficCardConfig): void {
    if (!config) throw new Error("Invalid configuration");
    if (config.entity && !config.entity.startsWith("sensor.")) {
      throw new Error("entity must be the Digitraffic incident sensor (sensor.*)");
    }
    this._config = { ...config };
  }

  getCardSize(): number {
    const rows = Math.min(this._incidents().length || 1, this._maxRows);
    const map = this._showMap ? Math.ceil(this._mapHeight / 50) : 0;
    return 1 + map + rows;
  }

  getGridOptions() {
    return { columns: 12, min_columns: 6, min_rows: 2 };
  }

  private get _maxRows(): number {
    return Math.max(1, this._config?.max_rows ?? DEFAULTS.max_rows);
  }

  private get _showMap(): boolean {
    return this._config?.show_map ?? DEFAULTS.show_map;
  }

  private get _mapHeight(): number {
    return this._config?.map_height ?? DEFAULTS.map_height;
  }

  private get _lang(): "fi" | "en" {
    return resolveLanguage(this.hass, this._config?.language);
  }

  private get _t(): LocalizeFunc {
    return localizer(this._lang);
  }

  private _incidents(): Incident[] {
    if (!this.hass || !this._config) return [];
    return collectIncidents(this.hass, this._config);
  }

  override connectedCallback(): void {
    super.connectedCallback();
    if (this._showMap && !this._mapReady) {
      void ensureHaMap().then((ok) => (this._mapReady = ok));
    }
  }

  override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (changed.has("_config") && this._showMap && !this._mapReady) {
      void ensureHaMap().then((ok) => (this._mapReady = ok));
    }
    this._updateMap();
  }

  private _mapEntities(incidents: Incident[]) {
    const pins = incidents
      .filter((i) => i.latitude !== null && i.longitude !== null)
      .map((i) => ({
        entity_id: i.entityId,
        color: CATEGORY_STYLE[i.category].color,
        // Show what is happening (accident, roadwork…) instead of the name's initials.
        label_mode: "icon",
      }));
    const showHome = this._config?.show_home ?? DEFAULTS.show_home;
    return showHome && this.hass?.states["zone.home"]
      ? // focus: false keeps home from pulling the view away from the area.
        [{ entity_id: "zone.home", color: "var(--primary-color)", focus: false }, ...pins]
      : pins;
  }

  private _fitRetry?: ReturnType<typeof setTimeout>;

  private _updateMap(): void {
    const map = this.renderRoot.querySelector("ha-map") as
      (HTMLElement & Record<string, unknown>) | null;
    if (!map || !this.hass) return;
    this._mapEl = map;
    map.hass = this.hass;
    const incidents = this._incidents();
    const entities = this._mapEntities(incidents);
    const key = JSON.stringify(entities);
    if (map.dataset.entities !== key) {
      map.dataset.entities = key;
      map.entities = entities;
    }
    this._fit(map, mapBounds(areaOf(this.hass, this._config?.entity), incidents));
  }

  /** Show the card's own area. Refit only when the area or the pins change. */
  private _fit(
    map: HTMLElement & Record<string, unknown>,
    bounds: ReturnType<typeof mapBounds>,
    attempt = 0,
  ): void {
    clearTimeout(this._fitRetry);
    if (!bounds) return;
    const key = JSON.stringify(bounds);
    if (map.dataset.bounds === key) return;
    if (fitMap(map, bounds)) {
      map.dataset.bounds = key;
    } else if (attempt < 40) {
      // Leaflet loads after the element is created.
      this._fitRetry = setTimeout(() => this._fit(map, bounds, attempt + 1), 250);
    }
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    clearTimeout(this._fitRetry);
  }

  private _toggle(incident: Incident): void {
    const opening = this._expanded !== incident.id;
    this._expanded = opening ? incident.id : undefined;
    if (opening && this._mapEl && incident.latitude !== null && incident.longitude !== null) {
      focusOnMap(this._mapEl, incident.entityId, incident.latitude, incident.longitude);
    }
  }

  private _moreInfo(ev: Event, entityId: string): void {
    ev.stopPropagation();
    this.dispatchEvent(
      new CustomEvent("hass-more-info", { detail: { entityId }, bubbles: true, composed: true }),
    );
  }

  protected override render(): TemplateResult | typeof nothing {
    if (!this._config || !this.hass) return nothing;
    const t = this._t;
    const { entity } = this._config;

    if (entity && !this.hass.states[entity]) {
      return html`<ha-card><div class="warning">${t("entity_missing", { entity })}</div></ha-card>`;
    }

    const incidents = this._incidents();
    const shown = this._showAll ? incidents : incidents.slice(0, this._maxRows);
    const hidden = incidents.length - shown.length;
    const title = this._config.title ?? t("title");

    return html`
      <ha-card>
        <div class="header">
          <div class="title">${title}</div>
          ${incidents.length ? html`<div class="summary">${summary(incidents, t)}</div>` : nothing}
        </div>
        ${
          this._showMap && this._mapReady
            ? html`<ha-map
                style="height:${this._mapHeight}px"
                .autoFit=${!areaOf(this.hass, this._config.entity)}
                .fitZones=${false}
              ></ha-map>`
            : nothing
        }
        ${
          incidents.length
            ? html`<ul class="list" role="list">
                ${shown.map((i) => this._renderRow(i, t))}
              </ul>`
            : html`<div class="empty">
                <ha-icon icon="mdi:check-circle-outline"></ha-icon>${t("no_incidents")}
              </div>`
        }
        ${
          hidden > 0
            ? html`<button class="more" @click=${() => (this._showAll = true)}>
                ${t("more", { count: hidden })}
              </button>`
            : nothing
        }
      </ha-card>
    `;
  }

  private _renderRow(incident: Incident, t: LocalizeFunc): TemplateResult {
    const style = CATEGORY_STYLE[incident.category];
    const expanded = this._expanded === incident.id;
    const kindLabel = t(`kind.${incident.kind}` as LocalizeKey);
    const meta = [
      kindLabel,
      roadLabel(incident.road, this._lang, t),
      durationLabel(incident, t),
      formatDistance(incident.distanceKm, this._lang),
    ].filter(Boolean);

    return html`
      <li class="row ${expanded ? "expanded" : ""}" style="--incident-color:${style.color}">
        <button
          class="row-main"
          aria-expanded=${expanded ? "true" : "false"}
          title=${kindLabel}
          @click=${() => this._toggle(incident)}
        >
          <span class="badge"><ha-icon .icon=${KIND_ICONS[incident.kind]}></ha-icon></span>
          <span class="text">
            <span class="row-title" title=${incident.title}>${shortTitle(incident.title)}</span>
            <span class="meta">${meta.join(" · ")}</span>
          </span>
          <ha-icon class="chevron" icon="mdi:chevron-down"></ha-icon>
        </button>
        ${expanded ? this._renderDetails(incident, t) : nothing}
      </li>
    `;
  }

  private _renderDetails(incident: Incident, t: LocalizeFunc): TemplateResult {
    const locale = this._lang === "fi" ? "fi-FI" : "en-GB";
    const fmt = (d: Date) => d.toLocaleString(locale, { dateStyle: "short", timeStyle: "short" });
    const estimated = estimatedLabel(incident, t);
    const item = (label: string, value: string | TemplateResult | null | undefined) =>
      value
        ? html`<dt>${label}</dt>
            <dd>${value}</dd>`
        : nothing;

    return html`
      <div class="details">
        <dl>
          ${item(t("detail.description"), incident.description)}
          ${item(t("detail.municipality"), incident.municipality)}
          ${item(
            t("detail.features"),
            incident.features.length
              ? html`<ul>
                  ${incident.features.map((f) => html`<li>${f}</li>`)}
                </ul>`
              : null,
          )}
          ${item(t("detail.detour"), incident.detour)} ${item(t("detail.estimated"), estimated)}
          ${item(t("detail.start"), incident.startTime ? fmt(incident.startTime) : null)}
          ${item(t("detail.end"), incident.endTime ? fmt(incident.endTime) : null)}
          ${item(
            t("detail.comment"),
            incident.comment && incident.comment !== incident.detour ? incident.comment : null,
          )}
        </dl>
        <button class="link" @click=${(ev: Event) => this._moreInfo(ev, incident.entityId)}>
          ${t("more_info")}
        </button>
      </div>
    `;
  }

  static override styles = css`
    :host {
      display: block;
    }
    ha-card {
      overflow: hidden;
      height: 100%;
    }
    .header {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      justify-content: space-between;
      gap: 4px 12px;
      padding: 12px 16px 8px;
    }
    .title {
      font-size: var(--ha-card-header-font-size, 1.25rem);
      font-weight: 500;
      color: var(--ha-card-header-color, var(--primary-text-color));
    }
    .summary {
      color: var(--secondary-text-color);
      font-size: 0.875rem;
    }
    ha-map {
      display: block;
      width: 100%;
    }
    .list {
      list-style: none;
      margin: 0;
      padding: 4px 0;
    }
    .row + .row {
      border-top: 1px solid var(--divider-color);
    }
    button {
      font: inherit;
      color: inherit;
      background: none;
      border: 0;
      cursor: pointer;
    }
    .row-main {
      display: flex;
      align-items: center;
      gap: 12px;
      width: 100%;
      padding: 8px 16px;
      text-align: start;
    }
    .row-main:hover,
    .row-main:focus-visible {
      background: var(--secondary-background-color);
      outline: none;
    }
    .badge {
      flex: none;
      display: flex;
      align-items: center;
      justify-content: center;
      width: 36px;
      height: 36px;
      border-radius: 50%;
      color: var(--incident-color);
      background: color-mix(in srgb, var(--incident-color) 18%, transparent);
    }
    .text {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
    }
    .row-title {
      font-weight: 500;
      overflow: hidden;
      text-overflow: ellipsis;
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
    }
    .expanded .row-title {
      display: block;
    }
    .meta {
      color: var(--secondary-text-color);
      font-size: 0.875rem;
    }
    .chevron {
      flex: none;
      color: var(--secondary-text-color);
      transition: transform 0.2s;
    }
    .expanded .chevron {
      transform: rotate(180deg);
    }
    .details {
      padding: 0 16px 12px 64px;
      font-size: 0.875rem;
    }
    dl {
      display: grid;
      grid-template-columns: max-content 1fr;
      gap: 4px 12px;
      margin: 0;
    }
    dt {
      color: var(--secondary-text-color);
    }
    dd {
      margin: 0;
      overflow-wrap: anywhere;
    }
    dd.text {
      white-space: pre-line;
    }
    dd ul {
      margin: 0;
      padding-inline-start: 16px;
    }
    .link,
    .more {
      color: var(--primary-color);
      font-weight: 500;
      padding: 8px 0 0;
    }
    .more {
      display: block;
      width: 100%;
      padding: 8px 16px 12px;
      text-align: center;
    }
    .empty,
    .warning {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 8px 16px 16px;
      color: var(--secondary-text-color);
    }
    .empty ha-icon {
      color: var(--success-color, #43a047);
    }
    .warning {
      color: var(--error-color);
      padding-top: 16px;
    }
    @media (max-width: 450px) {
      .details {
        padding-inline-start: 16px;
      }
    }
  `;
}

if (!customElements.get("digitraffic-card")) {
  customElements.define("digitraffic-card", DigitrafficCard);
}

declare global {
  interface Window {
    customCards?: Array<Record<string, unknown>>;
  }
}

window.customCards = window.customCards ?? [];
if (!window.customCards.some((c) => c.type === "digitraffic-card")) {
  window.customCards.push({
    type: "digitraffic-card",
    name: "Digitraffic",
    description: localizer(resolveLanguage(undefined))("description"),
    preview: true,
    documentationURL: "https://github.com/PilcQ/ha-digitraffic-card",
  });
}

console.info(
  `%c DIGITRAFFIC-CARD %c ${CARD_VERSION} `,
  "color:#fff;background:#db4437;font-weight:700",
  "color:#db4437;background:#fff;font-weight:700",
);

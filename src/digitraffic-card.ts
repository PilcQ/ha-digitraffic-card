import { LitElement, css, html, nothing, type TemplateResult } from "lit";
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
import { type DigitrafficOsmMap, type MapInfo, type MapMarker } from "./osm-map";
import "./osm-map";
import { collectPeople, initials, isPerson } from "./people";
import type { DigitrafficCardConfig, HomeAssistant, Incident } from "./types";
import "./editor";
import { register } from "./register";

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
    _showAll: { state: true },
  };

  hass?: HomeAssistant;
  private _config?: DigitrafficCardConfig;
  private _expanded?: string;
  private _showAll = false;
  /** The map over the whole screen, while it is open. */
  private _fullMap?: DigitrafficOsmMap;
  private _scrollTimer?: ReturnType<typeof setTimeout>;
  private _personTimer?: ReturnType<typeof setTimeout>;

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    clearTimeout(this._scrollTimer);
    clearTimeout(this._personTimer);
    this._personTimer = undefined;
    this._closeFullMap();
  }

  protected override updated(): void {
    if (!this._fullMap) return;
    if (this._showMap && this.hass) this._updateFullMap();
    else this._closeFullMap();
  }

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

  private _markers(incidents: Incident[]): MapMarker[] {
    const t = this._t;
    const pins: MapMarker[] = incidents
      .filter((i) => i.latitude !== null && i.longitude !== null)
      .map((i) => ({
        id: i.id,
        latitude: i.latitude as number,
        longitude: i.longitude as number,
        // Show what is happening (accident, roadwork…) on the pin.
        icon: KIND_ICONS[i.kind],
        color: CATEGORY_STYLE[i.category].color,
        label: `${t(`kind.${i.kind}` as LocalizeKey)}: ${shortTitle(i.title)}`,
      }));
    // Like home, people are drawn but never fitted: a moving phone must not move the map.
    for (const person of collectPeople(this.hass!, this._config!)) {
      pins.push({
        id: person.entityId,
        latitude: person.latitude,
        longitude: person.longitude,
        icon: "",
        color: "var(--primary-color, #03a9f4)",
        label: `${person.name}: ${person.place}`,
        person: { initials: initials(person.name), picture: person.picture },
      });
    }
    const home = this.hass?.states["zone.home"];
    const showHome = this._config?.show_home ?? DEFAULTS.show_home;
    const lat = Number(home?.attributes.latitude);
    const lon = Number(home?.attributes.longitude);
    if (!showHome || !home || !Number.isFinite(lat) || !Number.isFinite(lon)) return pins;
    // Home is drawn but never fitted, so a card for Inari still shows Inari.
    const homeMarker: MapMarker = {
      id: "zone.home",
      latitude: lat,
      longitude: lon,
      icon: "mdi:home",
      color: "var(--primary-color, #03a9f4)",
      label: String(home.attributes.friendly_name ?? "Home"),
      home: true,
    };
    return [homeMarker, ...pins];
  }

  private _darkMap(): boolean {
    const theme = this._config?.theme ?? "auto";
    if (theme === "dark") return true;
    if (theme === "light") return false;
    return Boolean(this.hass?.themes?.darkMode);
  }

  /** A tapped pin opens its row in the list. */
  private _onMarker(ev: CustomEvent<{ id: string }>): void {
    if (isPerson(ev.detail.id)) {
      this._onPerson(ev.detail.id);
      return;
    }
    const incidents = this._incidents();
    const index = incidents.findIndex((i) => i.id === ev.detail.id);
    if (index < 0) return;
    if (index >= this._maxRows) this._showAll = true;
    this._expanded = ev.detail.id;
    clearTimeout(this._scrollTimer);
    // The full screen map hides the list and shows the details itself.
    if (this._fullMap) return;
    // Wait for a possible second tap: a double tap zooms, so the map must not move away.
    this._scrollTimer = setTimeout(
      () =>
        this.renderRoot
          .querySelector(".row.expanded")
          ?.scrollIntoView?.({ block: "nearest", behavior: "smooth" }),
      450,
    );
  }

  /** A tapped person opens Home Assistant's own dialog, or the panel on the full screen map. */
  private _onPerson(entityId: string): void {
    if (this._fullMap) {
      this._expanded = entityId;
      return;
    }
    // A second tap makes it a double tap, which zooms: then no dialog may cover the map.
    const second = this._personTimer !== undefined;
    clearTimeout(this._personTimer);
    this._personTimer = second
      ? undefined
      : setTimeout(() => {
          this._personTimer = undefined;
          this._moreInfo(entityId);
        }, 450);
  }

  private get _cardMap(): DigitrafficOsmMap | null {
    return this.renderRoot.querySelector("digitraffic-osm-map");
  }

  /**
   * The map over the whole screen, where one finger moves it. It lives on the
   * page body, outside the dashboard, so no card layout can clip it.
   */
  private _openFullMap(): void {
    const source = this._cardMap;
    if (this._fullMap || !source) return;
    const map = document.createElement("digitraffic-osm-map") as DigitrafficOsmMap;
    map.full = true;
    map.copyViewFrom(source);
    map.addEventListener("marker-select", (ev) =>
      this._onMarker(ev as CustomEvent<{ id: string }>),
    );
    map.addEventListener("marker-clear", () => (this._expanded = undefined));
    map.addEventListener("fullscreen-toggle", () => this._closeFullMap());
    this._fullMap = map;
    this._updateFullMap();
    document.body.appendChild(map);
    void map.updateComplete.then(() => map.focus());
  }

  private _closeFullMap(): void {
    if (!this._fullMap) return;
    this._fullMap.remove();
    this._fullMap = undefined;
    if (isPerson(this._expanded)) this._expanded = undefined;
    this._cardMap?.focus({ preventScroll: true });
  }

  private _updateFullMap(): void {
    const incidents = this._incidents();
    const selected = incidents.find((i) => i.id === this._expanded);
    Object.assign(this._fullMap!, this._mapProps(incidents, this._t), {
      info: selected ? this._mapInfo(selected, this._t) : this._personInfo(),
    });
  }

  private _personInfo(): MapInfo | null {
    if (!isPerson(this._expanded)) return null;
    const person = collectPeople(this.hass!, this._config!).find(
      (p) => p.entityId === this._expanded,
    );
    return person ? { title: person.name, lines: [person.place] } : null;
  }

  /** The tapped incident in a few lines, for the full screen map. */
  private _mapInfo(incident: Incident, t: LocalizeFunc): MapInfo {
    const labelled = (key: LocalizeKey, value: string | null) => value && `${t(key)}: ${value}`;
    return {
      title: shortTitle(incident.title),
      lines: [
        this._meta(incident, t),
        incident.description,
        labelled("detail.estimated", estimatedLabel(incident, t)),
        labelled("detail.detour", incident.detour),
      ].filter((line): line is string => Boolean(line)),
    };
  }

  private _toggle(incident: Incident): void {
    const opening = this._expanded !== incident.id;
    this._expanded = opening ? incident.id : undefined;
    const map = this._cardMap;
    if (opening && map && incident.latitude !== null && incident.longitude !== null) {
      map.focusOn(incident.latitude, incident.longitude);
    }
  }

  private _moreInfo(entityId: string): void {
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
        ${this._showMap ? this._renderMap(incidents, t) : nothing}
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

  /** What the map in the card and the full screen map both show. */
  private _mapProps(incidents: Incident[], t: LocalizeFunc) {
    const area = areaOf(this.hass!, this._config?.entity);
    return {
      markers: this._markers(incidents),
      bounds: mapBounds(area, incidents),
      circle: area,
      selected: this._expanded,
      tileUrl: this._config?.tile_url,
      dark: this._darkMap(),
      labels: {
        zoomIn: t("map.zoom_in"),
        zoomOut: t("map.zoom_out"),
        recenter: t("map.recenter"),
        fullscreen: t("map.fullscreen"),
        close: t("map.close"),
      },
    };
  }

  private _renderMap(incidents: Incident[], t: LocalizeFunc): TemplateResult {
    const map = this._mapProps(incidents, t);
    return html`<digitraffic-osm-map
      style="height:${this._mapHeight}px"
      .markers=${map.markers}
      .bounds=${map.bounds}
      .circle=${map.circle}
      .selected=${map.selected}
      .tileUrl=${map.tileUrl}
      .dark=${map.dark}
      .labels=${map.labels}
      .oneFinger=${this._config?.touch_pan !== "two_fingers"}
      @marker-select=${this._onMarker}
      @fullscreen-toggle=${this._openFullMap}
    ></digitraffic-osm-map>`;
  }

  /** Kind, road, duration and distance on one line. */
  private _meta(incident: Incident, t: LocalizeFunc): string {
    return [
      t(`kind.${incident.kind}` as LocalizeKey),
      roadLabel(incident.road, this._lang, t),
      durationLabel(incident, t),
      formatDistance(incident.distanceKm, this._lang),
    ]
      .filter(Boolean)
      .join(" · ");
  }

  private _renderRow(incident: Incident, t: LocalizeFunc): TemplateResult {
    const style = CATEGORY_STYLE[incident.category];
    const expanded = this._expanded === incident.id;
    const kindLabel = t(`kind.${incident.kind}` as LocalizeKey);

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
            <span class="meta">${this._meta(incident, t)}</span>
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
        <button class="link" @click=${() => this._moreInfo(incident.entityId)}>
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
    digitraffic-osm-map {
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

register("digitraffic-card", DigitrafficCard);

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
    documentationURL: "https://github.com/PilcQ/ha-digitraffic",
  });
}

console.info(
  `%c DIGITRAFFIC-CARD %c ${CARD_VERSION} `,
  "color:#fff;background:#db4437;font-weight:700",
  "color:#db4437;background:#fff;font-weight:700",
);

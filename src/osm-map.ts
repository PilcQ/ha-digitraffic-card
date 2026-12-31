import { LitElement, css, html, nothing, svg, type PropertyValues } from "lit";
import { repeat } from "lit/directives/repeat.js";
import type { Bounds } from "./incidents";
import { register } from "./register";

/**
 * A small OpenStreetMap map drawn by the card itself: plain Web Mercator
 * tiles and HTML markers, no map library. The same approach as the
 * Baltic Marine vessel map, so both cards look and behave alike.
 */

export const TILE = 256;
export const MIN_ZOOM = 3;
export const MAX_ZOOM = 18;
export const FOCUS_ZOOM = 13;
export const OSM_TILES = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const EARTH_CIRCUMFERENCE = 40075016.686;
const FIT_PADDING = 24;
/** Two taps this close in time (ms) and place (px) are a double tap. */
const DOUBLE_TAP_MS = 400;
const DOUBLE_TAP_PX = 24;
/** Pixels between the centres of a person and the marker next to it: a slight overlap is fine. */
const PERSON_GAP = 24;
/** Where a person may be drawn: the real place, then around it one and two steps away. */
const PERSON_OFFSETS = [0, 1, 2].flatMap((ring) =>
  Array.from({ length: ring ? ring * 8 : 1 }, (_, i) => {
    const angle = (i / (ring * 8 || 1)) * 2 * Math.PI;
    const r = ring * (PERSON_GAP + 1);
    return [Math.round(r * Math.cos(angle)), Math.round(r * Math.sin(angle))] as const;
  }),
);

export interface MapMarker {
  id: string;
  latitude: number;
  longitude: number;
  icon: string;
  color: string;
  label: string;
  home?: boolean;
  /** A person: the picture, or the initials when there is none. */
  person?: { initials: string; picture?: string };
}

export interface MapCircle {
  latitude: number;
  longitude: number;
  radiusKm: number;
}

/** What was tapped, shown on the full screen map where the list is hidden. */
export interface MapInfo {
  title: string;
  lines: string[];
}

interface View {
  lat: number;
  lon: number;
  z: number;
}

const clampZoom = (z: number) => Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, z));
const worldSize = (z: number) => TILE * 2 ** z;

/** Latitude/longitude -> world pixels at zoom z. */
export function project(lat: number, lon: number, z: number): { x: number; y: number } {
  const s = worldSize(z);
  const phi = (Math.max(-85, Math.min(85, lat)) * Math.PI) / 180;
  return {
    x: ((lon + 180) / 360) * s,
    y: ((1 - Math.log(Math.tan(phi) + 1 / Math.cos(phi)) / Math.PI) / 2) * s,
  };
}

/** World pixels at zoom z -> latitude/longitude. */
export function unproject(x: number, y: number, z: number): { lat: number; lon: number } {
  const s = worldSize(z);
  const n = Math.PI - (2 * Math.PI * y) / s;
  return { lat: (180 / Math.PI) * Math.atan(Math.sinh(n)), lon: (x / s) * 360 - 180 };
}

/** Screen pixels per metre at a latitude and zoom. */
export const pxPerMetre = (lat: number, z: number) =>
  worldSize(z) / (EARTH_CIRCUMFERENCE * Math.cos((lat * Math.PI) / 180));

/**
 * The centre and the zoom that shows the bounds in w x h pixels. The zoom
 * need not be whole (tiles are scaled), so an area fills the map snugly.
 */
export function fitView(bounds: Bounds, w: number, h: number, maxZoom = FOCUS_ZOOM): View {
  const [[south, west], [north, east]] = bounds;
  const a = project(north, west, 0);
  const b = project(south, east, 0);
  const centre = unproject((a.x + b.x) / 2, (a.y + b.y) / 2, 0);
  const availW = Math.max(32, w - 2 * FIT_PADDING);
  const availH = Math.max(32, h - 2 * FIT_PADDING);
  const dx = Math.max(b.x - a.x, 1e-9);
  const dy = Math.max(b.y - a.y, 1e-9);
  const z = Math.log2(Math.min(availW / dx, availH / dy));
  // Quarter steps keep the tiles sharp enough and the view stable.
  const snapped = Math.floor(z * 4) / 4;
  return { lat: centre.lat, lon: centre.lon, z: clampZoom(Math.min(snapped, maxZoom)) };
}

/**
 * Moves people off whatever they would cover or hide under (home, incidents and
 * each other), as a family at home shares one spot. The nearest free place at most
 * two steps away wins, so nobody drifts far from the real location; zooming in
 * separates the markers.
 */
export function spreadPeople<T extends { person?: boolean; x: number; y: number }>(
  markers: T[],
): T[] {
  const placed = markers.filter((m) => !m.person).map(({ x, y }) => ({ x, y }));
  const room = (x: number, y: number) =>
    Math.min(Infinity, ...placed.map((p) => Math.hypot(p.x - x, p.y - y)));
  return markers.map((m) => {
    if (!m.person) return m;
    const places = PERSON_OFFSETS.map(([dx, dy]) => ({ x: m.x + dx, y: m.y + dy }));
    const spot =
      places.find((p) => room(p.x, p.y) >= PERSON_GAP) ??
      // No free place: the one with the most room.
      places.reduce((best, p) => (room(p.x, p.y) > room(best.x, best.y) ? p : best));
    placed.push(spot);
    return { ...m, ...spot };
  });
}

/** The tile address: {z}/{x}/{y}, and {s} for servers with a, b and c subdomains. */
export function tileSrc(template: string, z: number, x: number, y: number): string {
  return template
    .replace("{z}", String(z))
    .replace("{x}", String(x))
    .replace("{y}", String(y))
    .replace("{s}", "abc"[(x + y) % 3]);
}

export class DigitrafficOsmMap extends LitElement {
  static override properties = {
    markers: { attribute: false },
    bounds: { attribute: false },
    circle: { attribute: false },
    selected: { attribute: false },
    tileUrl: { attribute: false },
    dark: { type: Boolean },
    full: { type: Boolean, reflect: true },
    oneFinger: { type: Boolean, reflect: true, attribute: "one-finger" },
    info: { attribute: false },
    labels: { attribute: false },
    _view: { state: true },
    _size: { state: true },
  };

  markers: MapMarker[] = [];
  bounds: Bounds | null = null;
  circle: MapCircle | null = null;
  selected?: string;
  tileUrl?: string;
  dark = false;
  /** Over the whole screen: one finger moves the map, and `info` is shown on it. */
  full = false;
  /** In the card on a phone: one finger moves the map instead of scrolling the page. */
  oneFinger = true;
  info: MapInfo | null = null;
  labels = {
    zoomIn: "Zoom in",
    zoomOut: "Zoom out",
    recenter: "Show the whole area",
    fullscreen: "Full screen",
    close: "Close",
  };

  /** Null follows the bounds; set once the user pans, zooms or picks a row. */
  private _view: View | null = null;
  private _size = { w: 0, h: 0 };
  private _resize?: ResizeObserver;
  private _boundsKey = "";

  override connectedCallback(): void {
    super.connectedCallback();
    if (typeof ResizeObserver !== "undefined") {
      this._resize = new ResizeObserver(() => this._measure());
      this._resize.observe(this);
    }
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this._resize?.disconnect();
  }

  override firstUpdated(): void {
    this._measure();
    this._setupInput(this.renderRoot.querySelector(".map") as HTMLElement);
  }

  override willUpdate(changed: PropertyValues): void {
    if (changed.has("bounds")) {
      // A new area or new pins: show the whole area again.
      const key = JSON.stringify(this.bounds);
      if (key !== this._boundsKey) {
        this._boundsKey = key;
        this._view = null;
      }
    }
  }

  private _measure(): void {
    const w = this.clientWidth;
    const h = this.clientHeight;
    if (w && h && (w !== this._size.w || h !== this._size.h)) this._size = { w, h };
  }

  /** Width and height to draw at; a sensible guess before layout. */
  private get _dims(): { w: number; h: number } {
    return {
      w: this._size.w || this.clientWidth || 400,
      h: this._size.h || this.clientHeight || 220,
    };
  }

  /** What the map shows now: the user's view, or the bounds fitted. */
  get view(): View | null {
    if (this._view) return this._view;
    if (!this.bounds) return null;
    const { w, h } = this._dims;
    return fitView(this.bounds, w, h);
  }

  /** Centre on a point, zooming in to street level if further out. */
  focusOn(latitude: number, longitude: number): void {
    const z = Math.max(this.view?.z ?? 0, FOCUS_ZOOM);
    this._view = { lat: latitude, lon: longitude, z: clampZoom(z) };
  }

  /** Start from what another map shows, so full screen opens in the same place. */
  copyViewFrom(other: DigitrafficOsmMap): void {
    this._view = other._view ? { ...other._view } : null;
    this._boundsKey = other._boundsKey;
  }

  override focus(options?: FocusOptions): void {
    (this.renderRoot.querySelector(".map") as HTMLElement | null)?.focus(options);
  }

  recenter(): void {
    this._view = null;
  }

  private _panBy(dx: number, dy: number): void {
    const v = this.view;
    if (!v) return;
    const c = project(v.lat, v.lon, v.z);
    const p = unproject(c.x + dx, c.y + dy, v.z);
    this._view = { lat: p.lat, lon: p.lon, z: v.z };
  }

  /** Zoom one step, keeping the point under (px, py) in place. */
  zoomBy(step: number, px?: number, py?: number): void {
    const v = this.view;
    if (!v) return;
    // From an in-between zoom, the first step lands on the next whole one.
    const z = clampZoom(step > 0 ? Math.floor(v.z) + step : Math.ceil(v.z) + step);
    if (z === v.z) return;
    const { w, h } = this._dims;
    const ox = px === undefined ? 0 : px - w / 2;
    const oy = py === undefined ? 0 : py - h / 2;
    const c = project(v.lat, v.lon, v.z);
    const anchor = unproject(c.x + ox, c.y + oy, v.z);
    const a = project(anchor.lat, anchor.lon, z);
    const p = unproject(a.x - ox, a.y - oy, z);
    this._view = { lat: p.lat, lon: p.lon, z };
  }

  private _setupInput(map: HTMLElement): void {
    const local = (ev: { clientX: number; clientY: number }) => {
      const r = map.getBoundingClientRect();
      return [ev.clientX - r.left, ev.clientY - r.top] as const;
    };
    map.addEventListener(
      "wheel",
      (ev) => {
        // Plain scrolling scrolls the dashboard; Ctrl/⌘ + wheel zooms the map.
        const zoom = ev.ctrlKey || ev.metaKey;
        // In full screen the dashboard behind the map must stay still.
        if (zoom || (this.full && !(ev.target as Element).closest?.(".info"))) ev.preventDefault();
        if (!zoom) return;
        this.zoomBy(ev.deltaY < 0 ? 1 : -1, ...local(ev));
      },
      { passive: false },
    );
    map.addEventListener("keydown", (ev) => {
      const steps: Record<string, [number, number]> = {
        ArrowLeft: [-64, 0],
        ArrowRight: [64, 0],
        ArrowUp: [0, -64],
        ArrowDown: [0, 64],
      };
      const step = steps[ev.key];
      if (step) {
        ev.preventDefault();
        this._panBy(...step);
      } else if (ev.key === "+" || ev.key === "=") this.zoomBy(1);
      else if (ev.key === "-") this.zoomBy(-1);
      else if (ev.key === "Escape" && this.full) {
        ev.stopPropagation();
        if (this.info) this._emit("marker-clear");
        else this._emit("fullscreen-toggle");
      }
    });

    // Keep the browser from scrolling the page with two fingers: they move the map.
    const twoFingers = (ev: TouchEvent) => {
      if (ev.touches.length > 1 && ev.cancelable) ev.preventDefault();
    };
    map.addEventListener("touchstart", twoFingers, { passive: false });
    map.addEventListener("touchmove", twoFingers, { passive: false });

    const pointers = new Map<number, { x: number; y: number }>();
    let moved = false;
    let pinch: { d: number; x: number; y: number } | null = null;
    let downMarker: string | undefined;
    let lastTap: { x: number; y: number; at: number } | null = null;

    const capture = (id: number) => {
      try {
        map.setPointerCapture?.(id);
      } catch {
        // The browser may have taken the finger for scrolling the page already.
      }
    };
    const fingers = () => {
      const [a, b] = [...pointers.values()];
      return { d: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    };

    map.addEventListener("pointerdown", (ev) => {
      const target = ev.target as Element;
      if (target.closest?.(".controls, .info, .attr a")) return;
      pointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
      // A second finger makes it a gesture, never a tap.
      moved = pointers.size > 1;
      downMarker = (target.closest?.(".marker") as HTMLElement | null)?.dataset.id;
      // With two-finger moving, one finger is left to the browser to scroll the page.
      if (ev.pointerType !== "touch" || this.full || this.oneFinger) capture(ev.pointerId);
      if (pointers.size === 2) {
        pinch = fingers();
        for (const id of pointers.keys()) capture(id);
      }
    });
    map.addEventListener("pointermove", (ev) => {
      const prev = pointers.get(ev.pointerId);
      if (!prev) return;
      const cur = { x: ev.clientX, y: ev.clientY };
      if (pointers.size === 2 && pinch) {
        pointers.set(ev.pointerId, cur);
        const now = fingers();
        // Both fingers moving together drag the map; spreading or pinching zooms.
        this._panBy(pinch.x - now.x, pinch.y - now.y);
        pinch.x = now.x;
        pinch.y = now.y;
        if (Math.abs(Math.log2(now.d / pinch.d)) >= 0.6) {
          this.zoomBy(now.d > pinch.d ? 1 : -1, ...local({ clientX: now.x, clientY: now.y }));
          pinch.d = now.d;
        }
        return;
      }
      const dx = cur.x - prev.x;
      const dy = cur.y - prev.y;
      if (!moved && Math.hypot(dx, dy) < 3) return;
      moved = true;
      pointers.set(ev.pointerId, cur);
      if (ev.pointerType === "touch" && !this.full && !this.oneFinger) return;
      this._panBy(-dx, -dy);
    });
    const end = (ev: PointerEvent) => {
      if (!pointers.delete(ev.pointerId)) return;
      if (pointers.size < 2) pinch = null;
      if (moved || ev.type !== "pointerup") {
        lastTap = null;
        return;
      }
      if (downMarker) this._emit("marker-select", { id: downMarker });
      else if (this.info) this._emit("marker-clear");
      // Counted here, because the browser's own dblclick is not reliable on touch
      // screens or when the first tap redraws the marker under the pointer.
      const tap = { x: ev.clientX, y: ev.clientY, at: ev.timeStamp };
      if (
        lastTap &&
        tap.at - lastTap.at < DOUBLE_TAP_MS &&
        Math.hypot(tap.x - lastTap.x, tap.y - lastTap.y) < DOUBLE_TAP_PX
      ) {
        this.zoomBy(1, ...local(ev));
        lastTap = null;
      } else lastTap = tap;
    };
    map.addEventListener("pointerup", end);
    map.addEventListener("pointercancel", end);
  }

  private _emit(type: string, detail?: unknown): void {
    this.dispatchEvent(new CustomEvent(type, { detail, bubbles: true, composed: true }));
  }

  /** Keyboards and screen readers click without pointer events. */
  private _onMarkerClick(ev: MouseEvent, marker: MapMarker): void {
    if (ev.detail === 0) this._emit("marker-select", { id: marker.id });
  }

  protected override render() {
    const view = this.view;
    const { w, h } = this._dims;
    const c = view ? project(view.lat, view.lon, view.z) : { x: 0, y: 0 };
    const toScreen = (lat: number, lon: number) => {
      const p = project(lat, lon, view!.z);
      return { x: Math.round(p.x - c.x + w / 2), y: Math.round(p.y - c.y + h / 2) };
    };

    return html`
      <div
        class="map ${this.dark ? "dark" : ""} ${this.tileUrl ? "own-tiles" : ""}"
        tabindex="0"
        role="application"
      >
        <div class="tiles">${view ? this._renderTiles(view, c, w, h) : nothing}</div>
        ${
          view && this.circle && this.circle.radiusKm > 0
            ? this._renderCircle(this.circle, toScreen, view.z)
            : nothing
        }
        <div class="markers">
          ${
            view
              ? repeat(
                  spreadPeople(
                    this.markers.map((m) => ({
                      m,
                      person: Boolean(m.person),
                      ...toScreen(m.latitude, m.longitude),
                    })),
                  ),
                  ({ m }) => m.id,
                  ({ m, ...p }) => {
                    return html`<button
                      class="marker ${m.home ? "home" : m.person ? "person" : ""} ${
                        m.id === this.selected ? "selected" : ""
                      }"
                      style="transform:translate(${p.x}px,${p.y}px);--marker-color:${m.color}"
                      data-id=${m.id}
                      title=${m.label}
                      aria-label=${m.label}
                      @click=${(ev: MouseEvent) => this._onMarkerClick(ev, m)}
                    >
                      ${
                        m.person
                          ? this._renderPerson(m.person)
                          : html`<ha-icon .icon=${m.icon}></ha-icon>`
                      }
                    </button>`;
                  },
                )
              : nothing
          }
        </div>
        <div class="controls">
          <button type="button" title=${this.labels.zoomIn} @click=${() => this.zoomBy(1)}>
            +
          </button>
          <button type="button" title=${this.labels.zoomOut} @click=${() => this.zoomBy(-1)}>
            −
          </button>
          <button type="button" title=${this.labels.recenter} @click=${() => this.recenter()}>
            <ha-icon icon="mdi:crosshairs-gps"></ha-icon>
          </button>
          <button
            type="button"
            class="full-btn"
            title=${this.full ? this.labels.close : this.labels.fullscreen}
            @click=${() => this._emit("fullscreen-toggle")}
          >
            <ha-icon .icon=${this.full ? "mdi:close" : "mdi:fullscreen"}></ha-icon>
          </button>
        </div>
        ${
          this.full && this.info
            ? html`<div class="info" role="status">
                <div class="info-title">${this.info.title}</div>
                ${this.info.lines.map((line) => html`<div>${line}</div>`)}
              </div>`
            : nothing
        }
        <div class="attr">
          ©
          <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener"
            >OpenStreetMap</a
          >
        </div>
      </div>
    `;
  }

  /** The initials stay under the picture and show if it does not load. */
  private _renderPerson(person: NonNullable<MapMarker["person"]>) {
    return html`${person.initials}${
      person.picture
        ? html`<img
            alt=""
            draggable="false"
            src=${person.picture}
            @load=${(ev: Event) => (ev.target as HTMLElement).classList.remove("missing")}
            @error=${(ev: Event) => (ev.target as HTMLElement).classList.add("missing")}
          />`
        : nothing
    }`;
  }

  private _renderTiles(view: View, c: { x: number; y: number }, w: number, h: number) {
    // Tiles exist for whole zooms only: take the nearest and scale it.
    const z = Math.round(view.z);
    const size = TILE * 2 ** (view.z - z);
    const n = 2 ** z;
    const template = this.tileUrl || OSM_TILES;
    const tiles: Array<{ key: string; src: string; x: number; y: number }> = [];
    const x0 = Math.floor((c.x - w / 2) / size);
    const x1 = Math.floor((c.x + w / 2) / size);
    const y0 = Math.max(0, Math.floor((c.y - h / 2) / size));
    const y1 = Math.min(n - 1, Math.floor((c.y + h / 2) / size));
    for (let tx = x0; tx <= x1; tx++) {
      for (let ty = y0; ty <= y1; ty++) {
        const wx = ((tx % n) + n) % n;
        tiles.push({
          key: `${template}/${z}/${tx}/${ty}`,
          src: tileSrc(template, z, wx, ty),
          x: Math.round(tx * size - c.x + w / 2),
          y: Math.round(ty * size - c.y + h / 2),
        });
      }
    }
    // Home Assistant sends no Referer to other sites, but the OpenStreetMap
    // tile usage policy requires one ("403 Access blocked"): send the origin.
    return repeat(
      tiles,
      (t) => t.key,
      (t) =>
        html`<img
          alt=""
          draggable="false"
          decoding="async"
          referrerpolicy="strict-origin-when-cross-origin"
          src=${t.src}
          style="transform:translate(${t.x}px,${t.y}px);width:${Math.ceil(size)}px;height:${Math.ceil(size)}px"
          @error=${(ev: Event) => (ev.target as HTMLElement).classList.add("missing")}
        />`,
    );
  }

  private _renderCircle(
    circle: MapCircle,
    toScreen: (lat: number, lon: number) => { x: number; y: number },
    z: number,
  ) {
    const o = toScreen(circle.latitude, circle.longitude);
    const r = circle.radiusKm * 1000 * pxPerMetre(circle.latitude, z);
    return html`<svg class="overlay">
      ${svg`<circle class="radius" cx=${o.x} cy=${o.y} r=${r}></circle>`}
    </svg>`;
  }

  static override styles = css`
    :host {
      display: block;
      position: relative;
    }
    :host([full]) {
      position: fixed;
      inset: 0;
      z-index: 2147483000;
    }
    .map {
      position: absolute;
      inset: 0;
      overflow: hidden;
      /* Two-finger moving: one finger scrolls the dashboard. */
      touch-action: pan-y;
      user-select: none;
      cursor: grab;
      background: #aad3df;
      outline: none;
    }
    :host([one-finger]) .map,
    :host([full]) .map {
      touch-action: none;
    }
    .map:active {
      cursor: grabbing;
    }
    .map:focus-visible {
      box-shadow: inset 0 0 0 2px var(--primary-color, #03a9f4);
    }
    .map.dark {
      background: #262b30;
    }
    .tiles,
    .markers,
    .overlay {
      position: absolute;
      inset: 0;
    }
    .tiles img {
      position: absolute;
      top: 0;
      left: 0;
      width: 256px;
      height: 256px;
      pointer-events: none;
    }
    .tiles img.missing {
      visibility: hidden;
    }
    .map.dark:not(.own-tiles) .tiles img {
      filter: invert(1) hue-rotate(180deg) brightness(0.9) contrast(0.9);
    }
    .overlay {
      width: 100%;
      height: 100%;
      pointer-events: none;
      overflow: visible;
    }
    .radius {
      fill: color-mix(in srgb, var(--primary-color, #03a9f4) 6%, transparent);
      stroke: var(--primary-color, #03a9f4);
      stroke-width: 1.5;
      stroke-dasharray: 6 5;
    }
    .markers {
      pointer-events: none;
    }
    button {
      font: inherit;
      border: none;
      cursor: pointer;
    }
    .marker {
      position: absolute;
      top: -15px;
      left: -15px;
      width: 30px;
      height: 30px;
      padding: 0;
      display: flex;
      align-items: center;
      justify-content: center;
      border-radius: 50%;
      border: 2px solid #fff;
      background: var(--marker-color);
      color: #fff;
      box-shadow: 0 1px 4px rgba(0, 0, 0, 0.45);
      pointer-events: auto;
      --mdc-icon-size: 18px;
    }
    .marker.home {
      top: -11px;
      left: -11px;
      width: 22px;
      height: 22px;
      --mdc-icon-size: 14px;
    }
    .marker.person {
      font-size: 12px;
      font-weight: 500;
      line-height: 1;
      border-color: var(--marker-color);
    }
    .marker.person img {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      border-radius: 50%;
      object-fit: cover;
      pointer-events: none;
    }
    .marker.person img.missing {
      visibility: hidden;
    }
    .marker.selected {
      z-index: 1;
      outline: 3px solid var(--marker-color);
      outline-offset: 2px;
    }
    .controls {
      position: absolute;
      z-index: 2;
      top: 8px;
      right: 8px;
      display: flex;
      /* A low map puts the last buttons in a second column on the left. */
      flex-flow: column wrap-reverse;
      max-height: calc(100% - 16px);
      gap: 4px;
    }
    .controls button {
      width: 34px;
      height: 34px;
      font-size: 20px;
      line-height: 1;
      display: flex;
      align-items: center;
      justify-content: center;
      border-radius: 8px;
      background: var(--card-background-color, #fff);
      color: var(--primary-text-color, #212121);
      box-shadow: 0 1px 4px rgba(0, 0, 0, 0.25);
      --mdc-icon-size: 20px;
    }
    :host([full]) .controls {
      top: calc(8px + env(safe-area-inset-top, 0px));
      right: calc(8px + env(safe-area-inset-right, 0px));
    }
    .info {
      position: absolute;
      z-index: 3;
      left: calc(8px + env(safe-area-inset-left, 0px));
      bottom: calc(24px + env(safe-area-inset-bottom, 0px));
      box-sizing: border-box;
      max-width: min(360px, calc(100% - 16px));
      max-height: 40%;
      overflow-y: auto;
      touch-action: pan-y;
      padding: 10px 12px;
      border-radius: 12px;
      font-size: 0.875rem;
      line-height: 1.4;
      cursor: default;
      background: var(--card-background-color, #fff);
      color: var(--primary-text-color, #212121);
      box-shadow: 0 4px 16px rgba(0, 0, 0, 0.3);
    }
    .info-title {
      font-weight: 500;
    }
    :host([full]) .attr {
      padding-bottom: calc(1px + env(safe-area-inset-bottom, 0px));
    }
    .attr {
      position: absolute;
      z-index: 2;
      right: 0;
      bottom: 0;
      padding: 1px 6px;
      font-size: 10px;
      background: rgba(255, 255, 255, 0.75);
      color: #333;
      border-top-left-radius: 6px;
    }
    .attr a {
      color: inherit;
    }
    .map.dark .attr {
      background: rgba(0, 0, 0, 0.55);
      color: #ddd;
    }
  `;
}

register("digitraffic-osm-map", DigitrafficOsmMap);

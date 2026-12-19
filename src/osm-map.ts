import { LitElement, css, html, nothing, svg, type PropertyValues } from "lit";
import { repeat } from "lit/directives/repeat.js";
import type { Bounds } from "./incidents";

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

export interface MapMarker {
  id: string;
  latitude: number;
  longitude: number;
  icon: string;
  color: string;
  label: string;
  home?: boolean;
}

export interface MapCircle {
  latitude: number;
  longitude: number;
  radiusKm: number;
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
  labels = { zoomIn: "Zoom in", zoomOut: "Zoom out", recenter: "Show the whole area" };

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
    map.addEventListener("dblclick", (ev) => {
      if ((ev.target as Element).closest?.(".controls, .marker")) return;
      this.zoomBy(1, ...local(ev));
    });
    map.addEventListener(
      "wheel",
      (ev) => {
        // Plain scrolling scrolls the dashboard; Ctrl/⌘ + wheel zooms the map.
        if (!ev.ctrlKey && !ev.metaKey) return;
        ev.preventDefault();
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
    });

    const pointers = new Map<number, { x: number; y: number }>();
    let moved = false;
    let pinch: { d: number } | null = null;
    map.addEventListener("pointerdown", (ev) => {
      if ((ev.target as Element).closest?.(".controls, .attr a, .marker")) return;
      pointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
      moved = false;
      map.setPointerCapture?.(ev.pointerId);
      if (pointers.size === 2) {
        const [p1, p2] = [...pointers.values()];
        pinch = { d: Math.hypot(p1.x - p2.x, p1.y - p2.y) };
      }
    });
    map.addEventListener("pointermove", (ev) => {
      const prev = pointers.get(ev.pointerId);
      if (!prev) return;
      const cur = { x: ev.clientX, y: ev.clientY };
      pointers.set(ev.pointerId, cur);
      if (pointers.size === 2 && pinch) {
        const [p1, p2] = [...pointers.values()];
        const d = Math.hypot(p1.x - p2.x, p1.y - p2.y);
        if (Math.abs(Math.log2(d / pinch.d)) >= 0.6) {
          const r = map.getBoundingClientRect();
          this.zoomBy(d > pinch.d ? 1 : -1, (p1.x + p2.x) / 2 - r.left, (p1.y + p2.y) / 2 - r.top);
          pinch.d = d;
        }
        moved = true;
        return;
      }
      const dx = cur.x - prev.x;
      const dy = cur.y - prev.y;
      if (!moved && Math.hypot(dx, dy) < 3) {
        pointers.set(ev.pointerId, prev);
        return;
      }
      moved = true;
      this._panBy(-dx, -dy);
    });
    const end = (ev: PointerEvent) => {
      if (!pointers.delete(ev.pointerId)) return;
      if (pointers.size < 2) pinch = null;
    };
    map.addEventListener("pointerup", end);
    map.addEventListener("pointercancel", end);
  }

  private _select(ev: Event, marker: MapMarker): void {
    ev.stopPropagation();
    this.dispatchEvent(
      new CustomEvent("marker-select", {
        detail: { id: marker.id },
        bubbles: true,
        composed: true,
      }),
    );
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
                  this.markers,
                  (m) => m.id,
                  (m) => {
                    const p = toScreen(m.latitude, m.longitude);
                    return html`<button
                      class="marker ${m.home ? "home" : ""} ${
                        m.id === this.selected ? "selected" : ""
                      }"
                      style="transform:translate(${p.x}px,${p.y}px);--marker-color:${m.color}"
                      title=${m.label}
                      aria-label=${m.label}
                      @click=${(ev: Event) => this._select(ev, m)}
                    >
                      <ha-icon .icon=${m.icon}></ha-icon>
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
        </div>
        <div class="attr">
          ©
          <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener"
            >OpenStreetMap</a
          >
        </div>
      </div>
    `;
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
    .map {
      position: absolute;
      inset: 0;
      overflow: hidden;
      touch-action: none;
      user-select: none;
      cursor: grab;
      background: #aad3df;
      outline: none;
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
      flex-direction: column;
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

if (!customElements.get("digitraffic-osm-map")) {
  customElements.define("digitraffic-osm-map", DigitrafficOsmMap);
}

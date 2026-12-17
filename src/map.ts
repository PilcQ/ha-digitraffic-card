/**
 * The card uses Home Assistant's own `ha-map` element (Leaflet, HA theme and
 * tiles) instead of bundling a second map library. It is loaded lazily with
 * the built-in map card, so this module makes sure it is defined.
 */

interface CardHelpers {
  createCardElement(config: Record<string, unknown>): HTMLElement;
}

declare global {
  interface Window {
    loadCardHelpers?: () => Promise<CardHelpers>;
  }
}

let loading: Promise<boolean> | undefined;

export function ensureHaMap(timeoutMs = 10000): Promise<boolean> {
  if (customElements.get("ha-map")) return Promise.resolve(true);
  loading ??= (async () => {
    try {
      const helpers = await window.loadCardHelpers?.();
      // Creating a map card imports ha-map as a side effect.
      helpers?.createCardElement({ type: "map", entities: ["zone.home"] });
    } catch {
      // Fall through: the list works without a map.
    }
    const defined = customElements.whenDefined("ha-map").then(() => true);
    const timeout = new Promise<boolean>((resolve) => setTimeout(() => resolve(false), timeoutMs));
    const ok = await Promise.race([defined, timeout]);
    if (!ok) loading = undefined;
    return ok;
  })();
  return loading;
}

interface LeafletLike {
  setView(center: [number, number], zoom?: number, options?: Record<string, unknown>): unknown;
  getZoom(): number;
  fitBounds?(
    bounds: [[number, number], [number, number]],
    options?: Record<string, unknown>,
  ): unknown;
}

/** Fit the map to bounds. Returns false while Leaflet is still loading. */
export function fitMap(
  map: HTMLElement & Record<string, unknown>,
  bounds: [[number, number], [number, number]],
): boolean {
  const leaflet = map.leafletMap as LeafletLike | undefined;
  if (!leaflet?.fitBounds) return false;
  leaflet.fitBounds(bounds, { padding: [24, 24], maxZoom: FOCUS_ZOOM });
  return true;
}

const FOCUS_ZOOM = 13;

/** Center the map on an incident pin. */
export function focusOnMap(
  map: HTMLElement & Record<string, unknown>,
  entityId: string,
  latitude: number,
  longitude: number,
): void {
  const leaflet = map.leafletMap as LeafletLike | undefined;
  if (leaflet?.setView) {
    leaflet.setView([latitude, longitude], Math.max(leaflet.getZoom?.() ?? 0, FOCUS_ZOOM), {
      animate: true,
    });
    return;
  }
  const fitMarker = map.fitMarker as ((id: string, opts?: object) => void) | undefined;
  fitMarker?.call(map, entityId, { zoom: FOCUS_ZOOM });
}

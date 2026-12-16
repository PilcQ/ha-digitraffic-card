import { describe, expect, it, vi } from "vitest";
import { ensureHaMap, focusOnMap } from "../src/map";

describe("map", () => {
  it("centres Leaflet on the pin", () => {
    const setView = vi.fn();
    const map = Object.assign(document.createElement("div"), {
      leafletMap: { setView, getZoom: () => 9 },
    }) as unknown as HTMLElement & Record<string, unknown>;
    focusOnMap(map, "geo_location.a", 60.1, 24.9);
    expect(setView).toHaveBeenCalledWith([60.1, 24.9], 13, { animate: true });
  });

  it("falls back to fitMarker", () => {
    const fitMarker = vi.fn();
    const map = Object.assign(document.createElement("div"), {
      fitMarker,
    }) as unknown as HTMLElement & Record<string, unknown>;
    focusOnMap(map, "geo_location.a", 60.1, 24.9);
    expect(fitMarker).toHaveBeenCalledWith("geo_location.a", { zoom: 13 });
  });

  it("loads ha-map through the map card, and gives up without it", async () => {
    expect(await ensureHaMap(20)).toBe(false);
    window.loadCardHelpers = async () => ({
      createCardElement: () => {
        customElements.define("ha-map", class extends HTMLElement {});
        return document.createElement("div");
      },
    });
    expect(await ensureHaMap(1000)).toBe(true);
    expect(await ensureHaMap()).toBe(true);
  });
});

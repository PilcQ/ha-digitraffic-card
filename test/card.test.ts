import { beforeEach, describe, expect, it } from "vitest";
import { DigitrafficCard } from "../src/digitraffic-card";
import { DigitrafficCardEditor } from "../src/editor";
import { localizer, resolveLanguage } from "../src/localize";
import type { DigitrafficOsmMap } from "../src/osm-map";
import { makeHass, pin } from "./fixtures";

async function mount(config: Record<string, unknown>, hass = makeHass([])) {
  const card = document.createElement("digitraffic-card") as DigitrafficCard;
  card.setConfig({ type: "custom:digitraffic-card", show_map: false, ...config });
  card.hass = hass;
  document.body.appendChild(card);
  await card.updateComplete;
  return card;
}

const osmMap = (card: DigitrafficCard) =>
  card.shadowRoot!.querySelector("digitraffic-osm-map") as DigitrafficOsmMap;

const rows = (card: DigitrafficCard) => [...card.shadowRoot!.querySelectorAll(".row")];

describe("digitraffic-card", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
  });

  it("is registered for the card picker", () => {
    expect(window.customCards?.some((c) => c.type === "digitraffic-card")).toBe(true);
    expect(DigitrafficCard.getStubConfig(makeHass([]))).toEqual({
      entity: "sensor.home_active_incidents",
    });
  });

  it("rejects a non-sensor entity", () => {
    const card = new DigitrafficCard();
    expect(() => card.setConfig({ type: "x", entity: "geo_location.a" })).toThrow();
  });

  it("shows an empty state", async () => {
    const card = await mount({ entity: "sensor.home_active_incidents" });
    expect(card.shadowRoot!.querySelector(".empty")?.textContent).toContain("Ei liikennehäiriöitä");
  });

  it("warns about a missing entity", async () => {
    const card = await mount({ entity: "sensor.missing" });
    expect(card.shadowRoot!.querySelector(".warning")?.textContent).toContain("sensor.missing");
  });

  it("lists incidents nearest first, limited to max_rows", async () => {
    const hass = makeHass([
      pin("a", 9, { title: "Kolari", category: "accident", road: 3 }),
      pin("b", 2, { title: "Tie suljettu", category: "closure" }),
      pin("c", 30, { title: "Tietyö" }),
    ]);
    const card = await mount({ entity: "sensor.home_active_incidents", max_rows: 2 }, hass);
    const list = rows(card);
    expect(list).toHaveLength(2);
    expect(list[0].textContent).toContain("Tie suljettu");
    expect(list[1].textContent).toContain("Vt 3");
    expect(list[1].textContent).toContain("9,0 km");
    expect(card.shadowRoot!.querySelector(".summary")?.textContent).toContain("1 onnettomuus");

    const more = card.shadowRoot!.querySelector<HTMLButtonElement>(".more")!;
    expect(more.textContent).toContain("+1 muuta");
    more.click();
    await card.updateComplete;
    expect(rows(card)).toHaveLength(3);
  });

  it("expands a row with details and opens more-info", async () => {
    const hass = makeHass([
      pin("a", 1, {
        title: "Kolari",
        category: "accident",
        description: "Tornio, Kemi -Tornio moottoritie",
        features: ["Liikenne ohjataan kiertotielle"],
        detour: "Kiertotie Vanhatie kautta.",
        estimated_duration: "1-3 tuntia",
      }),
    ]);
    const card = await mount({ entity: "sensor.home_active_incidents", language: "en" }, hass);
    const button = card.shadowRoot!.querySelector<HTMLButtonElement>(".row-main")!;
    button.click();
    await card.updateComplete;
    const details = card.shadowRoot!.querySelector(".details")!;
    expect(details.textContent).toContain("Detour");
    expect(details.textContent).toContain("Kiertotie Vanhatie kautta.");
    expect(details.textContent).toContain("1-3 tuntia");
    expect(button.getAttribute("aria-expanded")).toBe("true");

    let opened = "";
    card.addEventListener("hass-more-info", (ev) => {
      opened = (ev as CustomEvent).detail.entityId;
    });
    details.querySelector<HTMLButtonElement>(".link")!.click();
    expect(opened).toBe("geo_location.a");

    button.click();
    await card.updateComplete;
    expect(card.shadowRoot!.querySelector(".details")).toBeNull();
  });

  it("shows the event kind as the row icon and on the map pin", async () => {
    const hass = makeHass([pin("a", 1, { kind: "roadwork", category: "other", road: 3 })]);
    const card = await mount({ entity: "sensor.home_active_incidents", show_map: true }, hass);
    const row = rows(card)[0];
    expect((row.querySelector(".badge ha-icon") as HTMLElement & { icon: string }).icon).toBe(
      "mdi:traffic-cone",
    );
    expect(row.textContent).toContain("Tietyö · Vt 3");
    const map = osmMap(card);
    await map.updateComplete;
    const marker = map.markers.find((m) => !m.home)!;
    expect(marker).toMatchObject({ icon: "mdi:traffic-cone", color: "#f4b400" });
    const pinEl = map.shadowRoot!.querySelector(".marker:not(.home)") as HTMLElement;
    expect((pinEl.querySelector("ha-icon") as HTMLElement & { icon: string }).icon).toBe(
      "mdi:traffic-cone",
    );
  });

  it("draws OpenStreetMap tiles with a referrer and the attribution", async () => {
    const hass = makeHass([pin("a", 1)]);
    const card = await mount({ entity: "sensor.home_active_incidents", show_map: true }, hass);
    const map = osmMap(card);
    await map.updateComplete;
    const tiles = [...map.shadowRoot!.querySelectorAll(".tiles img")] as HTMLImageElement[];
    expect(tiles.length).toBeGreaterThan(0);
    expect(tiles[0].getAttribute("src")).toMatch(
      /^https:\/\/tile\.openstreetmap\.org\/\d+\/\d+\/\d+\.png$/,
    );
    expect(tiles[0].getAttribute("referrerpolicy")).toBe("strict-origin-when-cross-origin");
    const attr = map.shadowRoot!.querySelector(".attr a") as HTMLAnchorElement;
    expect(attr.href).toBe("https://www.openstreetmap.org/copyright");
  });

  it("uses an own tile server and the dark style when asked", async () => {
    const card = await mount(
      {
        entity: "sensor.home_active_incidents",
        show_map: true,
        theme: "dark",
        tile_url: "https://tiles.example.com/{z}/{x}/{y}.png",
      },
      makeHass([pin("a", 1)]),
    );
    const map = osmMap(card);
    await map.updateComplete;
    const el = map.shadowRoot!.querySelector(".map")!;
    expect(el.classList.contains("dark")).toBe(true);
    expect(el.classList.contains("own-tiles")).toBe(true);
    const img = map.shadowRoot!.querySelector(".tiles img")!;
    expect(img.getAttribute("src")).toMatch(/^https:\/\/tiles\.example\.com\//);
  });

  it("fits the map to the card's own area, not home", async () => {
    const hass = makeHass([]);
    Object.assign(hass.states["sensor.home_active_incidents"].attributes, {
      center_latitude: 68.9,
      center_longitude: 27.0,
      radius_km: 20,
    });
    const card = await mount({ entity: "sensor.home_active_incidents", show_map: true }, hass);
    const map = osmMap(card);
    await map.updateComplete;
    expect(map.view!.lat).toBeCloseTo(68.9, 1);
    expect(map.view!.lon).toBeCloseTo(27.0, 1);
    expect(map.markers[0]).toMatchObject({ id: "zone.home", home: true });
    expect(map.shadowRoot!.querySelector("circle.radius")).not.toBeNull();

    // Same area and pins: the user's own panning and zoom are kept.
    const fitted = map.view!.z;
    map.zoomBy(1);
    const zoomed = map.view!.z;
    card.hass = { ...hass };
    await card.updateComplete;
    await map.updateComplete;
    expect(map.view!.z).toBe(zoomed);
    map.recenter();
    await map.updateComplete;
    expect(map.view!.z).toBe(fitted);
    expect(zoomed).toBeGreaterThan(fitted);
  });

  it("focuses the pin when a row opens, and opens the row when a pin is tapped", async () => {
    const hass = makeHass([pin("a", 1), pin("b", 2)]);
    const card = await mount({ entity: "sensor.home_active_incidents", show_map: true }, hass);
    const map = osmMap(card);
    (rows(card)[1].querySelector(".row-main") as HTMLButtonElement).click();
    await card.updateComplete;
    const b = map.markers.find((m) => m.id === map.selected)!;
    expect(map.view).toMatchObject({ lat: b.latitude, lon: b.longitude });
    expect(map.view!.z).toBeGreaterThanOrEqual(13);

    await map.updateComplete;
    const first = map.markers.find((m) => !m.home && m.id !== b.id)!;
    const el = [...map.shadowRoot!.querySelectorAll(".marker")].find(
      (m) => m.getAttribute("aria-label") === first.label,
    ) as HTMLButtonElement;
    el.click();
    await card.updateComplete;
    expect(rows(card)[0].classList.contains("expanded")).toBe(true);
  });

  describe("map gestures", () => {
    const fullMap = () =>
      document.querySelector("body > digitraffic-osm-map") as DigitrafficOsmMap | null;
    const surface = (map: DigitrafficOsmMap) => map.shadowRoot!.querySelector(".map")!;

    function fire(
      target: Element,
      type: string,
      x: number,
      y: number,
      { id = 1, touch = false } = {},
    ) {
      target.dispatchEvent(
        new PointerEvent(type, {
          pointerId: id,
          pointerType: touch ? "touch" : "mouse",
          clientX: x,
          clientY: y,
          bubbles: true,
          composed: true,
        }),
      );
    }

    async function mountMap(config: Record<string, unknown> = {}) {
      const hass = makeHass([
        pin("a", 1, { title: "Kolari", description: "Tie 3", detour: "Vanhatie" }),
      ]);
      const card = await mount(
        { entity: "sensor.home_active_incidents", show_map: true, ...config },
        hass,
      );
      const map = osmMap(card);
      await map.updateComplete;
      return { card, map };
    }

    it("pans with one finger by default", async () => {
      const { map } = await mountMap();
      const start = { ...map.view! };
      fire(surface(map), "pointerdown", 100, 100, { touch: true });
      fire(surface(map), "pointermove", 160, 100, { touch: true });
      expect(map.view!.lon).toBeLessThan(start.lon);
      expect(map.hasAttribute("one-finger")).toBe(true);
    });

    it("can leave one finger to the page and pan with two", async () => {
      const { map } = await mountMap({ touch_pan: "two_fingers" });
      expect(map.hasAttribute("one-finger")).toBe(false);
      const el = surface(map);
      const start = { ...map.view! };
      fire(el, "pointerdown", 100, 100, { touch: true });
      fire(el, "pointermove", 160, 100, { touch: true });
      expect(map.view).toEqual(start);

      fire(el, "pointerdown", 200, 100, { id: 2, touch: true });
      fire(el, "pointermove", 160, 60, { touch: true });
      fire(el, "pointermove", 200, 60, { id: 2, touch: true });
      expect(map.view!.lat).not.toBe(start.lat);
      expect(map.view!.z).toBe(start.z);
    });

    it("pans with the mouse, also from a marker, without opening it", async () => {
      const { card, map } = await mountMap();
      const start = { ...map.view! };
      const marker = map.shadowRoot!.querySelector(".marker:not(.home)")!;
      fire(marker, "pointerdown", 100, 100);
      fire(marker, "pointermove", 140, 100);
      fire(marker, "pointerup", 140, 100);
      await card.updateComplete;
      expect(map.view!.lon).toBeLessThan(start.lon);
      expect(rows(card)[0].classList.contains("expanded")).toBe(false);
    });

    it("zooms on a double-click over a marker", async () => {
      const { map } = await mountMap();
      const marker = map.shadowRoot!.querySelector(".marker:not(.home)")!;
      map.zoomBy(-1);
      const z = map.view!.z;
      for (let i = 0; i < 2; i++) {
        fire(marker, "pointerdown", 100, 100);
        fire(marker, "pointerup", 100, 100);
      }
      expect(map.view!.z).toBe(z + 1);
    });

    it("opens full screen, where one finger pans and a tap shows the details", async () => {
      const { card, map } = await mountMap();
      map.zoomBy(-1);
      const cardView = { ...map.view! };
      map.shadowRoot!.querySelector<HTMLButtonElement>(".full-btn")!.click();
      const full = fullMap()!;
      await full.updateComplete;
      expect(full.view).toEqual(cardView);

      fire(surface(full), "pointerdown", 100, 100, { touch: true });
      fire(surface(full), "pointermove", 160, 100, { touch: true });
      fire(surface(full), "pointerup", 160, 100, { touch: true });
      expect(full.view!.lon).toBeLessThan(cardView.lon);
      expect(map.view).toEqual(cardView);

      const marker = full.shadowRoot!.querySelector(".marker:not(.home)")!;
      fire(marker, "pointerdown", 50, 50, { touch: true });
      fire(marker, "pointerup", 50, 50, { touch: true });
      await card.updateComplete;
      await full.updateComplete;
      const info = full.shadowRoot!.querySelector(".info")!;
      expect(info.textContent).toContain("Kolari");
      expect(info.textContent).toContain("Kiertotie: Vanhatie");

      full.shadowRoot!.querySelector<HTMLButtonElement>(".full-btn")!.click();
      expect(fullMap()).toBeNull();
    });

    it("closes the full screen map with Escape and with the card", async () => {
      const { card, map } = await mountMap();
      const open = async () => {
        map.shadowRoot!.querySelector<HTMLButtonElement>(".full-btn")!.click();
        await fullMap()!.updateComplete;
      };
      await open();
      surface(fullMap()!).dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
      expect(fullMap()).toBeNull();
      await open();
      card.remove();
      expect(fullMap()).toBeNull();
    });
  });

  it("filters by type", async () => {
    const hass = makeHass([pin("a", 1, { category: "accident" }), pin("b", 2)]);
    const card = await mount({ types: ["accident"] }, hass);
    expect(rows(card)).toHaveLength(1);
  });
});

describe("editor", () => {
  it("emits a short config without default values", async () => {
    const editor = document.createElement("digitraffic-card-editor") as DigitrafficCardEditor;
    editor.setConfig({ type: "custom:digitraffic-card" });
    editor.hass = makeHass([]);
    document.body.appendChild(editor);
    await editor.updateComplete;
    let config: Record<string, unknown> = {};
    editor.addEventListener("config-changed", (ev) => {
      config = (ev as CustomEvent).detail.config;
    });
    const form = editor.shadowRoot!.querySelector("ha-form")!;
    form.dispatchEvent(
      new CustomEvent("value-changed", {
        detail: {
          value: {
            entity: "sensor.home_active_incidents",
            max_rows: 5,
            types: ["accident", "closure", "other"],
            show_map: false,
            title: "",
          },
        },
      }),
    );
    expect(config).toEqual({
      type: "custom:digitraffic-card",
      entity: "sensor.home_active_incidents",
      show_map: false,
    });
  });
});

describe("localize", () => {
  it("follows Home Assistant's language unless set", () => {
    expect(resolveLanguage({ states: {}, locale: { language: "fi" } })).toBe("fi");
    expect(resolveLanguage({ states: {}, locale: { language: "sv" } })).toBe("en");
    expect(resolveLanguage({ states: {}, locale: { language: "fi" } }, "en")).toBe("en");
    expect(localizer("fi")("more", { count: 3 })).toBe("+3 muuta");
  });
});

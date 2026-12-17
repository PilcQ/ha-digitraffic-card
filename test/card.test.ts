import { beforeEach, describe, expect, it, vi } from "vitest";
import { DigitrafficCard } from "../src/digitraffic-card";
import { DigitrafficCardEditor } from "../src/editor";
import { localizer, resolveLanguage } from "../src/localize";
import { makeHass, pin } from "./fixtures";

async function mount(config: Record<string, unknown>, hass = makeHass([])) {
  const card = document.createElement("digitraffic-card") as DigitrafficCard;
  card.setConfig({ type: "custom:digitraffic-card", show_map: false, ...config });
  card.hass = hass;
  document.body.appendChild(card);
  await card.updateComplete;
  return card;
}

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
    customElements.get("ha-map") ?? customElements.define("ha-map", class extends HTMLElement {});
    const hass = makeHass([pin("a", 1, { kind: "roadwork", category: "other", road: 3 })]);
    const card = await mount({ entity: "sensor.home_active_incidents", show_map: true }, hass);
    await new Promise((r) => setTimeout(r, 0));
    await card.updateComplete;
    const row = rows(card)[0];
    expect((row.querySelector(".badge ha-icon") as HTMLElement & { icon: string }).icon).toBe(
      "mdi:traffic-cone",
    );
    expect(row.textContent).toContain("Tietyö · Vt 3");
    const map = card.shadowRoot!.querySelector("ha-map") as HTMLElement & {
      entities: Array<Record<string, string>>;
    };
    expect(map.entities.find((e) => e.entity_id === "geo_location.a")).toMatchObject({
      label_mode: "icon",
      color: "#f4b400",
    });
  });

  it("fits the map to the card's own area, not home", async () => {
    customElements.get("ha-map") ?? customElements.define("ha-map", class extends HTMLElement {});
    const hass = makeHass([]);
    Object.assign(hass.states["sensor.home_active_incidents"].attributes, {
      center_latitude: 68.9,
      center_longitude: 27.0,
      radius_km: 20,
    });
    const card = await mount({ entity: "sensor.home_active_incidents", show_map: true }, hass);
    await new Promise((r) => setTimeout(r, 0));
    await card.updateComplete;
    const map = card.shadowRoot!.querySelector("ha-map") as HTMLElement & Record<string, unknown>;
    expect(map.autoFit).toBe(false);
    expect((map.entities as Array<Record<string, unknown>>)[0]).toMatchObject({
      entity_id: "zone.home",
      focus: false,
    });
    const fitBounds = vi.fn();
    map.leafletMap = { fitBounds, setView: vi.fn(), getZoom: () => 9 };
    await new Promise((r) => setTimeout(r, 300));
    expect(fitBounds).toHaveBeenCalledOnce();
    const [[s, w], [n, e]] = fitBounds.mock.calls[0][0];
    expect((s + n) / 2).toBeCloseTo(68.9);
    expect((w + e) / 2).toBeCloseTo(27.0);

    // Same area and pins: the user's own panning is kept.
    card.hass = { ...hass };
    await card.updateComplete;
    expect(fitBounds).toHaveBeenCalledOnce();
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

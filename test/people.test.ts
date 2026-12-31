import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DigitrafficCard } from "../src/digitraffic-card";
import "../src/digitraffic-card";
import { editorSchema, type DigitrafficCardEditor } from "../src/editor";
import { localizer } from "../src/localize";
import { spreadPeople, type DigitrafficOsmMap } from "../src/osm-map";
import { collectPeople, initials } from "../src/people";
import type { HassEntityState } from "../src/types";
import { makeHass, pin } from "./fixtures";

const person = (
  id: string,
  state: string,
  attributes: Record<string, unknown>,
): HassEntityState => ({ entity_id: `person.${id}`, state, attributes });

function hassWithPeople() {
  const hass = makeHass([pin("a", 1)]);
  for (const p of [
    person("anna", "Work", {
      friendly_name: "Anna Virtanen",
      latitude: 60.3,
      longitude: 25.0,
      entity_picture: "/api/image/serve/anna/512x512",
    }),
    person("ville", "home", { friendly_name: "Ville" }),
    person("lost", "unknown", { friendly_name: "Lost" }),
  ]) {
    hass.states[p.entity_id] = p;
  }
  return hass;
}

const config = { type: "custom:digitraffic-card", show_people: true };

describe("collectPeople", () => {
  it("shows nobody unless asked", () => {
    expect(collectPeople(hassWithPeople(), { type: "x" })).toEqual([]);
    expect(collectPeople(hassWithPeople(), { type: "x", people: ["person.anna"] })).toEqual([]);
  });

  it("shows everyone with a location, and home for a tracker without coordinates", () => {
    const people = collectPeople(hassWithPeople(), config);
    expect(people.map((p) => p.name)).toEqual(["Anna Virtanen", "Ville"]);
    expect(people[0]).toMatchObject({
      latitude: 60.3,
      longitude: 25.0,
      place: "Work",
      picture: "/api/image/serve/anna/512x512",
    });
    expect(people[1]).toMatchObject({ latitude: 60.17, longitude: 24.94, picture: undefined });
  });

  it("limits to the chosen people and ignores other and removed entities", () => {
    const people = ["person.ville", "person.gone", "sensor.temperature"];
    const shown = collectPeople(hassWithPeople(), { ...config, people });
    expect(shown.map((p) => p.entityId)).toEqual(["person.ville"]);
  });

  it("uses Home Assistant's own words and picture address when available", () => {
    const hass = hassWithPeople();
    hass.formatEntityState = (s) => (s.state === "home" ? "Kotona" : s.state);
    hass.hassUrl = (path) => `https://ha.example${path}`;
    const [anna, ville] = collectPeople(hass, config);
    expect(ville.place).toBe("Kotona");
    expect(anna.picture).toBe("https://ha.example/api/image/serve/anna/512x512");
  });

  it("makes initials", () => {
    expect(initials("Anna Maria Virtanen")).toBe("AM");
    expect(initials(" äiti ")).toBe("Ä");
    expect(initials("")).toBe("");
  });
});

describe("spreadPeople", () => {
  it("keeps other markers in place and people beside them", () => {
    const at = (x: number, y: number, isPerson = false) => ({ x, y, person: isPerson });
    const spread = spreadPeople([
      at(100, 100),
      at(102, 100, true),
      at(101, 101, true),
      at(300, 100, true),
    ]);
    expect(spread[0]).toEqual(at(100, 100));
    expect(spread[3]).toEqual(at(300, 100, true));
    for (const [i, a] of spread.entries()) {
      for (const b of spread.slice(i + 1)) {
        expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(24);
      }
    }
  });
});

describe("spreadPeople in a crowd", () => {
  it("never draws a person far from the real place", () => {
    const row = Array.from({ length: 12 }, (_, i) => ({ x: i * 20, y: 0, person: false }));
    const family = Array.from({ length: 30 }, () => ({ x: 100, y: 0, person: true }));
    for (const m of spreadPeople([...row, ...family]).slice(row.length)) {
      expect(Math.hypot(m.x - 100, m.y)).toBeLessThanOrEqual(51);
    }
  });
});

describe("people on the map", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  });
  afterEach(() => {
    document.body.innerHTML = "";
    vi.useRealTimers();
  });

  async function mount(extra: Record<string, unknown> = {}) {
    const card = document.createElement("digitraffic-card") as DigitrafficCard;
    card.setConfig({ ...config, entity: "sensor.home_active_incidents", ...extra });
    card.hass = hassWithPeople();
    document.body.appendChild(card);
    await card.updateComplete;
    const map = card.shadowRoot!.querySelector("digitraffic-osm-map") as DigitrafficOsmMap;
    await map.updateComplete;
    const opened: string[] = [];
    card.addEventListener("hass-more-info", (ev) =>
      opened.push((ev as CustomEvent).detail.entityId),
    );
    return { card, map, opened };
  }

  const markers = (map: DigitrafficOsmMap) => [
    ...map.shadowRoot!.querySelectorAll<HTMLButtonElement>(".marker.person"),
  ];

  it("draws the picture, or the initials", async () => {
    const { map } = await mount();
    const [anna, ville] = markers(map);
    expect(anna.getAttribute("aria-label")).toBe("Anna Virtanen: Work");
    const img = anna.querySelector("img")!;
    expect(img.getAttribute("src")).toBe("/api/image/serve/anna/512x512");
    img.dispatchEvent(new Event("error"));
    expect(img.classList.contains("missing")).toBe(true);
    expect(anna.textContent).toContain("AV");
    expect(ville.querySelector("img")).toBeNull();
    expect(ville.textContent).toContain("V");
  });

  it("does not move the view to people", async () => {
    const { map } = await mount();
    const { map: without } = await mount({ show_people: false });
    expect(markers(without)).toHaveLength(0);
    expect(map.view).toEqual(without.view);
  });

  it("opens Home Assistant's dialog on a tap, but not on a double tap", async () => {
    const { map, opened } = await mount();
    const [anna] = markers(map);
    anna.click();
    vi.advanceTimersByTime(500);
    expect(opened).toEqual(["person.anna"]);
    anna.click();
    anna.click();
    vi.advanceTimersByTime(500);
    expect(opened).toHaveLength(1);
  });

  it("shows the person in the panel of the full screen map", async () => {
    const { card, map, opened } = await mount();
    map.shadowRoot!.querySelector<HTMLButtonElement>(".full-btn")!.click();
    const full = document.querySelector("body > digitraffic-osm-map") as DigitrafficOsmMap;
    await full.updateComplete;
    markers(full)[0].click();
    await card.updateComplete;
    await full.updateComplete;
    const info = full.shadowRoot!.querySelector(".info")!;
    expect(info.textContent).toContain("Anna Virtanen");
    expect(info.textContent).toContain("Work");
    vi.advanceTimersByTime(500);
    expect(opened).toEqual([]);

    full.shadowRoot!.querySelector<HTMLButtonElement>(".full-btn")!.click();
    await card.updateComplete;
    expect(map.selected).toBeUndefined();
  });
});

describe("editor", () => {
  it("asks which people only when they are shown", async () => {
    const editor = document.createElement("digitraffic-card-editor") as DigitrafficCardEditor;
    editor.hass = hassWithPeople();
    document.body.appendChild(editor);
    const names = async (extra: Record<string, unknown>) => {
      editor.setConfig({ type: "custom:digitraffic-card", ...extra });
      await editor.updateComplete;
      const form = editor.shadowRoot!.querySelector("ha-form") as HTMLElement & {
        schema: ReturnType<typeof editorSchema>;
      };
      return form.schema.map((s) => s.name);
    };
    expect(await names({})).not.toContain("people");
    expect(await names({ show_people: true })).toContain("people");
    expect(await names({ show_people: true, show_map: false })).not.toContain("people");
    expect(localizer("fi")("editor.show_people")).toBe("Näytä henkilöt kartalla");
  });
});

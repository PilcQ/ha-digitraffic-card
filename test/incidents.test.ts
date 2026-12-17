import { describe, expect, it } from "vitest";
import {
  areaOf,
  areaPins,
  categorize,
  collectIncidents,
  durationLabel,
  estimatedLabel,
  findAreaSensors,
  findDetour,
  FINLAND_BOUNDS,
  KIND_ICONS,
  kindOf,
  formatDistance,
  mapBounds,
  roadLabel,
  shortTitle,
  summary,
  toIncident,
} from "../src/incidents";
import { localizer, type LocalizeKey } from "../src/localize";
import { KINDS } from "../src/types";
import { makeHass, pin } from "./fixtures";

const fi = localizer("fi");
const en = localizer("en");

describe("categorize", () => {
  it("uses the integration's category attribute", () => {
    expect(categorize({ category: "closure", type: "accident report" })).toBe("closure");
  });
  it("falls back to the pin icon of integration 0.1", () => {
    expect(categorize({ icon: "mdi:car-emergency" })).toBe("accident");
    expect(categorize({ icon: "mdi:road-variant" })).toBe("closure");
  });
  it("guesses from type and features", () => {
    expect(categorize({ type: "preliminary accident report" })).toBe("accident");
    expect(categorize({ features: ["Tie on suljettu liikenteeltä"] })).toBe("closure");
    expect(categorize({ type: "general", features: ["Työmaa"] })).toBe("other");
  });
});

describe("findDetour", () => {
  it("prefers the detour attribute", () => {
    expect(findDetour({ detour: "Kiertotie Vt 9 kautta" })).toBe("Kiertotie Vt 9 kautta");
  });
  it("finds a detour line in the comment, not a roundabout", () => {
    expect(findDetour({ comment: "Siltatyö.\nKiertotie: Hakunintie > Kairakatu" })).toBe(
      "Kiertotie: Hakunintie > Kairakatu",
    );
    expect(findDetour({ comment: "Työ kiertoliittymässä." })).toBeNull();
  });
  it("falls back to a feature", () => {
    expect(findDetour({ features: ["Paikalla on kiertotieopastus"] })).toBe(
      "Paikalla on kiertotieopastus",
    );
  });
});

describe("area pins", () => {
  const a = pin("a", 3);
  const b = pin("b", 1);
  const work = pin("w", 2);

  it("groups pins by the sensor's device (integration 0.2+)", () => {
    const hass = makeHass([a, b, work], {
      devices: {
        "sensor.home_active_incidents": "home",
        "geo_location.a": "home",
        "geo_location.b": "home",
        "geo_location.w": "work",
      },
    });
    expect(areaPins(hass, "sensor.home_active_incidents").map((p) => p.entity_id)).toEqual([
      "geo_location.a",
      "geo_location.b",
    ]);
  });

  it("returns nothing when the area has no pins but others do", () => {
    const hass = makeHass([work], {
      devices: { "sensor.home_active_incidents": "home", "geo_location.w": "work" },
    });
    expect(areaPins(hass, "sensor.home_active_incidents")).toEqual([]);
  });

  it("matches the sensor's incident list for integration 0.1", () => {
    const hass = makeHass([a, b]);
    hass.states["geo_location.other"] = pin("other", 5);
    expect(areaPins(hass, "sensor.home_active_incidents")).toHaveLength(2);
  });

  it("shows every pin without an entity and none for a missing sensor", () => {
    const hass = makeHass([a, b, work]);
    expect(areaPins(hass)).toHaveLength(3);
    expect(areaPins(hass, "sensor.nope")).toEqual([]);
  });

  it("ignores pins from other sources", () => {
    const hass = makeHass([a]);
    hass.states["geo_location.quake"] = { ...pin("quake", 1), entity_id: "geo_location.quake" };
    hass.states["geo_location.quake"].attributes.source = "usgs";
    expect(areaPins(hass).map((p) => p.entity_id)).toEqual(["geo_location.a"]);
  });
});

describe("collectIncidents", () => {
  it("sorts by distance and filters by type", () => {
    const hass = makeHass([
      pin("far", 12.5, { category: "accident" }),
      pin("near", 0.8, { category: "closure" }),
      pin("mid", 4, { category: "other" }),
    ]);
    const all = collectIncidents(hass, { type: "custom:digitraffic-card" });
    expect(all.map((i) => i.id)).toEqual(["NEAR", "MID", "FAR"]);
    const some = collectIncidents(hass, {
      type: "custom:digitraffic-card",
      types: ["accident", "closure"],
    });
    expect(some.map((i) => i.id)).toEqual(["NEAR", "FAR"]);
  });

  it("finds the area sensors", () => {
    expect(findAreaSensors(makeHass([]))).toEqual(["sensor.home_active_incidents"]);
  });
});

describe("formatting", () => {
  it("labels Finnish road classes", () => {
    expect(roadLabel(3, "fi", fi)).toBe("Vt 3");
    expect(roadLabel(50, "fi", fi)).toBe("Kt 50");
    expect(roadLabel(130, "fi", fi)).toBe("St 130");
    expect(roadLabel(2250, "fi", fi)).toBe("Mt 2250");
    expect(roadLabel(3, "en", en)).toBe("Road 3");
    expect(roadLabel(null, "fi", fi)).toBe("");
  });

  it("formats distance with the locale", () => {
    expect(formatDistance(4.23, "fi")).toBe("4,2 km");
    expect(formatDistance(4.23, "en")).toBe("4.2 km");
    expect(formatDistance(15.7, "en")).toBe("16 km");
    expect(formatDistance(null, "en")).toBe("");
  });

  it("describes how long an incident has lasted", () => {
    const now = new Date("2026-12-16T12:00:00Z");
    const incident = toIncident(pin("a", 1, { start_time: "2026-12-16T10:40:00+00:00" }));
    expect(durationLabel(incident, fi, now)).toBe("1 h 20 min");
    expect(durationLabel(incident, en, now)).toBe("for 1 h 20 min");
    const future = toIncident(pin("b", 1, { start_time: "2026-12-18T12:00:00Z" }));
    expect(durationLabel(future, fi, now)).toBe("alkaa 2 vrk päästä");
    expect(durationLabel(toIncident(pin("c", 1)), fi, now)).toBe("");
  });

  it("describes the estimated duration", () => {
    expect(estimatedLabel(toIncident(pin("a", 1, { estimated_duration: "Pitkä" })), fi)).toBe(
      "Pitkä",
    );
    expect(
      estimatedLabel(
        toIncident(pin("b", 1, { estimated_duration_min: 60, estimated_duration_max: 150 })),
        fi,
      ),
    ).toBe("1 h – 2 h 30 min");
    expect(estimatedLabel(toIncident(pin("c", 1, { estimated_duration_min: 30 })), en)).toBe(
      "30 min",
    );
    expect(estimatedLabel(toIncident(pin("d", 1)), en)).toBe("");
  });

  it("summarises the counts per type", () => {
    const incidents = [
      toIncident(pin("a", 1, { category: "accident" })),
      toIncident(pin("b", 1, { category: "accident" })),
      toIncident(pin("c", 1, { category: "closure" })),
    ];
    expect(summary(incidents, fi)).toBe("2 onnettomuutta · 1 sulku");
    expect(summary(incidents, en)).toBe("2 accidents · 1 closure");
  });
});

describe("shortTitle", () => {
  it("drops the road prefix and the announcement suffix", () => {
    expect(shortTitle("Tie 14112, eli Vappulantie, Hämeenlinna. Liikennetiedote.")).toBe(
      "Vappulantie, Hämeenlinna",
    );
    expect(shortTitle("Tie 79, Kittilä. Liikennetiedote onnettomuudesta.")).toBe("Kittilä");
    expect(shortTitle("Rautatienkatu, Tampere. Ensitiedote liikenneonnettomuudesta.")).toBe(
      "Rautatienkatu, Tampere",
    );
    expect(shortTitle("Liikennetiedote.")).toBe("Liikennetiedote.");
  });
});

describe("kind", () => {
  it("uses the integration's kind and icon table", () => {
    const incident = toIncident(pin("a", 1, { kind: "roadwork", category: "other" }));
    expect(incident.kind).toBe("roadwork");
    expect(KIND_ICONS[incident.kind]).toBe("mdi:traffic-cone");
  });
  it("falls back to the category for older integrations", () => {
    expect(kindOf({}, "accident")).toBe("accident");
    expect(kindOf({ kind: "bogus" }, "closure")).toBe("closure");
    expect(kindOf({}, "other")).toBe("other");
  });
  it("has an icon and both translations for every kind", () => {
    for (const kind of KINDS) {
      expect(KIND_ICONS[kind]).toMatch(/^mdi:/);
      expect(fi(`kind.${kind}` as LocalizeKey)).not.toContain("kind.");
      expect(en(`kind.${kind}` as LocalizeKey)).not.toContain("kind.");
    }
  });
});

describe("map bounds", () => {
  const inari = { latitude: 68.9, longitude: 27.0, radiusKm: 20 };

  it("reads the area from the sensor", () => {
    const hass = makeHass([]);
    expect(areaOf(hass, "sensor.home_active_incidents")).toBeNull();
    Object.assign(hass.states["sensor.home_active_incidents"].attributes, {
      center_latitude: 68.9,
      center_longitude: 27.0,
      radius_km: 20,
    });
    expect(areaOf(hass, "sensor.home_active_incidents")).toEqual(inari);
    expect(areaOf(hass)).toBeNull();
  });

  it("covers the area's radius even without incidents", () => {
    const [[s, w], [n, e]] = mapBounds(inari, [])!;
    expect((s + n) / 2).toBeCloseTo(68.9);
    expect((w + e) / 2).toBeCloseTo(27.0);
    expect((n - s) * 111.32).toBeCloseTo(40);
    expect(e - w).toBeGreaterThan(n - s); // longitude degrees are shorter up north
  });

  it("includes pins outside the radius and never home", () => {
    const far = toIncident(pin("far", 50, { latitude: 69.5, longitude: 27.0 }));
    const [, [n]] = mapBounds(inari, [far])!;
    expect(n).toBe(69.5);
  });

  it("shows Finland for a whole-country area and nothing without data", () => {
    expect(mapBounds({ ...inari, radiusKm: 0 }, [])).toEqual(FINLAND_BOUNDS);
    expect(mapBounds(null, [])).toBeNull();
    const one = toIncident(pin("a", 1, { latitude: 60, longitude: 25 }));
    expect(mapBounds(null, [one])).toEqual([
      [60, 25],
      [60, 25],
    ]);
  });
});

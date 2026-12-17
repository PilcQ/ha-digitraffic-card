import type { LocalizeFunc } from "./localize";
import {
  CATEGORIES,
  type Category,
  type DigitrafficCardConfig,
  type HassEntityState,
  type HomeAssistant,
  type Incident,
  KINDS,
  type Kind,
} from "./types";

export const SOURCE = "digitraffic";
export const INTEGRATION = "digitraffic";

export const CATEGORY_STYLE: Record<Category, { icon: string; color: string }> = {
  accident: { icon: "mdi:car-emergency", color: "#db4437" },
  closure: { icon: "mdi:road-variant", color: "#ff9800" },
  other: { icon: "mdi:alert", color: "#f4b400" },
};

/** Icons per event kind, the same ones the integration gives its map pins. */
export const KIND_ICONS: Record<Kind, string> = {
  accident: "mdi:car-emergency",
  fire: "mdi:fire",
  vehicle: "mdi:car-wrench",
  animal: "mdi:paw",
  obstacle: "mdi:sign-caution",
  weather: "mdi:weather-snowy-rainy",
  closure: "mdi:boom-gate",
  lane_closure: "mdi:arrow-collapse-horizontal",
  roadwork: "mdi:traffic-cone",
  ferry: "mdi:ferry",
  traffic_lights: "mdi:traffic-light",
  special_transport: "mdi:truck-trailer",
  restriction: "mdi:car-off",
  congestion: "mdi:car-multiple",
  other: "mdi:alert-circle",
};

/** Event kind from the integration (0.4+), or the closest match for older versions. */
export function kindOf(attrs: Record<string, unknown>, category: Category): Kind {
  const kind = attrs.kind;
  if (typeof kind === "string" && (KINDS as readonly string[]).includes(kind)) return kind as Kind;
  return category === "other" ? "other" : category;
}

const DETOUR = /kiertotie|detour/i;

const str = (value: unknown): string | null =>
  typeof value === "string" && value.trim() ? value.trim() : null;

const num = (value: unknown): number | null => {
  const n = typeof value === "number" ? value : typeof value === "string" ? parseFloat(value) : NaN;
  return Number.isFinite(n) ? n : null;
};

const date = (value: unknown): Date | null => {
  if (typeof value !== "string") return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
};

/** Category from the integration's attribute, or guessed for integration 0.1.x. */
export function categorize(attrs: Record<string, unknown>): Category {
  const category = attrs.category;
  if (typeof category === "string" && (CATEGORIES as string[]).includes(category)) {
    return category as Category;
  }
  if (attrs.icon === "mdi:car-emergency") return "accident";
  if (attrs.icon === "mdi:road-variant") return "closure";
  const features = Array.isArray(attrs.features) ? attrs.features.map(String) : [];
  const type = String(attrs.type ?? "").toLowerCase();
  const text = [String(attrs.friendly_name ?? attrs.title ?? ""), ...features]
    .join(" ")
    .toLowerCase();
  if (type.includes("accident") || text.includes("onnettomuus")) return "accident";
  if (text.includes("suljettu") || text.includes("closed")) return "closure";
  return "other";
}

/** Detour text from the integration's attribute, or found in the details for 0.1.x. */
export function findDetour(attrs: Record<string, unknown>): string | null {
  const given = str(attrs.detour);
  if (given) return given;
  const comment = str(attrs.comment);
  for (const line of comment?.split("\n") ?? []) {
    if (DETOUR.test(line)) return line.trim();
  }
  const features = Array.isArray(attrs.features) ? attrs.features.map(String) : [];
  return features.find((f) => DETOUR.test(f)) ?? null;
}

export function toIncident(state: HassEntityState): Incident {
  const a = state.attributes;
  const category = categorize(a);
  return {
    entityId: state.entity_id,
    id: str(a.external_id) ?? state.entity_id,
    title: str(a.title) ?? str(a.friendly_name) ?? state.entity_id,
    category,
    kind: kindOf(a, category),
    type: str(a.type) ?? "general",
    road: num(a.road),
    roadName: str(a.road_name),
    municipality: str(a.municipality),
    distanceKm: num(state.state),
    latitude: num(a.latitude),
    longitude: num(a.longitude),
    startTime: date(a.start_time),
    endTime: date(a.end_time),
    description: str(a.description),
    comment: str(a.comment),
    features: Array.isArray(a.features) ? a.features.map(String).filter(Boolean) : [],
    detour: findDetour(a),
    estimatedDuration: str(a.estimated_duration),
    estimatedMin: num(a.estimated_duration_min),
    estimatedMax: num(a.estimated_duration_max),
  };
}

/** All Digitraffic incident count sensors, one per area. */
export function findAreaSensors(hass: HomeAssistant): string[] {
  return Object.keys(hass.states)
    .filter((id) => id.startsWith("sensor."))
    .filter((id) => {
      const entry = hass.entities?.[id];
      if (entry?.platform) return entry.platform === INTEGRATION;
      const attrs = hass.states[id].attributes;
      return Array.isArray(attrs.incidents) && "total_in_finland" in attrs;
    })
    .sort();
}

/** Map pins of the area the card shows. */
export function areaPins(hass: HomeAssistant, entity?: string): HassEntityState[] {
  const pins = Object.values(hass.states).filter(
    (s) => s.entity_id.startsWith("geo_location.") && s.attributes.source === SOURCE,
  );
  if (!entity) return pins;
  const sensor = hass.states[entity];
  if (!sensor) return [];

  // Integration 0.2+: pins share the area's device with the sensor.
  const deviceId = hass.entities?.[entity]?.device_id;
  if (deviceId) {
    const linked = pins.filter((p) => hass.entities?.[p.entity_id]?.device_id === deviceId);
    if (linked.length || pins.every((p) => hass.entities?.[p.entity_id]?.device_id)) {
      return linked;
    }
  }

  // Integration 0.1: match the sensor's list of nearest incidents.
  const listed = Array.isArray(sensor.attributes.incidents) ? sensor.attributes.incidents : [];
  const ids = new Set(
    listed.map((i) => (i as Record<string, unknown>)?.situation_id).filter(Boolean),
  );
  if (ids.size) return pins.filter((p) => ids.has(p.attributes.external_id));
  return sensor.state === "0" ? [] : pins;
}

export function collectIncidents(hass: HomeAssistant, config: DigitrafficCardConfig): Incident[] {
  const types = config.types?.length ? config.types : CATEGORIES;
  return areaPins(hass, config.entity)
    .map(toIncident)
    .filter((i) => types.includes(i.category))
    .sort(
      (a, b) =>
        (a.distanceKm ?? Infinity) - (b.distanceKm ?? Infinity) || a.title.localeCompare(b.title),
    );
}

const TITLE_SUFFIX = /\s*(liikennetiedote|ensitiedote|traffic announcement)[^.]*\.?\s*$/i;
const TITLE_ROAD = /^(tie|road)\s+\d+\s*,\s*(eli\s+)?/i;

/**
 * Shorter row title: "Tie 14112, eli Vappulantie, Hämeenlinna. Liikennetiedote."
 * becomes "Vappulantie, Hämeenlinna". The road number and type are shown anyway.
 */
export function shortTitle(title: string): string {
  const short = title
    .replace(TITLE_SUFFIX, "")
    .replace(TITLE_ROAD, "")
    .replace(/\.\s*$/, "")
    .trim();
  return short || title;
}

/** Finnish road class from the road number: Vt 1–39, Kt 40–99, St 100–999, Mt 1000+. */
export function roadLabel(road: number | null, language: "fi" | "en", t: LocalizeFunc): string {
  if (road === null) return "";
  if (language !== "fi") return t("road", { road });
  const prefix = road < 40 ? "Vt" : road < 100 ? "Kt" : road < 1000 ? "St" : "Mt";
  return `${prefix} ${road}`;
}

export function formatMinutes(minutes: number, t: LocalizeFunc): string {
  const m = Math.max(0, Math.round(minutes));
  if (m < 60) return t("unit.min", { n: m });
  if (m < 24 * 60) {
    const h = Math.floor(m / 60);
    const rest = m % 60;
    return rest ? t("unit.h_min", { h, m: rest }) : t("unit.h", { n: h });
  }
  return t("unit.d", { n: Math.round(m / 1440) });
}

/** "for 1 h 20 min" or "starts in 2 h", relative to now. */
export function durationLabel(incident: Incident, t: LocalizeFunc, now = new Date()): string {
  if (!incident.startTime) return "";
  const diff = (now.getTime() - incident.startTime.getTime()) / 60000;
  if (diff < 0) return t("starts_in", { duration: formatMinutes(-diff, t) });
  return t("ongoing", { duration: formatMinutes(diff, t) });
}

export function estimatedLabel(incident: Incident, t: LocalizeFunc): string {
  if (incident.estimatedDuration) return incident.estimatedDuration;
  const { estimatedMin: min, estimatedMax: max } = incident;
  if (min !== null && max !== null && max !== min) {
    return `${formatMinutes(min, t)} – ${formatMinutes(max, t)}`;
  }
  const one = min ?? max;
  return one !== null ? formatMinutes(one, t) : "";
}

export function formatDistance(km: number | null, language: "fi" | "en"): string {
  if (km === null) return "";
  const digits = km < 10 ? 1 : 0;
  return `${km.toLocaleString(language, { maximumFractionDigits: digits, minimumFractionDigits: digits })} km`;
}

export function summary(incidents: Incident[], t: LocalizeFunc): string {
  return CATEGORIES.map((category) => {
    const count = incidents.filter((i) => i.category === category).length;
    if (!count) return "";
    return count === 1
      ? t(`summary.${category}_one` as const)
      : t(`summary.${category}` as const, { count });
  })
    .filter(Boolean)
    .join(" · ");
}

export interface Area {
  latitude: number;
  longitude: number;
  radiusKm: number;
}

/** The area's centre and radius from its sensor (integration 0.5+). */
export function areaOf(hass: HomeAssistant, entity?: string): Area | null {
  if (!entity) return null;
  const attrs = hass.states[entity]?.attributes ?? {};
  const latitude = num(attrs.center_latitude);
  const longitude = num(attrs.center_longitude);
  if (latitude === null || longitude === null) return null;
  return { latitude, longitude, radiusKm: num(attrs.radius_km) ?? 0 };
}

export type Bounds = [[number, number], [number, number]];

/** Finland, for areas that cover the whole country. */
export const FINLAND_BOUNDS: Bounds = [
  [59.7, 19.5],
  [70.1, 31.6],
];

const KM_PER_DEGREE = 111.32;

/**
 * What the map should show: the area around its centre and every pin.
 * Home is left out on purpose, so a card for Inari shows Inari even when
 * home is in Riihimäki. Null means nothing to fit (no area, no pins).
 */
export function mapBounds(area: Area | null, incidents: Incident[]): Bounds | null {
  const points: Array<[number, number]> = incidents
    .filter((i) => i.latitude !== null && i.longitude !== null)
    .map((i) => [i.latitude as number, i.longitude as number]);
  if (area) {
    if (area.radiusKm > 0) {
      const dLat = area.radiusKm / KM_PER_DEGREE;
      const dLon = area.radiusKm / (KM_PER_DEGREE * Math.cos((area.latitude * Math.PI) / 180));
      points.push(
        [area.latitude - dLat, area.longitude - dLon],
        [area.latitude + dLat, area.longitude + dLon],
      );
    } else if (!points.length) {
      return FINLAND_BOUNDS;
    }
  }
  if (!points.length) return null;
  const lats = points.map((p) => p[0]);
  const lons = points.map((p) => p[1]);
  return [
    [Math.min(...lats), Math.min(...lons)],
    [Math.max(...lats), Math.max(...lons)],
  ];
}

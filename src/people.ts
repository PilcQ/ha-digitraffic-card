import type { DigitrafficCardConfig, HassEntityState, HomeAssistant } from "./types";

export interface Person {
  entityId: string;
  name: string;
  /** Where the person is in words: home, away or the zone's name. */
  place: string;
  latitude: number;
  longitude: number;
  picture?: string;
}

export const isPerson = (id: string | undefined) => Boolean(id?.startsWith("person."));

const coordinates = (state: HassEntityState | undefined) => {
  const { latitude, longitude } = state?.attributes ?? {};
  return typeof latitude === "number" && typeof longitude === "number"
    ? { latitude, longitude }
    : null;
};

/** The people the card shows, when `show_people` is on. Those without a location are left out. */
export function collectPeople(hass: HomeAssistant, config: DigitrafficCardConfig): Person[] {
  if (!config.show_people) return [];
  const ids = config.people?.length
    ? config.people
    : Object.keys(hass.states).filter(isPerson).sort();
  return ids.flatMap((id) => {
    const state = hass.states[id];
    if (!state || !isPerson(id)) return [];
    // A router or Bluetooth tracker knows "home" but gives no coordinates.
    const place =
      coordinates(state) ?? (state.state === "home" ? coordinates(hass.states["zone.home"]) : null);
    if (!place) return [];
    const picture = state.attributes.entity_picture;
    return {
      entityId: id,
      name: String(state.attributes.friendly_name ?? id.slice("person.".length)),
      place: hass.formatEntityState?.(state) ?? state.state,
      ...place,
      picture:
        typeof picture === "string" && picture ? (hass.hassUrl?.(picture) ?? picture) : undefined,
    };
  });
}

/** Up to two initials, for a person without a picture. */
export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  return words
    .slice(0, 2)
    .map((word) => [...word][0].toUpperCase())
    .join("");
}

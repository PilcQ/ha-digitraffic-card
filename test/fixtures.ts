import type { HassEntityState, HomeAssistant } from "../src/types";

export function pin(
  id: string,
  distance: number,
  attrs: Record<string, unknown> = {},
): HassEntityState {
  return {
    entity_id: `geo_location.${id}`,
    state: String(distance),
    attributes: {
      source: "digitraffic",
      external_id: id.toUpperCase(),
      title: `Incident ${id}`,
      latitude: 60.2,
      longitude: 24.9,
      unit_of_measurement: "km",
      ...attrs,
    },
  };
}

export function makeHass(
  pins: HassEntityState[],
  options: { devices?: Record<string, string>; language?: string } = {},
): HomeAssistant {
  const states: Record<string, HassEntityState> = {
    "zone.home": {
      entity_id: "zone.home",
      state: "0",
      attributes: { latitude: 60.17, longitude: 24.94, friendly_name: "Home" },
    },
    "sensor.home_active_incidents": {
      entity_id: "sensor.home_active_incidents",
      state: String(pins.length),
      attributes: {
        accidents: 0,
        total_in_finland: 100,
        incidents: pins.map((p) => ({ situation_id: p.attributes.external_id })),
      },
    },
    "sensor.temperature": { entity_id: "sensor.temperature", state: "1", attributes: {} },
  };
  for (const p of pins) states[p.entity_id] = p;
  const entities: HomeAssistant["entities"] = {};
  for (const [entityId, deviceId] of Object.entries(options.devices ?? {})) {
    entities[entityId] = { entity_id: entityId, device_id: deviceId, platform: "digitraffic" };
  }
  return {
    states,
    entities: options.devices ? entities : undefined,
    locale: { language: options.language ?? "fi" },
  };
}

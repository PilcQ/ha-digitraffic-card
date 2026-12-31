export type Category = "accident" | "closure" | "other";

export const CATEGORIES: readonly Category[] = ["accident", "closure", "other"];

export const KINDS = [
  "accident",
  "fire",
  "vehicle",
  "animal",
  "obstacle",
  "weather",
  "closure",
  "lane_closure",
  "roadwork",
  "ferry",
  "traffic_lights",
  "special_transport",
  "restriction",
  "congestion",
  "other",
] as const;

export type Kind = (typeof KINDS)[number];

export type Language = "auto" | "fi" | "en";

export type MapTheme = "auto" | "light" | "dark";

export interface DigitrafficCardConfig {
  type: string;
  /** The area's incident count sensor, e.g. sensor.home_active_incidents. */
  entity?: string;
  title?: string;
  types?: Category[];
  max_rows?: number;
  show_map?: boolean;
  map_height?: number;
  show_home?: boolean;
  /** Show Home Assistant's people on the map. Default: false. */
  show_people?: boolean;
  /** Which people to show, e.g. person.anna. Empty shows everyone. */
  people?: string[];
  /** Moving the map in the card on a phone. Default: one_finger. */
  touch_pan?: "one_finger" | "two_fingers";
  /** Map colours: follow Home Assistant (auto), or always light or dark. */
  theme?: MapTheme;
  /** Own tile server, e.g. https://tiles.example.com/{z}/{x}/{y}.png. */
  tile_url?: string;
  language?: Language;
}

export interface HassEntityState {
  entity_id: string;
  state: string;
  attributes: Record<string, unknown>;
  last_changed?: string;
  last_updated?: string;
}

export interface HassEntityRegistryEntry {
  entity_id: string;
  device_id?: string | null;
  platform?: string;
}

/** The parts of the Home Assistant frontend `hass` object this card uses. */
export interface HomeAssistant {
  states: Record<string, HassEntityState>;
  entities?: Record<string, HassEntityRegistryEntry>;
  locale?: { language: string };
  language?: string;
  themes?: { darkMode?: boolean };
  formatEntityState?: (state: HassEntityState) => string;
  hassUrl?: (path: string) => string;
}

export interface Incident {
  entityId: string;
  id: string;
  title: string;
  category: Category;
  kind: Kind;
  type: string;
  road: number | null;
  roadName: string | null;
  municipality: string | null;
  distanceKm: number | null;
  latitude: number | null;
  longitude: number | null;
  startTime: Date | null;
  endTime: Date | null;
  description: string | null;
  comment: string | null;
  features: string[];
  detour: string | null;
  estimatedDuration: string | null;
  estimatedMin: number | null;
  estimatedMax: number | null;
}

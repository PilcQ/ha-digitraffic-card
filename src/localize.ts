import type { HomeAssistant, Language } from "./types";

const en = {
  title: "Traffic messages",
  no_incidents: "No traffic disruptions",
  no_entity: "No Digitraffic area found. Add the Digitraffic integration first.",
  entity_missing: "Entity not found: {entity}",
  more: "+{count} more",
  more_info: "Details",
  "category.accident": "Accident",
  "category.closure": "Closure",
  "category.other": "Other disruption",
  "kind.accident": "Accident",
  "kind.fire": "Fire",
  "kind.vehicle": "Stranded vehicle",
  "kind.animal": "Animal on the road",
  "kind.obstacle": "Obstacle",
  "kind.weather": "Weather",
  "kind.closure": "Road closed",
  "kind.lane_closure": "Lane closed",
  "kind.roadwork": "Roadworks",
  "kind.ferry": "Ferry",
  "kind.traffic_lights": "Traffic lights",
  "kind.special_transport": "Special transport",
  "kind.restriction": "Restriction",
  "kind.congestion": "Congestion",
  "kind.other": "Disruption",
  "summary.accident": "{count} accidents",
  "summary.accident_one": "1 accident",
  "summary.closure": "{count} closures",
  "summary.closure_one": "1 closure",
  "summary.other": "{count} other",
  "summary.other_one": "1 other",
  road: "Road {road}",
  ongoing: "for {duration}",
  starts_in: "starts in {duration}",
  "detail.description": "Location",
  "detail.features": "Details",
  "detail.comment": "Comment",
  "detail.detour": "Detour",
  "detail.estimated": "Estimated duration",
  "detail.start": "Started",
  "detail.end": "Ends",
  "detail.municipality": "Municipality",
  "unit.min": "{n} min",
  "unit.h": "{n} h",
  "unit.h_min": "{h} h {m} min",
  "unit.d": "{n} d",
  "editor.entity": "Area (incident sensor)",
  "editor.title": "Title (optional)",
  "editor.types": "Show types",
  "editor.max_rows": "Maximum rows",
  "editor.show_map": "Show map",
  "editor.map_height": "Map height",
  "editor.show_home": "Show home on the map",
  "editor.language": "Language",
  "editor.language.auto": "Same as Home Assistant",
  "editor.language.fi": "Suomi",
  "editor.language.en": "English",
  description: "Map and list of nearby traffic disruptions from Fintraffic Digitraffic.",
};

type Key = keyof typeof en;

const fi: Record<Key, string> = {
  title: "Liikennetiedotteet",
  no_incidents: "Ei liikennehäiriöitä",
  no_entity: "Digitraffic-aluetta ei löytynyt. Lisää ensin Digitraffic-integraatio.",
  entity_missing: "Entiteettiä ei löydy: {entity}",
  more: "+{count} muuta",
  more_info: "Lisätiedot",
  "category.accident": "Onnettomuus",
  "category.closure": "Sulku",
  "category.other": "Muu häiriö",
  "kind.accident": "Onnettomuus",
  "kind.fire": "Tulipalo",
  "kind.vehicle": "Ajoneuvo tiellä",
  "kind.animal": "Eläin tiellä",
  "kind.obstacle": "Este tiellä",
  "kind.weather": "Keli",
  "kind.closure": "Tie suljettu",
  "kind.lane_closure": "Kaista suljettu",
  "kind.roadwork": "Tietyö",
  "kind.ferry": "Lautta",
  "kind.traffic_lights": "Liikennevalot",
  "kind.special_transport": "Erikoiskuljetus",
  "kind.restriction": "Rajoitus",
  "kind.congestion": "Ruuhka",
  "kind.other": "Häiriö",
  "summary.accident": "{count} onnettomuutta",
  "summary.accident_one": "1 onnettomuus",
  "summary.closure": "{count} sulkua",
  "summary.closure_one": "1 sulku",
  "summary.other": "{count} muuta",
  "summary.other_one": "1 muu",
  road: "Tie {road}",
  ongoing: "{duration}",
  starts_in: "alkaa {duration} päästä",
  "detail.description": "Sijainti",
  "detail.features": "Tiedot",
  "detail.comment": "Lisätieto",
  "detail.detour": "Kiertotie",
  "detail.estimated": "Arvioitu kesto",
  "detail.start": "Alkoi",
  "detail.end": "Päättyy",
  "detail.municipality": "Kunta",
  "unit.min": "{n} min",
  "unit.h": "{n} h",
  "unit.h_min": "{h} h {m} min",
  "unit.d": "{n} vrk",
  "editor.entity": "Alue (häiriöanturi)",
  "editor.title": "Otsikko (valinnainen)",
  "editor.types": "Näytettävät tyypit",
  "editor.max_rows": "Rivejä enintään",
  "editor.show_map": "Näytä kartta",
  "editor.map_height": "Kartan korkeus",
  "editor.show_home": "Näytä koti kartalla",
  "editor.language": "Kieli",
  "editor.language.auto": "Sama kuin Home Assistantissa",
  "editor.language.fi": "Suomi",
  "editor.language.en": "English",
  description: "Kartta ja lista lähialueen liikennehäiriöistä (Fintraffic Digitraffic).",
};

const TRANSLATIONS: Record<"fi" | "en", Record<Key, string>> = { fi, en };

export type LocalizeKey = Key;
export type LocalizeFunc = (key: Key, params?: Record<string, string | number>) => string;

export function resolveLanguage(hass: HomeAssistant | undefined, setting?: Language): "fi" | "en" {
  if (setting === "fi" || setting === "en") return setting;
  const lang = hass?.locale?.language ?? hass?.language ?? navigator.language ?? "en";
  return lang.toLowerCase().startsWith("fi") ? "fi" : "en";
}

export function localizer(language: "fi" | "en"): LocalizeFunc {
  const table = TRANSLATIONS[language];
  return (key, params) => {
    let text = table[key] ?? en[key] ?? key;
    for (const [name, value] of Object.entries(params ?? {})) {
      text = text.replaceAll(`{${name}}`, String(value));
    }
    return text;
  };
}

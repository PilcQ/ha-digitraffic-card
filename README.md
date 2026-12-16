# Digitraffic Card for Home Assistant

[![Validate](https://github.com/PilcQ/ha-digitraffic-card/actions/workflows/validate.yml/badge.svg)](https://github.com/PilcQ/ha-digitraffic-card/actions/workflows/validate.yml)
[![Tests](https://github.com/PilcQ/ha-digitraffic-card/actions/workflows/tests.yml/badge.svg)](https://github.com/PilcQ/ha-digitraffic-card/actions/workflows/tests.yml)
[![Marketplace](https://img.shields.io/badge/Home%20Assistant-Marketplace-41BDF5.svg?logo=homeassistant&logoColor=white)](https://my.home-assistant.io/redirect/marketplace_repository/?owner=PilcQ&repository=ha-digitraffic-card&category=plugin)
[![GitHub release](https://img.shields.io/github/v/release/PilcQ/ha-digitraffic-card)](https://github.com/PilcQ/ha-digitraffic-card/releases)
[![License](https://img.shields.io/github/license/PilcQ/ha-digitraffic-card)](LICENSE)
[![Home Assistant](https://img.shields.io/badge/Home%20Assistant-2026.3%2B-41BDF5.svg?logo=homeassistant&logoColor=white)](https://www.home-assistant.io/)
[![Installations](https://img.shields.io/github/downloads/PilcQ/ha-digitraffic-card/total?label=installations&color=41BDF5&logo=homeassistant&logoColor=white)](https://github.com/PilcQ/ha-digitraffic-card/releases)
[![Last commit](https://img.shields.io/github/last-commit/PilcQ/ha-digitraffic-card)](https://github.com/PilcQ/ha-digitraffic-card/commits/main)
[![Issues](https://img.shields.io/github/issues/PilcQ/ha-digitraffic-card)](https://github.com/PilcQ/ha-digitraffic-card/issues)
[![Stars](https://img.shields.io/github/stars/PilcQ/ha-digitraffic-card?style=flat)](https://github.com/PilcQ/ha-digitraffic-card/stargazers)
[![Buy Me a Coffee](https://img.shields.io/badge/Buy%20me%20a%20coffee-pilcq-FFDD00?logo=buymeacoffee&logoColor=black)](https://www.buymeacoffee.com/pilcq)

A dashboard card for the [Digitraffic Traffic Messages](https://github.com/PilcQ/ha-digitraffic) integration: a map and a list of nearby accidents, road closures and other traffic disruptions in Finland, nearest first.

> 🇫🇮 **Suomeksi:** Kojelautakortti Digitraffic-integraatiolle. Kartta ja lista lähimmistä onnettomuuksista, tiesuluista ja muista liikennehäiriöistä. Rivin painallus avaa koko tiedotteen ja kohdistaa kartan häiriöön. Kortin asetukset tehdään visuaalisella editorilla, ja kortti on suomeksi ja englanniksi.

## Features

- 🗺️ **Map and list in one card.** The map uses Home Assistant's own map, so it follows your theme.
- 📏 **Nearest first.** Each row shows the road (Vt 3, Kt 50, St 130, Mt 2250), how long the disruption has lasted and the distance.
- 🚨 **Colours and icons by type:** accidents red, closures orange, other disruptions yellow, on the list and on the map.
- 👆 **Tap a row** to open the full announcement (location, details, detour, estimated duration, start and end) and to centre the map on it.
- 🏠 **One card per area.** Pick Home, Work or the cottage if you added the integration several times.
- 🎛️ **Visual editor**, no YAML needed: area, types, maximum rows, map on or off, map height, language.
- 🇫🇮 🇬🇧 Finnish and English. By default the card follows your Home Assistant language.

## Requirements

- Home Assistant 2026.3 or newer
- The [Digitraffic Traffic Messages](https://github.com/PilcQ/ha-digitraffic) integration. Version 0.2.0 or newer is recommended: it adds the detour, estimated duration and per-area grouping that the card uses. Older versions work with fewer details.

## Installation

### Marketplace (recommended)

[![Open your Home Assistant instance and open a repository in the Marketplace.](https://my.home-assistant.io/badges/marketplace_repository.svg)](https://my.home-assistant.io/redirect/marketplace_repository/?owner=PilcQ&repository=ha-digitraffic-card&category=plugin)

1. Click the button above, or search for **Digitraffic Card** in the Home Assistant Marketplace.
2. Install it. The Marketplace adds the dashboard resource for you.
3. Reload the browser.

### Manual

1. Download `digitraffic-card.js` from the [latest release](https://github.com/PilcQ/ha-digitraffic-card/releases/latest).
2. Copy it to `config/www/digitraffic-card.js`.
3. Go to **Settings → Dashboards → ⋮ → Resources → Add resource**, enter `/local/digitraffic-card.js` and choose **JavaScript module**.
4. Reload the browser.

## Adding the card

Go to **Edit dashboard → Add card** and search for **Digitraffic**. Or choose **Manual** and paste:

```yaml
type: custom:digitraffic-card
entity: sensor.home_active_incidents
title: Traffic near home
max_rows: 5
show_map: true
map_height: 220
types:
  - accident
  - closure
  - other
```

Change `sensor.home_active_incidents` if you named the area something other than Home.

A smaller card for a phone, with accidents and closures only and no map:

```yaml
type: custom:digitraffic-card
entity: sensor.home_active_incidents
show_map: false
max_rows: 3
types:
  - accident
  - closure
```

## Options

| Option       | Description                                                                                   | Default                       |
| ------------ | --------------------------------------------------------------------------------------------- | ----------------------------- |
| `entity`     | The area's incident sensor, for example `sensor.home_active_incidents`. Empty shows all areas | all areas                     |
| `title`      | Card title                                                                                    | Traffic messages              |
| `types`      | Which types to show: `accident`, `closure`, `other`                                           | all                           |
| `max_rows`   | Rows shown before **+N more**                                                                 | `5`                           |
| `show_map`   | Show the map                                                                                  | `true`                        |
| `map_height` | Map height in pixels                                                                          | `220`                         |
| `show_home`  | Show your home on the map                                                                     | `true`                        |
| `language`   | `auto`, `fi` or `en`                                                                          | `auto` (Home Assistant's own) |

## Data and attribution

Data comes from [Fintraffic / digitraffic.fi](https://www.digitraffic.fi/en/), licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), through the Digitraffic integration. Announcements are published in Finnish. This is an unofficial card and is not affiliated with Fintraffic.

## Development

```bash
npm ci
npm test          # unit tests
npm run build     # dist/digitraffic-card.js
npm run watch     # rebuild on change
```

Releases are made from **Actions → Release → Run workflow**: it tests, builds and attaches `digitraffic-card.js` to a new GitHub release.

## Support

- 🐛 Found a bug or have an idea? [Open an issue](https://github.com/PilcQ/ha-digitraffic-card/issues).
- 💬 Include the card's YAML and any errors from the browser console with bug reports.
- ⭐ If you find this useful, star the repository.

If this card helps you, you can support its development:

<a href="https://www.buymeacoffee.com/pilcq" target="_blank"><img src="https://cdn.buymeacoffee.com/buttons/v2/default-yellow.png" alt="Buy Me A Coffee" height="50"></a>

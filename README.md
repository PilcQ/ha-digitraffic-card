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

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshot-dark.png">
  <img src="docs/screenshot.png" alt="Digitraffic card: a map with incident icons and a list of nearby accidents, closures and roadworks" width="800">
</picture>

_Illustrative example with made-up incidents near Riihimäki. In Home Assistant the map is the built-in map._

> 🇫🇮 **Suomeksi:** Kojelautakortti Digitraffic-integraatiolle. Kartta ja lista lähimmistä onnettomuuksista, tiesuluista ja muista liikennehäiriöistä. Rivin painallus avaa koko tiedotteen ja kohdistaa kartan häiriöön. Kortin asetukset tehdään visuaalisella editorilla, ja kortti on suomeksi ja englanniksi.

## Features

- 🗺️ **Map and list in one card.** The map uses Home Assistant's own map, so it follows your theme.
- 📏 **Nearest first.** Each row shows the road (Vt 3, Kt 50, St 130, Mt 2250), how long the disruption has lasted and the distance.
- 🚨 **An icon for what is happening** (accident, roadworks, closure, stranded vehicle, animal, weather…) on the map pins and in the list, coloured by type: accidents red, closures orange, others yellow. See [Icons](#icons).
- 👆 **Tap a row** to open the full announcement (location, details, detour, estimated duration, start and end) and to centre the map on it.
- 🏠 **One card per area.** Pick Home, Work or the cottage if you added the integration several times. The map always shows the chosen area (its centre and radius) and its incidents, even when your home is elsewhere.
- 🎛️ **Visual editor**, no YAML needed: area, types, maximum rows, map on or off, map height, language.
- 🇫🇮 🇬🇧 Finnish and English. By default the card follows your Home Assistant language.

## Requirements

- Home Assistant 2026.3 or newer
- The [Digitraffic Traffic Messages](https://github.com/PilcQ/ha-digitraffic) integration, version 0.3.0 or newer, which includes this card.

## Installation

**The card comes with the [Digitraffic integration](https://github.com/PilcQ/ha-digitraffic) from version 0.3.0.** It loads automatically and is updated together with the integration, so there is nothing else to install. Reload the browser once after installing or updating the integration.

### Without the integration's copy (advanced)

Only needed if you want a different card version than the one bundled with the integration.

1. Download `digitraffic-card.js` from the [latest release](https://github.com/PilcQ/ha-digitraffic-card/releases/latest).
2. Copy it to `config/www/digitraffic-card.js`.
3. Go to **Settings → Dashboards → ⋮ → Resources → Add resource**, enter `/local/digitraffic-card.js` and choose **JavaScript module**.
4. Reload the browser.

If both copies are present, the first one to load is used.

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

## Icons

Each incident gets an icon for what is happening. The same icon is used on the map pin, in the card's list and as the `geo_location` entity's icon. The colour comes from the type: red for accidents, orange for closures and yellow for everything else. The first matching kind in this table wins, and the announcement's own details are checked before its title and comment.

|                                            Icon                                             | Kind (`kind`)       | Suomeksi        | English            | Shown when the announcement mentions                                 |
| :-----------------------------------------------------------------------------------------: | ------------------- | --------------- | ------------------ | -------------------------------------------------------------------- |
|          <img src="docs/icons/accident.svg" width="32" height="32" alt="Accident">          | `accident`          | Onnettomuus     | Accident           | an accident report, or the feature _Onnettomuus_                     |
|              <img src="docs/icons/fire.svg" width="32" height="32" alt="Fire">              | `fire`              | Tulipalo        | Fire               | fire or smoke                                                        |
|      <img src="docs/icons/vehicle.svg" width="32" height="32" alt="Stranded vehicle">       | `vehicle`           | Ajoneuvo tiellä | Stranded vehicle   | a broken-down or stopped vehicle                                     |
|      <img src="docs/icons/animal.svg" width="32" height="32" alt="Animal on the road">      | `animal`            | Eläin tiellä    | Animal on the road | an animal, elk or reindeer                                           |
|          <img src="docs/icons/obstacle.svg" width="32" height="32" alt="Obstacle">          | `obstacle`          | Este tiellä     | Obstacle           | an obstacle, fallen tree or debris                                   |
|           <img src="docs/icons/weather.svg" width="32" height="32" alt="Weather">           | `weather`           | Keli            | Weather            | slippery road, snow, ice, flood, storm, wind, fog or poor visibility |
|         <img src="docs/icons/closure.svg" width="32" height="32" alt="Road closed">         | `closure`           | Tie suljettu    | Road closed        | the road is closed                                                   |
|      <img src="docs/icons/lane_closure.svg" width="32" height="32" alt="Lane closed">       | `lane_closure`      | Kaista suljettu | Lane closed        | one or more lanes are closed                                         |
|         <img src="docs/icons/roadwork.svg" width="32" height="32" alt="Roadworks">          | `roadwork`          | Tietyö          | Roadworks          | roadworks, maintenance or paving                                     |
|             <img src="docs/icons/ferry.svg" width="32" height="32" alt="Ferry">             | `ferry`             | Lautta          | Ferry              | a ferry is stopped or restricted                                     |
|    <img src="docs/icons/traffic_lights.svg" width="32" height="32" alt="Traffic lights">    | `traffic_lights`    | Liikennevalot   | Traffic lights     | traffic lights are out of order                                      |
| <img src="docs/icons/special_transport.svg" width="32" height="32" alt="Special transport"> | `special_transport` | Erikoiskuljetus | Special transport  | an oversize transport                                                |
|       <img src="docs/icons/restriction.svg" width="32" height="32" alt="Restriction">       | `restriction`       | Rajoitus        | Restriction        | height, weight or speed limits                                       |
|        <img src="docs/icons/congestion.svg" width="32" height="32" alt="Congestion">        | `congestion`        | Ruuhka          | Congestion         | queues or congestion                                                 |
|          <img src="docs/icons/other.svg" width="32" height="32" alt="Disruption">           | `other`             | Häiriö          | Disruption         | anything else                                                        |

Event kinds need the Digitraffic integration 0.4.0 or newer. With older versions the card shows only the accident, closure and other icons.

## Options

| Option       | Description                                                                                   | Default                       |
| ------------ | --------------------------------------------------------------------------------------------- | ----------------------------- |
| `entity`     | The area's incident sensor, for example `sensor.home_active_incidents`. Empty shows all areas | all areas                     |
| `title`      | Card title                                                                                    | Traffic messages              |
| `types`      | Which types to show: `accident`, `closure`, `other`                                           | all                           |
| `max_rows`   | Rows shown before **+N more**                                                                 | `5`                           |
| `show_map`   | Show the map                                                                                  | `true`                        |
| `map_height` | Map height in pixels                                                                          | `220`                         |
| `show_home`  | Show your home on the map (it never moves the view away from the area)                        | `true`                        |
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

Releases are made from **Actions → Release → Run workflow**: it tests, builds and attaches `digitraffic-card.js` to a new GitHub release. The next integration release bundles the latest card release.

## Support

- 🐛 Found a bug or have an idea? [Open an issue](https://github.com/PilcQ/ha-digitraffic-card/issues).
- 💬 Include the card's YAML and any errors from the browser console with bug reports.
- ⭐ If you find this useful, star the repository.

If this card helps you, you can support its development:

<a href="https://www.buymeacoffee.com/pilcq" target="_blank"><img src="https://cdn.buymeacoffee.com/buttons/v2/default-yellow.png" alt="Buy Me A Coffee" height="50"></a>

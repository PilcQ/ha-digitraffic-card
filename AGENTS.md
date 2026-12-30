# AGENTS.md

## Common rules (same in every PilcQ repo)

- Do not read the whole repository. Start with the files under "What to read first" and read more only when the task needs it.
- Search large files before reading them, and read only the relevant part.
- For bugs, find the cause first: read the failing code and every caller. For security reviews, read all related code.
- Make the smallest change that solves the task. No unrelated refactoring or new dependencies without asking.
- Run the tests before saying a change works. Say what you could not run.
- The repo is public: never commit secrets, private keys, tokens or personal data.
- Work on a branch and open a pull request. Do not push to `main`, tag or release without permission.
- Update `README.md` when behaviour, setup or files change.

## What to read first

Dashboard card for the Digitraffic integration (PilcQ/ha-digitraffic), written in TypeScript.

1. `README.md` (only the sections the task needs)
2. `src/digitraffic-card.ts`
3. `src/types.ts`
4. `package.json`

## Where things are

- Card: `src/digitraffic-card.ts`; editor: `src/editor.ts`
- Incidents and map: `src/incidents.ts`, `src/osm-map.ts`; texts: `src/localize.ts`
- Tests: `test/`

## Test

```bash
npm ci
npm run lint
npm run typecheck
npm test
npm run build
```

## Do not break

- `dist/` is build output: edit `src/` only.
- Releases run from Actions ("Run workflow"). The next PilcQ/ha-digitraffic release bundles the latest card release.
- Distribution is the Home Assistant Marketplace, not HACS. Once accepted to the Marketplace, the major version is at least 1.
- Releases are GitHub Releases with a downloadable file attached.
- `README.md` keeps its badges and, at the bottom, the support info with the Buy Me a Coffee (pilcq) link and badge.

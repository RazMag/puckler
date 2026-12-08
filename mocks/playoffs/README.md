# Playoff mock

Playoff-time views only get exercised a couple of months a year. This mock lets you work on them any time. It replays the 2025-26 playoffs from real NHL data, moved so that a chosen moment is tonight. The spoiler shield runs on the real clock, so last night's games are taped just as they would be in the real playoffs.

```bash
npm run dev:playoffs                                       # http://localhost:3020
PUCKLER_MOCK_AT=2026-05-30T04:00:00Z npm run dev:playoffs  # another moment
```

In the Claude desktop app, the launch config `puckler-playoff-mock` runs the same command.

## What it does

- It sets `PUCKLER_PLAYOFF_MOCK=1`. With that set, `getStandings`, `getStandingsOn`, `getLeagueWeek` and `getTeamSchedule` in `src/lib/nhl/api.ts` read `fixtures/` instead of the live API. Rosters, stats and box scores still come from the live API.
- It never turns on in a production build (`NODE_ENV=production`), and `mocks/` is left out of the container image.
- It runs with a made-up crew in `mocks/playoffs/data/` (gitignored). That folder is seeded from `crew.json` on the first run. Edit the picks in the Draft Room, or delete the folder to start over.

The code is in `src/lib/mock/`: `replay.ts` handles moving dates to tonight and has tests, and `playoffs.ts` reads the fixtures.

## Moments worth trying

| `PUCKLER_MOCK_AT`                | What's on                                                               |
| -------------------------------- | ----------------------------------------------------------------------- |
| `2026-05-10T01:45:00Z`           | Round 2, with MIN–COL game 3 live                                       |
| `2026-05-14T22:00:00Z`           | MIN's elimination in game 5 is taped, so two crew picks are still alive |
| `2026-05-19T23:30:00Z` (default) | MTL won game 7 in overtime last night                                   |
| `2026-05-30T04:00:00Z`           | MTL is out in the Conf. Final, so every crew team is done               |

## Fixtures

These are raw NHL API responses, so the mock goes through the same schemas and normalizers as live data.

- `standings-final.json`: `/v1/standings/2026-04-17`, the final 2025-26 regular-season standings.
- `schedule-XXX.json`: `/v1/club-schedule-season/XXX/20252026`. A crew team without a fixture simply has no games. To add a club, save its schedule the same way.

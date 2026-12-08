/*
 * The playoff mock, for working on playoff-time views outside the playoffs.
 *
 * With PUCKLER_PLAYOFF_MOCK=1 (never in production) the NHL standings and
 * schedule loaders in @/lib/nhl/api read the 2025-26 season from
 * mocks/playoffs/fixtures instead of the live API, replayed so that the
 * moment in PUCKLER_MOCK_AT (default: ./replay.ts DEFAULT_MOMENT) is
 * tonight. Rosters, stats and box scores still come from the live API.
 *
 * `npm run dev:playoffs` runs it with a made-up crew; see mocks/playoffs/README.md.
 */
import "server-only";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { addDays } from "@/lib/spoilers/shield";
import { normalizeSchedule, normalizeStandings } from "@/lib/nhl/normalize";
import { clubScheduleResponseSchema, standingsResponseSchema } from "@/lib/nhl/schemas";
import type { Game, LeagueGame, Standings } from "@/lib/nhl/types";
import { mockEnabled, mockMoment, replayGames, type RawGame } from "./replay";

export const PLAYOFF_MOCK = mockEnabled(process.env);

const FIXTURES = path.join(process.cwd(), "mocks", "playoffs", "fixtures");

async function fixture(name: string): Promise<unknown> {
  return JSON.parse(await readFile(path.join(FIXTURES, name), "utf8"));
}

/** The final 2025-26 regular-season standings. */
export async function mockStandings(): Promise<Standings> {
  return normalizeStandings(standingsResponseSchema.parse(await fixture("standings-final.json")));
}

/** A club's 2025-26 schedule as it stood at the mock moment; empty for a club without a fixture. */
export async function mockSchedule(abbrev: string): Promise<Game[]> {
  let raw: { games: RawGame[] };
  try {
    raw = (await fixture(`schedule-${abbrev}.json`)) as { games: RawGame[] };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
  const games = replayGames(raw.games, { at: mockMoment(process.env), now: new Date() });
  return normalizeSchedule(clubScheduleResponseSchema.parse({ ...raw, games }));
}

/**
 * The league's week from `date`, as far as the fixtures know it: every game
 * of the clubs with a schedule fixture in those seven days.
 */
export async function mockLeagueWeek(date: string): Promise<LeagueGame[]> {
  const clubs = (await readdir(FIXTURES)).flatMap((name) => /^schedule-([A-Z]{3})\.json$/.exec(name)?.[1] ?? []);
  const end = addDays(date, 7);
  const games = (await Promise.all(clubs.map(mockSchedule)))
    .flat()
    .filter((g) => g.gameDate >= date && g.gameDate < end);
  return [...new Map(games.map((g) => [g.id, g])).values()].toSorted((a, b) =>
    a.startTimeUTC.localeCompare(b.startTimeUTC),
  );
}

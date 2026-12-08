import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { seriesOf } from "@/lib/domain/playoffs";
import { normalizeSchedule } from "@/lib/nhl/normalize";
import { clubScheduleResponseSchema } from "@/lib/nhl/schemas";
import { addDays } from "@/lib/spoilers/shield";
import { DEFAULT_MOMENT, mockEnabled, mockMoment, replayGames, shiftDays, unplayed, type RawGame } from "./replay";

const fixture = (club: string) =>
  JSON.parse(
    readFileSync(path.join(process.cwd(), "mocks", "playoffs", "fixtures", `schedule-${club}.json`), "utf8"),
  ) as { games: RawGame[] };

/** A club's schedule replayed at `at` on `now`, through the same schema and normalizer as live data. */
function replay(club: string, at: string, now: Date) {
  const raw = fixture(club);
  const games = replayGames(raw.games, { at: Date.parse(at), now });
  return normalizeSchedule(clubScheduleResponseSchema.parse({ ...raw, games }));
}

const NOW = new Date("2026-12-08T17:00:00Z");

describe("mockEnabled", () => {
  it("is on when asked for in development", () => {
    expect(mockEnabled({ PUCKLER_PLAYOFF_MOCK: "1", NODE_ENV: "development" })).toBe(true);
  });

  it("is off unless asked for", () => {
    expect(mockEnabled({ NODE_ENV: "development" })).toBe(false);
    expect(mockEnabled({ PUCKLER_PLAYOFF_MOCK: "true", NODE_ENV: "development" })).toBe(false);
  });

  it("is never on in production", () => {
    expect(mockEnabled({ PUCKLER_PLAYOFF_MOCK: "1", NODE_ENV: "production" })).toBe(false);
  });
});

describe("mockMoment", () => {
  it("defaults to the night after MTL's game 7", () => {
    expect(mockMoment({})).toBe(Date.parse(DEFAULT_MOMENT));
  });

  it("takes PUCKLER_MOCK_AT", () => {
    expect(mockMoment({ PUCKLER_MOCK_AT: "2026-05-30T04:00:00Z" })).toBe(Date.parse("2026-05-30T04:00:00Z"));
  });

  it("refuses a value that isn't a date", () => {
    expect(() => mockMoment({ PUCKLER_MOCK_AT: "tonight" })).toThrow(/PUCKLER_MOCK_AT/);
  });
});

describe("shiftDays", () => {
  it("moves the moment's Eastern day onto today's", () => {
    const at = Date.parse(DEFAULT_MOMENT); // May 19, 7:30 PM ET
    expect(addDays("2026-05-19", shiftDays(at, NOW))).toBe("2026-12-08");
  });

  it("goes by Eastern days, not UTC ones", () => {
    const lateEvening = new Date("2026-12-09T03:00:00Z"); // still Dec 8 in New York
    expect(shiftDays(Date.parse(DEFAULT_MOMENT), lateEvening)).toBe(shiftDays(Date.parse(DEFAULT_MOMENT), NOW));
    const lateMoment = Date.parse("2026-05-20T03:00:00Z"); // still May 19 in New York
    expect(shiftDays(lateMoment, NOW)).toBe(shiftDays(Date.parse(DEFAULT_MOMENT), NOW));
  });
});

describe("replayGames", () => {
  it("replays the default moment: MTL won game 7 last night, the conference final is drawn up", () => {
    const games = replay("MTL", DEFAULT_MOMENT, NOW);
    const [r1, r2, cf, ...rest] = seriesOf(games, "MTL");
    expect(rest).toEqual([]);
    expect([r1?.won, r2?.opponent, r2?.wins, r2?.losses]).toEqual([true, "BUF", 4, 3]);
    expect(r2?.games.at(-1)?.gameDate).toBe("2026-12-07");
    expect([cf?.opponent, cf?.wins, cf?.losses, cf?.next?.gameDate]).toEqual(["CAR", 0, 0, "2026-12-10"]);
  });

  it("turns games after the moment back into upcoming ones", () => {
    const later = replay("MTL", DEFAULT_MOMENT, NOW).filter((g) => g.startTimeUTC > "2026-12-08T23:30:00Z");
    expect(later.length).toBeGreaterThan(0);
    for (const game of later) {
      expect(game.phase).toBe("upcoming");
      expect([game.away.score, game.home.score]).toEqual([null, null]);
    }
  });

  it("leaves off a round whose games weren't on the schedule yet", () => {
    // May 14: MTL–BUF is 2–2 and the conference final is a week off.
    const series = seriesOf(replay("MTL", "2026-05-14T22:00:00Z", NOW), "MTL");
    expect(series.map((s) => s.opponent)).toEqual(["TBL", "BUF"]);
    expect([series[1]?.wins, series[1]?.losses]).toEqual([2, 2]);
  });

  it("shows a game that was on at the moment in progress", () => {
    const games = replay("MIN", "2026-05-10T01:45:00Z", NOW);
    const live = games.find((g) => g.phase === "live");
    expect(live).toMatchObject({
      id: 2025030233,
      away: { abbrev: "COL", score: 1 },
      home: { abbrev: "MIN", score: 2 },
    });
  });

  it("keeps the regular season, played in full", () => {
    const regular = replay("MTL", DEFAULT_MOMENT, NOW).filter((g) => g.gameType === 2);
    expect(regular).toHaveLength(84 - 2);
    expect(regular.every((g) => g.phase === "final")).toBe(true);
  });
});

describe("unplayed", () => {
  it("drops the score, the outcome and every highlight", () => {
    const final = fixture("MTL").games.find((g) => g.gameType === 3)!;
    const game = unplayed(final);
    expect(game.gameState).toBe("FUT");
    expect(Object.keys(game).filter((k) => /outcome|period|recap|condensed|winning/i.test(k))).toEqual([]);
    expect(game.awayTeam).not.toHaveProperty("score");
    expect(game.homeTeam).not.toHaveProperty("score");
  });
});

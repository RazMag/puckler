import { describe, expect, it } from "vitest";
import standingsJson from "@/lib/nhl/__fixtures__/standings.json";
import torJson from "@/lib/nhl/__fixtures__/schedule-TOR.json";
import mtlJson from "@/lib/nhl/__fixtures__/schedule-MTL.json";
import { normalizeGame, normalizeSchedule, normalizeStandings } from "@/lib/nhl/normalize";
import { clubScheduleResponseSchema, standingsResponseSchema } from "@/lib/nhl/schemas";
import type { CrewMember } from "@/lib/crew/types";
import type { Game } from "@/lib/nhl/types";
import { SEASON_GAMES } from "@/lib/nhl/league";
import { initials, rankCrew, shorthand } from "./crew-standings";
import { conferenceTables, playoffStatus } from "./division";
import { benchReports, onDeck, played, recordIn, resultFor, rivalries, seriesText, streakIn } from "./faceoffs";
import { compactHighlights, highlightsFor } from "@/lib/nhl/highlights";

const { teams } = normalizeStandings(standingsResponseSchema.parse(standingsJson));
const schedules = new Map([
  ["TOR", normalizeSchedule(clubScheduleResponseSchema.parse(torJson))],
  ["MTL", normalizeSchedule(clubScheduleResponseSchema.parse(mtlJson))],
]);

const crew: CrewMember[] = [
  { id: "1", name: "Raz", team: "TOR" },
  { id: "2", name: "Dana Cohen", team: "MTL" },
  { id: "3", name: "Noa", team: "NYR" },
];

describe("standings fixture", () => {
  it("parses all 32 teams in league order", () => {
    expect(teams).toHaveLength(32);
    expect(teams.map((t) => t.leagueRank)).toEqual([...teams.map((t) => t.leagueRank)].sort((a, b) => a - b));
  });
});

describe("rankCrew", () => {
  const rows = rankCrew(crew, teams);

  it("orders members by their team's league rank", () => {
    expect(rows.map((r) => r.member.team)).toEqual(["NYR", "TOR", "MTL"]);
    expect(rows.map((r) => r.rank)).toEqual([1, 2, 3]);
  });

  it("measures the gap to the leader", () => {
    expect(rows[0]?.pointsBehindLeader).toBe(0);
    expect(rows[1]?.pointsBehindLeader).toBe(rows[0]!.team.points - rows[1]!.team.points);
  });

  it("projects points over a full season matching the real schedule length", () => {
    const regularSeason = schedules.get("TOR")!.filter((g) => g.gameType === 2).length;
    expect(SEASON_GAMES).toBe(regularSeason);
    for (const row of rows) {
      expect(row.projectedPoints).toBe(Math.round(row.team.pointPct * regularSeason * 2));
    }
  });

  it("skips members whose team is missing from standings", () => {
    expect(rankCrew([{ id: "x", name: "Ghost", team: "XXX" }], teams)).toEqual([]);
  });
});

describe("initials", () => {
  it("uses first and last name, or first two letters", () => {
    expect(initials("Dana Cohen")).toBe("DC");
    expect(initials("raz")).toBe("RA");
  });
});

describe("shorthand", () => {
  it("prefers the member's own shorthand over initials", () => {
    expect(shorthand({ name: "Doron", short: "DOR" })).toBe("DOR");
    expect(shorthand({ name: "Doron" })).toBe("DO");
  });
});

describe("playoff status", () => {
  const team = (abbrev: string) => teams.find((t) => t.abbrev === abbrev)!;

  it("classifies division, wild card and out", () => {
    expect(playoffStatus(team("NYR"), teams)).toEqual({ kind: "division", spot: 1 });
    expect(playoffStatus(team("BUF"), teams)).toEqual({ kind: "wildcard", spot: 1 });
    const tor = playoffStatus(team("TOR"), teams);
    expect(tor.kind).toBe("out");
  });

  it("groups conferences with a wild card race and cut line", () => {
    const [east, west] = conferenceTables(teams);
    expect(east?.name).toBe("Eastern");
    expect(west?.name).toBe("Western");
    expect(east?.divisions.map((d) => d.name)).toEqual(["Atlantic", "Metropolitan"]);
    expect(east?.divisions.every((d) => d.teams.length === 8)).toBe(true);
    expect(east?.wildCardRace[0]?.wildcardRank).toBe(1);
    expect(east?.cutLinePoints).toBe(team("PIT").points);
  });
});

describe("faceoffs", () => {
  it("scores results from either side", () => {
    const game: Game = {
      id: 1,
      gameType: 2,
      gameDate: "",
      startTimeUTC: "",
      phase: "final",
      venue: null,
      period: null,
      home: { abbrev: "TOR", score: 2 },
      away: { abbrev: "MTL", score: 3 },
      periodType: "OT",
      links: { fullGame: null, recap: null, condensed: null, gameCenter: null },
      hidden: false,
    };
    expect(resultFor(game, "MTL")).toBe("W");
    expect(resultFor(game, "TOR")).toBe("OTL");
    expect(resultFor({ ...game, periodType: "REG" }, "TOR")).toBe("L");
    expect(resultFor({ ...game, phase: "upcoming" }, "TOR")).toBeNull();
  });

  it("finds regular-season meetings between crew teams once per game", () => {
    const torMtl = rivalries(crew, schedules).find((r) => r.a.team === "MTL" && r.b.team === "TOR");
    expect(torMtl?.a.team).toBe("MTL");
    expect(torMtl?.b.team).toBe("TOR");
    expect(torMtl?.games.length).toBeGreaterThan(0);
    expect(new Set(torMtl?.games.map((g) => g.id)).size).toBe(torMtl?.games.length);
    expect(torMtl?.games.every((g) => g.gameType === 2)).toBe(true);
  });

  it("builds bench reports with newest results first", () => {
    const [tor] = benchReports(crew, schedules);
    expect(tor?.recent.length).toBeGreaterThan(0);
    const times = tor!.recent.map((g) => g.startTimeUTC);
    expect(times).toEqual([...times].sort().reverse());
    expect(tor?.upcoming).toHaveLength(3);
  });
});

describe("on deck", () => {
  it("lists each pending crew game once, in start order", () => {
    const { games } = onDeck(crew, schedules, { count: 20 });
    expect(games).toHaveLength(20);
    const ids = games.map((d) => d.game.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(games.every((d) => d.game.phase !== "final" && d.game.gameType !== 1)).toBe(true);
    const times = games.map((d) => d.game.startTimeUTC);
    expect(times).toEqual([...times].sort());
  });

  it("puts live games first", () => {
    const live = { ...schedules.get("TOR")!.at(-1)!, phase: "live" as const };
    const { games } = onDeck(crew, new Map([...schedules, ["TOR", [...schedules.get("TOR")!.slice(0, -1), live]]]));
    expect(games[0]?.game.id).toBe(live.id);
  });

  it("marks crew faceoffs with their season series", () => {
    const { games } = onDeck(crew, schedules, { count: 200 });
    const faceoffs = games.filter((d) => d.faceoff);
    expect(faceoffs.length).toBeGreaterThan(0);
    for (const { away, home, series } of faceoffs) {
      expect(away).toHaveLength(1);
      expect(home).toHaveLength(1);
      expect([series?.a.team, series?.b.team].sort()).toEqual([away[0]!.team, home[0]!.team].sort());
    }
    expect(games.filter((d) => !d.faceoff).every((d) => d.away.length + d.home.length === 1)).toBe(true);
  });

  it("pins the next faceoff when the shown games have none", () => {
    const all = onDeck(crew, schedules, { count: 200 }).games;
    const first = all.findIndex((d) => d.faceoff);
    expect(onDeck(crew, schedules, { count: first }).nextFaceoff?.game.id).toBe(all[first]!.game.id);
    expect(onDeck(crew, schedules, { count: first + 1 }).nextFaceoff).toBeNull();
  });

  it("holds every game before a cutoff instead of a count", () => {
    const all = onDeck(crew, schedules, { count: 200 }).games;
    const cutoff = new Date(all[30]!.game.startTimeUTC);
    const { games, left } = onDeck(crew, schedules, { until: cutoff });
    expect(games.map((d) => d.game.id)).toEqual(all.slice(0, 30).map((d) => d.game.id));
    expect(left).toBe(all.length);
  });

  it("keeps live games whatever the cutoff", () => {
    const live = { ...schedules.get("TOR")!.at(-1)!, phase: "live" as const };
    const withLive = new Map([...schedules, ["TOR", [...schedules.get("TOR")!.slice(0, -1), live]]]);
    expect(onDeck(crew, withLive, { until: new Date(0) }).games.map((d) => d.game.id)).toEqual([live.id]);
  });

  it("pins the next faceoff when the cutoff catches no games", () => {
    const first = onDeck(crew, schedules, { count: 200 }).games.find((d) => d.faceoff);
    const { games, nextFaceoff } = onDeck(crew, schedules, { until: new Date(0) });
    expect(games).toEqual([]);
    expect(nextFaceoff?.game.id).toBe(first?.game.id);
  });

  it("describes the season series", () => {
    const rivalry = rivalries(crew, schedules)[0]!;
    const pending = rivalry.games.map((g) => ({ ...g, phase: "upcoming" as const }));
    expect(seriesText({ ...rivalry, games: pending, winsA: 0, winsB: 0 })).toBe(
      `${pending.length} meetings this season`,
    );
  });

  it("counts played meetings against the season total once there's a score", () => {
    const rivalry = rivalries(crew, schedules)[0]!;
    const total = 4;
    const games = Array.from({ length: total }, (_, i) => ({
      ...rivalry.games[0]!,
      id: i,
      phase: i < 3 ? ("final" as const) : ("upcoming" as const),
    }));
    const { a, b } = rivalry;

    expect(seriesText({ ...rivalry, games, winsA: 2, winsB: 1 })).toBe(`${a.name} leads 2–1 · 3 of 4 played`);
    expect(seriesText({ ...rivalry, games, winsA: 1, winsB: 2 })).toBe(`${b.name} leads 2–1 · 3 of 4 played`);
    expect(seriesText({ ...rivalry, games: games.slice(0, 2), winsA: 1, winsB: 1 })).toBe(
      "Series tied 1–1 · 2 of 2 played",
    );
    expect(seriesText({ ...rivalry, games, winsA: 2, winsB: 1 }, { short: true })).toBe(`${a.name} leads 2–1 · 3 of 4`);
  });

  it("leaves taped finals out of the played count", () => {
    const rivalry = rivalries(crew, schedules)[0]!;
    const games = [0, 1, 2].map((i) => ({ ...rivalry.games[0]!, id: i, phase: "final" as const, hidden: i === 2 }));
    expect(seriesText({ ...rivalry, games, winsA: 1, winsB: 1 })).toBe("Series tied 1–1 · 2 of 3 played");
  });
});

describe("played", () => {
  const final = (game: Game, away: number, home: number, periodType = "REG"): Game => ({
    ...game,
    phase: "final",
    away: { ...game.away, score: away },
    home: { ...game.home, score: home },
    periodType,
  });

  it("lists each finished crew game once, oldest first, preseason only before opening night", () => {
    const games = played(crew, schedules);
    expect(games.length).toBeGreaterThan(0);
    expect(games.every((d) => d.game.phase === "final")).toBe(true);
    const ids = games.map((d) => d.game.id);
    expect(new Set(ids).size).toBe(ids.length);
    const times = games.map((d) => d.game.startTimeUTC);
    expect(times).toEqual([...times].sort());

    expect(games.every((d) => d.game.gameType === 2)).toBe(true);

    const notYet = (games: readonly Game[]) =>
      games.map((g) => (g.gameType === 2 ? { ...g, phase: "upcoming" as const } : g));
    const preseason = played(crew, new Map([...schedules].map(([team, games]) => [team, notYet(games)])));
    expect(preseason.length).toBeGreaterThan(0);
    expect(preseason.every((d) => d.game.gameType === 1)).toBe(true);
  });

  it("marks finished crew faceoffs", () => {
    const meeting = rivalries(crew, schedules)[0]!.games[0]!;
    const finished = final(meeting, 2, 3);
    const swap = (games: readonly Game[]) => games.map((g) => (g.id === meeting.id ? finished : g));
    const games = played(crew, new Map([...schedules].map(([team, games]) => [team, swap(games)])));
    expect(games.find((d) => d.game.id === meeting.id)?.faceoff).toBe(true);
  });

  it("tallies a record and counts taped finals without scoring them", () => {
    const [a, b, c, d] = schedules.get("TOR")!.filter((g) => g.gameType === 2);
    const side = (g: Game) => (g.home.abbrev === "TOR" ? "home" : "away");
    const win = (g: Game) => (side(g) === "home" ? final(g, 1, 3) : final(g, 3, 1));
    const otLoss = (g: Game) => (side(g) === "home" ? final(g, 3, 2, "OT") : final(g, 2, 3, "OT"));
    const loss = (g: Game) => (side(g) === "home" ? final(g, 5, 0) : final(g, 0, 5));
    const taped: Game = {
      ...final(d!, 0, 0),
      hidden: true,
      away: { ...d!.away, score: null },
      home: { ...d!.home, score: null },
    };
    expect(recordIn([win(a!), otLoss(b!), loss(c!), taped], "TOR")).toEqual({
      wins: 1,
      losses: 1,
      otLosses: 1,
      taped: 1,
    });
    expect(recordIn([win(a!)], "BOS")).toEqual({ wins: 0, losses: 0, otLosses: 0, taped: 0 });
  });

  it("keeps a losing streak going through OT and shootout losses", () => {
    const [a, b, c, d, e] = schedules.get("TOR")!.filter((g) => g.gameType === 2);
    const side = (g: Game) => (g.home.abbrev === "TOR" ? "home" : "away");
    const win = (g: Game) => (side(g) === "home" ? final(g, 1, 3) : final(g, 3, 1));
    const otLoss = (g: Game, how = "OT") => (side(g) === "home" ? final(g, 3, 2, how) : final(g, 2, 3, how));
    const loss = (g: Game) => (side(g) === "home" ? final(g, 5, 0) : final(g, 0, 5));
    const taped: Game = { ...e!, phase: "final", hidden: true };

    expect(streakIn([win(a!), loss(b!), otLoss(c!), otLoss(d!, "SO"), taped], "TOR")).toEqual({ code: "L", count: 3 });
    expect(streakIn([loss(a!), otLoss(b!), win(c!), win(d!)], "TOR")).toEqual({ code: "W", count: 2 });
    // Standings through an earlier day only see the games up to it.
    expect(streakIn([win(a!), loss(b!), win(c!)], "TOR", b!.gameDate)).toEqual({ code: "L", count: 1 });
    expect(streakIn([], "TOR")).toBeNull();
  });
});

describe("format", async () => {
  const { ordinal, signed, pct } = await import("@/lib/format");
  it("formats ordinals, differentials and percentages", () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 101, 111].map(ordinal)).toEqual([
      "1st",
      "2nd",
      "3rd",
      "4th",
      "11th",
      "12th",
      "13th",
      "21st",
      "22nd",
      "101st",
      "111th",
    ]);
    expect(signed(3)).toBe("+3");
    expect(signed(-2)).toBe("−2");
    expect(pct(0.8)).toBe(".800");
  });
});

describe("highlights", () => {
  const games = schedules.get("TOR")!;
  const finals = games.filter((g) => g.phase === "final");

  it("turns nhl.com paths into absolute links", () => {
    const withRecap = finals.find((g) => g.links.recap)!;
    expect(withRecap.links.recap).toMatch(/^https:\/\/www\.nhl\.com\/video\//);
    expect(withRecap.links.gameCenter).toMatch(/^https:\/\/www\.nhl\.com\/gamecenter\//);
  });

  it("offers recap, then condensed game, then game center", () => {
    const withRecap = finals.find((g) => g.links.recap && g.links.condensed)!;
    expect(highlightsFor(withRecap).map((h) => h.kind)).toEqual(["recap", "condensed", "gameCenter"]);

    const noRecap = finals.find((g) => !g.links.recap)!;
    expect(highlightsFor(noRecap)[0]?.kind).toBe("condensed");

    const bare = {
      ...noRecap,
      links: { fullGame: null, recap: null, condensed: null, gameCenter: noRecap.links.gameCenter },
    };
    expect(highlightsFor(bare).map((h) => h.kind)).toEqual(["gameCenter"]);
  });

  it("keeps the best video and the game center for tight rows", () => {
    const withRecap = finals.find((g) => g.links.recap && g.links.condensed)!;
    expect(compactHighlights(withRecap).map((h) => h.kind)).toEqual(["recap", "gameCenter"]);

    const noRecap = finals.find((g) => !g.links.recap)!;
    expect(compactHighlights(noRecap).map((h) => h.kind)).toEqual(["condensed", "gameCenter"]);

    const bare = {
      ...noRecap,
      links: { fullGame: null, recap: null, condensed: null, gameCenter: noRecap.links.gameCenter },
    };
    expect(compactHighlights(bare).map((h) => h.kind)).toEqual(["gameCenter"]);
  });

  it("ignores anything that isn't an nhl.com path", () => {
    const raw = clubScheduleResponseSchema.parse(torJson).games[0]!;
    const game = normalizeGame({
      ...raw,
      threeMinRecap: "https://evil.example/video",
      condensedGame: "//evil.example/video",
      gameCenterLink: "javascript:alert(1)",
    });
    expect(game.links).toEqual({ fullGame: null, recap: null, condensed: null, gameCenter: null });
  });

  it("has nothing for games that haven't been played", () => {
    const upcoming = games.find((g) => g.phase === "upcoming")!;
    expect(upcoming.links.gameCenter).not.toBeNull();
    expect(highlightsFor(upcoming)).toEqual([]);
  });
});

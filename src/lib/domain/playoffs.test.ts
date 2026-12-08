import { describe, expect, it } from "vitest";
import type { CrewMember } from "@/lib/crew/types";
import type { Game, TeamStanding } from "@/lib/nhl/types";
import {
  crewVictor,
  gameNumber,
  playoffRuns,
  playoffsStarted,
  roundState,
  seriesLine,
  seriesOf,
  type PlayoffRun,
  visiblePlayoffGames,
} from "./playoffs";

let nextId = 1;
let day = 0;

/** A game `away` at `home`, one day after the last, final with a score unless told otherwise. */
function game(
  away: string,
  home: string,
  score: [number, number] | null,
  {
    gameType = 3,
    periodType = "REG",
    phase,
    hidden = false,
  }: Partial<Pick<Game, "gameType" | "periodType" | "phase" | "hidden">> = {},
): Game {
  day++;
  const gameDate = new Date(Date.UTC(2026, 3, 18 + day)).toISOString().slice(0, 10);
  return {
    id: nextId++,
    gameType,
    gameDate,
    startTimeUTC: `${gameDate}T23:00:00Z`,
    phase: phase ?? (score ? "final" : "upcoming"),
    venue: null,
    away: { abbrev: away, score: hidden ? null : (score?.[0] ?? null) },
    home: { abbrev: home, score: hidden ? null : (score?.[1] ?? null) },
    periodType: score && !hidden ? periodType : null,
    period: null,
    links: { fullGame: null, recap: null, condensed: null, gameCenter: null },
    hidden,
  };
}

/** `us` beating `them` (`w` times) and losing (`l` times), alternating home ice. */
function series(us: string, them: string, w: number, l: number, { otLosses = 0 } = {}): Game[] {
  const games: Game[] = [];
  for (let i = 0; i < w; i++) games.push(i % 2 ? game(them, us, [1, 3]) : game(us, them, [3, 1]));
  for (let i = 0; i < l; i++) {
    games.push(game(us, them, [1, 2], { periodType: i < otLosses ? "OT" : "REG" }));
  }
  return games;
}

function standing(abbrev: string, points: number, leagueRank: number, clinch: string | null = "x"): TeamStanding {
  return {
    abbrev,
    name: abbrev,
    commonName: abbrev,
    placeName: abbrev,
    logo: "",
    conference: "Eastern",
    division: "Atlantic",
    divisionRank: 1,
    conferenceRank: 1,
    leagueRank,
    wildcardRank: 0,
    gamesPlayed: 84,
    wins: 0,
    losses: 0,
    otLosses: 0,
    points,
    pointPct: 0,
    regulationWins: 0,
    goalsFor: 0,
    goalsAgainst: 0,
    goalDiff: 0,
    streak: null,
    last10: { wins: 0, losses: 0, otLosses: 0 },
    clinch,
  };
}

const member = (team: string, name = team): CrewMember => ({ id: team, name, team });
const ranked = (runs: PlayoffRun[]) => runs.map((r) => r.member.team);

describe("seriesOf", () => {
  it("splits a team's playoff games into one series per opponent, in order", () => {
    const games = [...series("MTL", "TBL", 4, 3), ...series("MTL", "BUF", 1, 1)];
    const result = seriesOf(games, "MTL");
    expect(result.map((s) => [s.round, s.opponent, s.wins, s.losses, s.over, s.won])).toEqual([
      [1, "TBL", 4, 3, true, true],
      [2, "BUF", 1, 1, false, false],
    ]);
  });

  it("ignores regular-season games and other teams' games", () => {
    const games = [
      game("MTL", "TOR", [3, 1], { gameType: 2 }),
      game("BOS", "BUF", [2, 1]),
      ...series("MTL", "TBL", 1, 0),
    ];
    expect(seriesOf(games, "MTL").map((s) => s.opponent)).toEqual(["TBL"]);
  });

  it("finds the game on now and the next one", () => {
    const live = game("MIN", "COL", [1, 0], { phase: "live" });
    const next = game("COL", "MIN", null);
    const [current] = seriesOf([...series("MIN", "COL", 0, 2), live, next], "MIN");
    expect(current?.live?.id).toBe(live.id);
    expect(current?.next?.id).toBe(next.id);
    expect(current?.over).toBe(false);
  });

  it("counts taped finals as played but not toward either side", () => {
    const played = series("MTL", "BUF", 1, 1);
    const taped = game("BUF", "MTL", [0, 0], { hidden: true });
    const next = game("MTL", "BUF", null);
    const [current] = seriesOf([...played, taped, next], "MTL");
    expect([current?.wins, current?.losses, current?.taped]).toEqual([1, 1, 1]);
    expect(gameNumber(current!)).toBe(4);
  });

  it("has no game number once nothing is on the schedule", () => {
    const [current] = seriesOf([...series("MTL", "BUF", 3, 3), game("BUF", "MTL", [0, 0], { hidden: true })], "MTL");
    expect(gameNumber(current!)).toBeNull();
  });

  it("stops at a series a taped game may have decided, hiding the rounds after it", () => {
    const games = [
      ...series("MTL", "TBL", 4, 3),
      ...series("MTL", "BUF", 3, 3),
      game("MTL", "BUF", [0, 0], { hidden: true }), // game 7: taped
      game("CAR", "MTL", null), // the conference final, which would give it away
    ];
    const result = seriesOf(games, "MTL");
    expect(result.map((s) => s.opponent)).toEqual(["TBL", "BUF"]);
    expect([result[1]?.over, result[1]?.taped]).toEqual([false, 1]);
  });

  it("shows the next round once the decider is seen", () => {
    const games = [...series("MTL", "TBL", 4, 3), ...series("MTL", "BUF", 4, 3), game("CAR", "MTL", null)];
    expect(seriesOf(games, "MTL").map((s) => s.opponent)).toEqual(["TBL", "BUF", "CAR"]);
  });
});

describe("playoffRuns", () => {
  const standings = [
    standing("CAR", 113, 2),
    standing("MTL", 106, 6),
    standing("MIN", 104, 7),
    standing("BOS", 100, 8),
    standing("PIT", 98, 10),
    standing("WSH", 95, 12, "e"),
    standing("EDM", 93, 14),
    standing("TOR", 78, 28, "e"),
  ];

  it("tells alive, out, waiting, champion and missed apart", () => {
    const schedules = new Map([
      ["MTL", [...series("MTL", "TBL", 4, 3), ...series("MTL", "BUF", 1, 1)]],
      ["BOS", series("BOS", "BUF", 2, 4)],
      ["MIN", series("MIN", "DAL", 4, 2)],
      [
        "CAR",
        [
          ...series("CAR", "OTT", 4, 0),
          ...series("CAR", "PHI", 4, 0),
          ...series("CAR", "MTL", 4, 1),
          ...series("CAR", "VGK", 4, 2),
        ],
      ],
      ["WSH", []],
    ]);
    const runs = playoffRuns(
      [member("MTL"), member("BOS"), member("MIN"), member("CAR"), member("WSH")],
      standings,
      schedules,
    );
    const byTeam = new Map(runs.map((r) => [r.member.team, r]));

    expect([byTeam.get("CAR")?.status, byTeam.get("CAR")?.reached]).toEqual(["champion", 5]);
    expect([byTeam.get("MTL")?.status, byTeam.get("MTL")?.reached, byTeam.get("MTL")?.current?.opponent]).toEqual([
      "alive",
      2,
      "BUF",
    ]);
    // Won round 1, round 2 not drawn up yet.
    expect([byTeam.get("MIN")?.status, byTeam.get("MIN")?.reached, byTeam.get("MIN")?.current]).toEqual([
      "alive",
      2,
      null,
    ]);
    expect([byTeam.get("BOS")?.status, byTeam.get("BOS")?.reached]).toEqual(["out", 1]);
    expect([byTeam.get("WSH")?.status, byTeam.get("WSH")?.reached]).toEqual(["missed", 0]);
  });

  it("treats a clinched team with no games scheduled yet as waiting on round 1", () => {
    const [run] = playoffRuns([member("PIT")], standings, new Map());
    expect([run?.status, run?.reached]).toEqual(["alive", 1]);
    expect(roundState(run!, 1)).toBe("waiting");
  });

  it("scores playoff games on the crew's scale: 2 a win, 1 an overtime loss", () => {
    const schedules = new Map([["MTL", series("MTL", "TBL", 4, 3, { otLosses: 2 })]]);
    const [run] = playoffRuns([member("MTL")], standings, schedules);
    expect(run?.playoffRecord).toMatchObject({ gamesPlayed: 7, wins: 4, losses: 3, otLosses: 2 });
    expect(run?.playoffPoints).toBe(10);
    expect(run?.totalPoints).toBe(116);
  });

  it("ranks the furthest run first, and the living ahead of the fallen in the same round", () => {
    const schedules = new Map([
      ["EDM", [...series("EDM", "LAK", 4, 0), ...series("EDM", "VGK", 0, 1)]], // alive in R2, fewest points
      ["MIN", [...series("MIN", "DAL", 4, 2), ...series("MIN", "COL", 1, 4)]], // out in R2
      ["MTL", series("MTL", "TBL", 2, 4)], // out in R1, most points
      ["TOR", []], // missed
    ]);
    const runs = playoffRuns([member("TOR"), member("MTL"), member("MIN"), member("EDM")], standings, schedules);
    expect(ranked(runs)).toEqual(["EDM", "MIN", "MTL", "TOR"]);
  });

  it("breaks a tie in the same round on regular-season and playoff points together", () => {
    // BOS has 2 more regular-season points, but PIT took its series to 7 games with 2 OT losses.
    const schedules = new Map([
      ["BOS", series("BOS", "BUF", 0, 4)],
      ["PIT", series("PIT", "PHI", 3, 4, { otLosses: 2 })],
    ]);
    const runs = playoffRuns([member("BOS"), member("PIT")], standings, schedules);
    expect(ranked(runs)).toEqual(["PIT", "BOS"]);
    expect(runs.map((r) => r.totalPoints)).toEqual([98 + 8, 100]);
  });

  it("falls back to regular-season points alone when no crew pick made it", () => {
    const runs = playoffRuns([member("TOR"), member("WSH")], standings, new Map());
    expect(ranked(runs)).toEqual(["WSH", "TOR"]);
    expect(runs.every((r) => r.status === "missed")).toBe(true);
  });

  it("settles equal points by the NHL's own order", () => {
    const tied = [standing("AAA", 90, 20, "e"), standing("BBB", 90, 18, "e")];
    expect(ranked(playoffRuns([member("AAA"), member("BBB")], tied, new Map()))).toEqual(["BBB", "AAA"]);
  });

  it("drops members whose team isn't in the standings", () => {
    expect(playoffRuns([member("XXX")], standings, new Map())).toEqual([]);
  });
});

describe("behind the spoiler shield", () => {
  const standings = [standing("MTL", 106, 6), standing("BUF", 109, 4), standing("BOS", 100, 8)];

  it("keeps a pick alive, and its points unmoved, while the game that knocked them out is taped", () => {
    const schedules = new Map([["BOS", [...series("BOS", "BUF", 3, 3), game("BUF", "BOS", [0, 0], { hidden: true })]]]);
    const [run] = playoffRuns([member("BOS")], standings, schedules);
    expect([run?.status, run?.reached, run?.playoffPoints]).toEqual(["alive", 1, 6]);
    expect(run?.current?.taped).toBe(1);
  });

  it("doesn't move a pick up a round on a taped win", () => {
    const played = series("MTL", "BUF", 3, 3);
    const decider = game("MTL", "BUF", [0, 0], { hidden: true });
    const nextRound = game("CAR", "MTL", null);
    const schedules = new Map([["MTL", [...played, decider, nextRound]]]);
    const runs = playoffRuns([member("MTL")], standings, schedules);
    expect([runs[0]?.status, runs[0]?.reached, runs[0]?.current?.opponent]).toEqual(["alive", 1, "BUF"]);
    // The next round's games stay off the board too.
    const visible = visiblePlayoffGames(runs);
    expect(visible.has(decider.id)).toBe(true);
    expect(visible.has(nextRound.id)).toBe(false);
  });

  it("never crowns a champion on a taped final", () => {
    const run4 = [
      ...series("CAR", "OTT", 4, 0),
      ...series("CAR", "PHI", 4, 0),
      ...series("CAR", "MTL", 4, 1),
      ...series("CAR", "VGK", 3, 2),
      game("VGK", "CAR", [0, 0], { hidden: true }),
    ];
    const [run] = playoffRuns([member("CAR")], [standing("CAR", 113, 2)], new Map([["CAR", run4]]));
    expect([run?.status, run?.reached]).toEqual(["alive", 4]);
  });
});

describe("crewVictor", () => {
  const standings = [
    standing("CAR", 113, 2),
    standing("MTL", 106, 6),
    standing("MIN", 104, 7),
    standing("BOS", 100, 8),
    standing("WSH", 95, 12, "e"),
    standing("TOR", 78, 28, "e"),
  ];
  const crew = [member("MTL", "Raz"), member("MIN", "dor"), member("BOS", "Yael"), member("WSH", "Caps")];
  const victor = (schedules: Map<string, Game[]>, who = crew) => crewVictor(playoffRuns(who, standings, schedules));

  it("waits while two picks are still alive", () => {
    const schedules = new Map([
      ["MTL", series("MTL", "BUF", 2, 2)],
      ["MIN", series("MIN", "COL", 1, 3)],
    ]);
    expect(victor(schedules)).toBeNull();
  });

  it("calls it clinched when the last pick alive stays on top even if they lose now", () => {
    const schedules = new Map([
      ["MTL", [...series("MTL", "TBL", 4, 3), ...series("MTL", "BUF", 2, 2)]],
      ["MIN", series("MIN", "DAL", 2, 4)],
      ["BOS", series("BOS", "BUF", 2, 4)],
    ]);
    expect(victor(schedules)).toMatchObject({ how: "clinched", run: { member: { name: "Raz" } } });
  });

  it("isn't clinched while someone out in the same round has more points to fall back on", () => {
    // MIN is out in round 2 with more points than MTL has; if MTL loses round 2 too, MIN wins the tiebreak.
    const schedules = new Map([
      ["MTL", [...series("MTL", "TBL", 4, 0), ...series("MTL", "BUF", 0, 3)]],
      ["MIN", [...series("MIN", "DAL", 4, 3, { otLosses: 3 }), ...series("MIN", "COL", 3, 4, { otLosses: 4 })]],
    ]);
    const runs = playoffRuns([member("MTL"), member("MIN")], standings, schedules);
    expect(runs.map((r) => r.member.team)).toEqual(["MTL", "MIN"]);
    expect(runs[1]!.totalPoints).toBeGreaterThan(runs[0]!.totalPoints);
    expect(crewVictor(runs)).toBeNull();
  });

  it("isn't clinched while the last pick alive trails someone out in a later round", () => {
    const schedules = new Map([
      ["MTL", series("MTL", "BUF", 2, 2)], // alive in round 1
      ["MIN", [...series("MIN", "DAL", 4, 0), ...series("MIN", "COL", 0, 4)]], // out in round 2
    ]);
    expect(victor(schedules)).toBeNull();
  });

  it("settles it once every crew team is done", () => {
    const schedules = new Map([
      ["MTL", [...series("MTL", "TBL", 4, 3), ...series("MTL", "BUF", 4, 3), ...series("MTL", "CAR", 1, 4)]],
      ["MIN", [...series("MIN", "DAL", 4, 2), ...series("MIN", "COL", 1, 4)]],
      ["BOS", series("BOS", "BUF", 2, 4)],
    ]);
    expect(victor(schedules)).toMatchObject({
      how: "final",
      run: { member: { name: "Raz" } },
      runnerUp: { member: { name: "dor" } },
    });
  });

  it("crowns the pick whose team won the Cup", () => {
    const cup = [
      ...series("CAR", "OTT", 4, 0),
      ...series("CAR", "PHI", 4, 0),
      ...series("CAR", "MTL", 4, 1),
      ...series("CAR", "VGK", 4, 2),
    ];
    const result = victor(new Map([["CAR", cup]]), [member("CAR", "Noa"), member("WSH", "Caps")]);
    expect(result).toMatchObject({ how: "champion", run: { member: { name: "Noa" } } });
  });

  it("doesn't crown the Cup winner on a taped Cup-clinching game", () => {
    // Dates go in creation order, so VGK's earlier rounds come first.
    const vgkWest = [...series("VGK", "LAK", 4, 1), ...series("VGK", "EDM", 4, 2), ...series("VGK", "DAL", 4, 3)];
    const cup = [
      ...series("CAR", "OTT", 4, 0),
      ...series("CAR", "PHI", 4, 0),
      ...series("CAR", "MTL", 4, 1),
      ...series("CAR", "VGK", 3, 2),
      game("VGK", "CAR", [0, 0], { hidden: true }),
    ];
    // The last pick standing would have the crew clinched either way, but the banner waits for the tape.
    const alone = victor(new Map([["CAR", cup]]), [member("CAR", "Noa"), member("WSH", "Caps")]);
    expect(alone).toBeNull();
    // Facing another crew pick in the Final: either could still win it all.
    const both = crewVictor(
      playoffRuns(
        [member("CAR", "Noa"), member("VGK", "Vic")],
        [...standings, standing("VGK", 101, 9)],
        new Map([
          ["CAR", cup],
          ["VGK", [...vgkWest, ...cup]],
        ]),
      ),
    );
    expect(both).toBeNull();
  });

  it("goes on points alone when no crew pick made it", () => {
    const result = victor(new Map(), [member("TOR", "Dana"), member("WSH", "Caps")]);
    expect(result).toMatchObject({ how: "final", run: { member: { name: "Caps" } } });
  });

  it("holds even a sure clinch while the leader's own game is on tape", () => {
    const pair = [member("MTL", "Raz"), member("MIN", "dor")];
    const mtlGames = [...series("MTL", "TBL", 4, 0), ...series("MTL", "BUF", 3, 3)];
    const minGames = series("MIN", "DAL", 1, 4);
    const game7 = game("BUF", "MTL", [0, 0], { hidden: true });
    const schedules = (last: Game) =>
      new Map([
        ["MTL", [...mtlGames, last]],
        ["MIN", minGames],
      ]);
    // MTL went further than MIN however game 7 went, but it's still unwatched.
    expect(victor(schedules(game7), pair)).toBeNull();
    const seen: Game = {
      ...game7,
      hidden: false,
      away: { abbrev: "BUF", score: 3 },
      home: { abbrev: "MTL", score: 2 },
      periodType: "REG",
    };
    expect(victor(schedules(seen), pair)).toMatchObject({ how: "final", run: { member: { name: "Raz" } } });
  });

  it("waits out a taped game that might have knocked out the last rival", () => {
    const pair = [member("MTL", "Raz"), member("MIN", "dor")];
    const mtlGames = series("MTL", "BUF", 2, 2);
    const minGames = series("MIN", "COL", 1, 3);
    const taped = game("MIN", "COL", [0, 0], { hidden: true }); // game 5, which would have ended it
    expect(
      victor(
        new Map([
          ["MTL", mtlGames],
          ["MIN", [...minGames, taped]],
        ]),
        pair,
      ),
    ).toBeNull();
    // With the shield lifted, MIN's loss shows and MTL can't be caught.
    const seen: Game = {
      ...taped,
      hidden: false,
      away: { abbrev: "MIN", score: 1 },
      home: { abbrev: "COL", score: 4 },
      periodType: "REG",
    };
    expect(
      victor(
        new Map([
          ["MTL", mtlGames],
          ["MIN", [...minGames, seen]],
        ]),
        pair,
      ),
    ).toMatchObject({ how: "clinched", run: { member: { name: "Raz" } } });
  });

  it("is nobody with no crew", () => {
    expect(crewVictor([])).toBeNull();
  });
});

describe("roundState", () => {
  it("walks a run round by round", () => {
    const schedules = new Map([["MTL", [...series("MTL", "TBL", 4, 3), ...series("MTL", "BUF", 1, 1)]]]);
    const [run] = playoffRuns([member("MTL")], [standing("MTL", 106, 6)], schedules);
    expect([1, 2, 3, 4].map((round) => roundState(run!, round))).toEqual(["won", "current", "ahead", "ahead"]);
  });

  it("marks the round a team went out in", () => {
    const schedules = new Map([["BOS", series("BOS", "BUF", 2, 4)]]);
    const [run] = playoffRuns([member("BOS")], [standing("BOS", 100, 8)], schedules);
    expect([1, 2].map((round) => roundState(run!, round))).toEqual(["lost", "ahead"]);
  });
});

describe("seriesLine", () => {
  const [tied, leading, trailing, won, lost] = [
    seriesOf(series("MTL", "BUF", 1, 1), "MTL")[0]!,
    seriesOf(series("MTL", "BUF", 3, 1), "MTL")[0]!,
    seriesOf(series("MIN", "COL", 0, 2), "MIN")[0]!,
    seriesOf(series("MTL", "TBL", 4, 3), "MTL")[0]!,
    seriesOf(series("BOS", "BUF", 2, 4), "BOS")[0]!,
  ];

  it("reads the series from the pick's side", () => {
    expect(seriesLine(tied, "MTL")).toBe("Series tied 1–1");
    expect(seriesLine(leading, "MTL")).toBe("MTL leads 3–1");
    expect(seriesLine(trailing, "MIN")).toBe("COL leads 2–0");
    expect(seriesLine(won, "MTL")).toBe("Won 4–3");
    expect(seriesLine(lost, "BOS")).toBe("Lost 2–4");
  });
});

describe("playoffsStarted", () => {
  const regular = { gameType: 2, gameDate: "2026-04-16" };
  const firstPlayoffGame = { gameType: 3, gameDate: "2026-04-18" };

  it("waits for the day of the first playoff game", () => {
    expect(playoffsStarted([regular, firstPlayoffGame], "2026-04-17")).toBe(false);
    expect(playoffsStarted([regular, firstPlayoffGame], "2026-04-18")).toBe(true);
    expect(playoffsStarted([regular, firstPlayoffGame], "2026-05-30")).toBe(true);
  });

  it("stays in season mode with no playoff games anywhere", () => {
    expect(playoffsStarted([regular], "2026-06-01")).toBe(false);
    expect(playoffsStarted([], "2026-06-01")).toBe(false);
  });
});

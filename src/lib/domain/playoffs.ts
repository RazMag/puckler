import type { CrewMember } from "@/lib/crew/types";
import { POINTS_PER_WIN } from "@/lib/nhl/league";
import type { Game, TeamStanding } from "@/lib/nhl/types";
import { opponentOf, resultFor, scoreFor } from "./faceoffs";

export const PLAYOFFS = 3;
export const WINS_TO_ADVANCE = 4;
export const ROUNDS = ["Round 1", "Round 2", "Conf. Final", "Cup Final"] as const;
export const ROUNDS_SHORT = ["R1", "R2", "CF", "Final"] as const;

export type Series = {
  /** 1–4. */
  round: number;
  opponent: string;
  wins: number;
  losses: number;
  /** Finals behind the spoiler shield: played, but not counted either way. */
  taped: number;
  games: Game[];
  live: Game | null;
  next: Game | null;
  /** Someone reached four wins. */
  over: boolean;
  won: boolean;
};

export type RunStatus = "champion" | "alive" | "out" | "missed";

export type PlayoffRun = {
  member: CrewMember;
  team: TeamStanding;
  series: Series[];
  status: RunStatus;
  /** Furthest round reached, 0 when the team missed the playoffs (5 once it lifts the Cup). */
  reached: number;
  /** The round being played or waited for, while alive. */
  current: Series | null;
  /** Overtime losses are counted in `losses` too. */
  playoffRecord: {
    gamesPlayed: number;
    wins: number;
    losses: number;
    otLosses: number;
    goalsFor: number;
    goalsAgainst: number;
  };
  /** Playoff games on the crew's scale: 2 for a win, 1 for an overtime loss. */
  playoffPoints: number;
  /** Regular season plus playoffs: what breaks a tie between picks that went out in the same round. */
  totalPoints: number;
};

/**
 * The playoffs have started once the first playoff game's Eastern day has come
 * (`today`, YYYY-MM-DD), anywhere in `games`: the league's week and the crew's
 * schedules, so the switch happens even when no crew team made it.
 */
export function playoffsStarted(games: Iterable<Pick<Game, "gameType" | "gameDate">>, today: string): boolean {
  for (const game of games) {
    if (game.gameType === PLAYOFFS && game.gameDate <= today) return true;
  }
  return false;
}

/**
 * A team's playoff games split into series, one per opponent in the order they
 * met, counting only results the spoiler shield lets through.
 */
export function seriesOf(games: readonly Game[], abbrev: string): Series[] {
  const playoff = games
    .filter((g) => g.gameType === PLAYOFFS && (g.away.abbrev === abbrev || g.home.abbrev === abbrev))
    .toSorted((a, b) => a.startTimeUTC.localeCompare(b.startTimeUTC));
  const rounds: Series[] = [];
  for (const game of playoff) {
    const opponent = opponentOf(game, abbrev);
    let series = rounds.at(-1);
    if (series?.opponent !== opponent) {
      series = {
        round: rounds.length + 1,
        opponent,
        wins: 0,
        losses: 0,
        taped: 0,
        games: [],
        live: null,
        next: null,
        over: false,
        won: false,
      };
      rounds.push(series);
    }
    series.games.push(game);
    const result = resultFor(game, abbrev);
    if (result === "W") series.wins++;
    else if (result !== null) series.losses++;
    else if (game.phase === "final" && game.hidden) series.taped++;
    if (game.phase === "live") series.live ??= game;
    if (game.phase === "upcoming") series.next ??= game;
  }
  for (const series of rounds) {
    series.over = series.wins >= WINS_TO_ADVANCE || series.losses >= WINS_TO_ADVANCE;
    series.won = series.wins >= WINS_TO_ADVANCE;
  }
  // A series the viewer can't see decided yet (a taped game may have ended it) is as far as the run goes:
  // the next round's games on the schedule would give the result away.
  const undecided = rounds.findIndex((s) => !s.over);
  return undecided === -1 ? rounds : rounds.slice(0, undecided + 1);
}

/**
 * Every playoff game the viewer may see listed: the games of each run's visible
 * series. Games from rounds past a taped, undecided series are left out, since
 * their being on the schedule at all tells who advanced.
 */
export function visiblePlayoffGames(runs: readonly Pick<PlayoffRun, "series">[]): Set<number> {
  return new Set(runs.flatMap((run) => run.series.flatMap((s) => s.games.map((g) => g.id))));
}

/**
 * Every crew pick's playoff run, ranked by the crew's own rule: furthest in the
 * playoffs first (still alive ahead of anyone knocked out in that same round),
 * then points from the regular season and the playoffs together, then the NHL's
 * own order. With no crew team in the playoffs, that's regular-season points alone.
 */
export function playoffRuns(
  crew: readonly CrewMember[],
  standings: readonly TeamStanding[],
  schedules: ReadonlyMap<string, readonly Game[]>,
): PlayoffRun[] {
  const byAbbrev = new Map(standings.map((t) => [t.abbrev, t]));
  const runs = crew.flatMap((member): PlayoffRun[] => {
    const team = byAbbrev.get(member.team);
    if (!team) return [];
    const series = seriesOf(schedules.get(member.team) ?? [], member.team);
    const last = series.at(-1);
    let status: RunStatus;
    let reached: number;
    if (!last) {
      // Clinched but not yet scheduled counts as a team waiting on round 1.
      status = team.clinch && team.clinch !== "e" ? "alive" : "missed";
      reached = status === "alive" ? 1 : 0;
    } else if (!last.over) {
      status = "alive";
      reached = last.round;
    } else if (!last.won) {
      status = "out";
      reached = last.round;
    } else if (last.round === ROUNDS.length) {
      status = "champion";
      reached = ROUNDS.length + 1;
    } else {
      status = "alive";
      reached = last.round + 1;
    }
    const finals = series.flatMap((s) => s.games).filter((g) => resultFor(g, member.team) !== null);
    const results = finals.map((g) => resultFor(g, member.team));
    const goals = finals.map((g) => scoreFor(g, member.team) as [number, number]);
    const wins = results.filter((r) => r === "W").length;
    const otLosses = results.filter((r) => r === "OTL").length;
    const playoffPoints = wins * POINTS_PER_WIN + otLosses;
    return [
      {
        member,
        team,
        series,
        status,
        reached,
        current: status === "alive" ? (last && !last.over ? last : null) : null,
        playoffRecord: {
          gamesPlayed: finals.length,
          wins,
          losses: finals.length - wins,
          otLosses,
          goalsFor: goals.reduce((n, [us]) => n + us, 0),
          goalsAgainst: goals.reduce((n, [, them]) => n + them, 0),
        },
        playoffPoints,
        totalPoints: team.points + playoffPoints,
      },
    ];
  });
  return runs.sort(compareRuns);
}

type Ranked = Pick<PlayoffRun, "status" | "reached" | "totalPoints"> & { team: Pick<TeamStanding, "leagueRank"> };

const skating = (r: Pick<PlayoffRun, "status">) => (r.status === "alive" || r.status === "champion" ? 1 : 0);

/** The crew's order, best first: furthest round, still alive, total points, then the NHL's own order. */
export function compareRuns(a: Ranked, b: Ranked): number {
  return (
    b.reached - a.reached ||
    skating(b) - skating(a) ||
    b.totalPoints - a.totalPoints ||
    a.team.leagueRank - b.team.leagueRank
  );
}

export type Victor = {
  run: PlayoffRun;
  /**
   * champion: their team won the Stanley Cup. final: every crew team is done.
   * clinched: their team is still playing, but nobody can catch them now.
   */
  how: "champion" | "final" | "clinched";
  /** Next in line, for the tiebreak story. */
  runnerUp: PlayoffRun | null;
};

/**
 * The crew winner, once it's settled, from ranked `runs`. Nobody alive left
 * (or the Cup won) settles it; with one pick still alive it's settled when
 * even losing their current series would leave them on top, since their points
 * can only go up. With two or more alive, either could still win it all.
 * Runs only hold results the spoiler shield lets through, so a taped game
 * never decides it, and nothing is announced while any crew game is still on
 * tape: a banner next to an unwatched game would read as its result.
 */
export function crewVictor(runs: readonly PlayoffRun[]): Victor | null {
  const [first, second = null] = runs;
  if (!first) return null;
  if (runs.some((r) => r.series.some((s) => s.taped > 0))) return null;
  if (first.status === "champion") return { run: first, how: "champion", runnerUp: second };
  const alive = runs.filter((r) => r.status === "alive");
  if (alive.length === 0) return { run: first, how: "final", runnerUp: second };
  if (alive.length > 1 || alive[0] !== first) return null;
  // The worst that can happen now: out in the round they're in, with the points they have.
  const worst = { ...first, status: "out" as const };
  const safe = runs.slice(1).every((other) => compareRuns(worst, other) < 0);
  return safe ? { run: first, how: "clinched", runnerUp: second } : null;
}

export type RoundState = "won" | "current" | "waiting" | "lost" | "ahead";

/** Where a run stands in `round` (1–4): series won or lost, being played, through and waiting on a foe, or not reached. */
export function roundState(run: Pick<PlayoffRun, "series" | "status" | "reached">, round: number): RoundState {
  const series = run.series[round - 1];
  if (series?.over) return series.won ? "won" : "lost";
  if (series) return "current";
  if (run.status === "alive" && round === run.reached) return "waiting";
  return "ahead";
}

/** "MTL leads 3–1", "Series tied 1–1", "Won 4–3", "Lost 2–4". */
export function seriesLine(series: Series, abbrev: string): string {
  const { wins, losses } = series;
  if (series.over) return series.won ? `Won ${wins}–${losses}` : `Lost ${wins}–${losses}`;
  if (wins === losses) return `Series tied ${wins}–${losses}`;
  return wins > losses ? `${abbrev} leads ${wins}–${losses}` : `${series.opponent} leads ${losses}–${wins}`;
}

/** Which game of the series is on now or next, or null with nothing on the schedule (as after a taped decider). */
export function gameNumber(series: Series): number | null {
  const game = series.live ?? series.next;
  return game ? series.games.indexOf(game) + 1 : null;
}

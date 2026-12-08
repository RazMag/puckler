import "server-only";
import { connection } from "next/server";
import { readCrew } from "@/lib/crew/store";
import { recentFinals, streakIn } from "@/lib/domain/faceoffs";
import { playoffsStarted } from "@/lib/domain/playoffs";
import { RECENT_GAMES, type TeamPlayers } from "@/lib/domain/players";
import { getInjuries } from "@/lib/espn/api";
import { getDownloads } from "@/lib/jellyfin/api";
import { withDownloads } from "@/lib/jellyfin/downloads";
import {
  getBoxScore,
  getLeagueWeek,
  getRoster,
  getSchedules,
  getStandings,
  getStandingsOn,
  getTeamSchedule,
  getTeamStats,
} from "@/lib/nhl/api";
import type { Game, LeagueGame, Standings } from "@/lib/nhl/types";
import { readShield } from "@/lib/spoilers/session";
import {
  applyShield,
  easternDate,
  openingNight,
  rewindStats,
  standingsThrough,
  type Shield,
} from "@/lib/spoilers/shield";

/**
 * Crew picks change whenever someone edits them, so every view reads them at
 * request time; NHL data underneath is cached for a minute. Every loader also
 * applies the viewer's spoiler shield.
 */
export async function loadBoard() {
  await connection();
  const shield = await readShield();
  // The week from yesterday reaches today, so it holds every game the shield can cover.
  const week = getLeagueWeek(shield.since);
  const [{ crew, schedules }, { standings, through }, league] = await Promise.all([
    readCrew().then(async (crew) => ({ crew, schedules: await crewSchedules(crew.map((m) => m.team)) })),
    week.then((league) => shieldedStandings(shield, league)),
    week,
  ]);
  // The NHL ends a losing streak at an OT loss; ours keeps it going, so crew teams' streaks come from their games.
  const shielded = new Map([...schedules].map(([team, games]) => [team, applyShield(games, shield)]));
  const teams = standings.teams.map((team) => {
    const games = shielded.get(team.abbrev);
    return games ? { ...team, streak: streakIn(games, team.abbrev, through) ?? team.streak } : team;
  });
  // Playoff mode from the day of the first playoff game, whether or not a crew team is in it.
  const playoffs = playoffsStarted([...league, ...[...schedules.values()].flat()], easternDate(new Date()));
  return { crew, standings: { ...standings, teams }, through, schedules: shielded, playoffs };
}

/** Club schedules for the streaks; without them the board falls back to the NHL's own streaks. */
async function crewSchedules(teams: readonly string[]): Promise<Map<string, Game[]>> {
  try {
    return await getSchedules(teams);
  } catch (error) {
    console.error(error);
    return new Map();
  }
}

/**
 * Live standings, or the standings at the end of the last day with nothing
 * hidden (`through`) while the shield is covering any game in the league.
 */
async function shieldedStandings(
  shield: Shield,
  league: readonly LeagueGame[],
): Promise<{ standings: Standings; through: string | null }> {
  const through = standingsThrough(league, shield);
  if (through === null) return { standings: await getStandings(), through };

  const past = await getStandingsOn(through);
  if (past.teams.length > 0) return { standings: past, through };
  // No standings before opening night: everyone starts from zero.
  return { standings: { updatedAt: null, teams: openingNight((await getStandings()).teams) }, through };
}

export async function loadFaceoffs() {
  await connection();
  const crew = await readCrew();
  return { crew, schedules: await loadSchedules(crew.map((m) => m.team)) };
}

/** Club schedules for `teams`, linked to any full games in Jellyfin, with the viewer's spoiler shield applied. */
export async function loadSchedules(teams: readonly string[]) {
  await connection();
  const [shield, schedules, downloads] = await Promise.all([readShield(), getSchedules(teams), getDownloads()]);
  return new Map([...schedules].map(([team, games]) => [team, applyShield(withDownloads(games, downloads), shield)]));
}

/** Club schedules for `teams` and the moment they were read, for views that look days ahead. */
export async function loadUpcoming(teams: readonly string[]) {
  const schedules = await loadSchedules(teams);
  return { schedules, now: new Date() };
}

export async function loadCalendar() {
  await connection();
  const crew = await readCrew();
  return { crew, ...(await loadUpcoming(crew.map((m) => m.team))) };
}

export async function loadPlayers() {
  await connection();
  const [crew, shield] = await Promise.all([readCrew(), readShield()]);
  const teams = [...new Set(crew.map((m) => m.team))];
  const [players, injuries] = await Promise.all([
    Promise.all(teams.map((team) => loadTeamPlayers(team, shield))),
    // Injuries come from a second source; the rest of the page still works without them.
    getInjuries().catch((error: unknown) => {
      console.error(error);
      return null;
    }),
  ]);
  return {
    crew,
    players: new Map(teams.map((team, i) => [team, players[i]!])),
    injuries,
    today: new Date().toISOString().slice(0, 10),
  };
}

async function loadTeamPlayers(team: string, shield: Shield): Promise<TeamPlayers> {
  const [stats, roster, schedule] = await Promise.all([getTeamStats(team), getRoster(team), getTeamSchedule(team)]);
  const games = applyShield(schedule, shield);
  // Recent form only counts games the viewer has seen; hidden finals come back out of the season totals.
  const [boxScores, hiddenBoxScores] = await Promise.all([
    Promise.all(
      recentFinals(
        games.filter((g) => !g.hidden),
        RECENT_GAMES,
      ).map((game) => getBoxScore(game.id)),
    ),
    Promise.all(games.filter((g) => g.hidden && g.phase === "final").map((game) => getBoxScore(game.id))),
  ]);
  return {
    stats: rewindStats(stats, team, hiddenBoxScores),
    roster,
    boxScores,
    hiddenGames: hiddenBoxScores.length,
  };
}

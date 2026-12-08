import type {
  BoxscoreResponse,
  ClubScheduleResponse,
  ClubStatsResponse,
  LeagueScheduleResponse,
  RosterResponse,
  StandingsResponse,
} from "./schemas";
import type {
  BoxScore,
  Game,
  GamePhase,
  GoalieLine,
  LeagueGame,
  RosterPlayer,
  Standings,
  TeamStanding,
  TeamStats,
} from "./types";

const NHL_SITE = "https://www.nhl.com";

type RawStanding = StandingsResponse["standings"][number];
type RawGame = ClubScheduleResponse["games"][number];

/**
 * The NHL's own streak, which splits regulation losses (L) from OT losses (OT).
 * We count both as losses; the full losing run comes from the club schedule
 * (`streakIn`), so this is only the fallback.
 */
function streakOf(raw: RawStanding): TeamStanding["streak"] {
  const { streakCode: code, streakCount: count } = raw;
  if (!count) return null;
  if (code === "W") return { code, count };
  if (code === "L" || code === "OT") return { code: "L", count };
  return null;
}

export function normalizeStanding(raw: RawStanding): TeamStanding {
  return {
    abbrev: raw.teamAbbrev.default,
    name: raw.teamName.default,
    commonName: raw.teamCommonName.default,
    placeName: raw.placeName.default,
    logo: raw.teamLogo,
    conference: raw.conferenceName,
    division: raw.divisionName,
    divisionRank: raw.divisionSequence,
    conferenceRank: raw.conferenceSequence,
    leagueRank: raw.leagueSequence,
    wildcardRank: raw.wildcardSequence,
    gamesPlayed: raw.gamesPlayed,
    wins: raw.wins,
    losses: raw.losses,
    otLosses: raw.otLosses,
    points: raw.points,
    pointPct: raw.pointPctg,
    regulationWins: raw.regulationWins,
    goalsFor: raw.goalFor,
    goalsAgainst: raw.goalAgainst,
    goalDiff: raw.goalDifferential,
    streak: streakOf(raw),
    last10: { wins: raw.l10Wins, losses: raw.l10Losses, otLosses: raw.l10OtLosses },
    clinch: raw.clinchIndicator ?? null,
  };
}

export function normalizeStandings(raw: StandingsResponse): Standings {
  return {
    updatedAt: raw.standingsDateTimeUtc ?? null,
    teams: raw.standings.map(normalizeStanding).sort((a, b) => a.leagueRank - b.leagueRank),
  };
}

/** Site-relative nhl.com path → absolute URL; anything else is ignored. */
function nhlUrl(path: string | undefined): string | null {
  return path?.startsWith("/") && !path.startsWith("//") ? `${NHL_SITE}${path}` : null;
}

const PHASES: Record<string, GamePhase> = {
  FUT: "upcoming",
  PRE: "upcoming",
  LIVE: "live",
  CRIT: "live",
  FINAL: "final",
  OFF: "final",
};

export function normalizeGame(raw: RawGame): Game {
  const phase = PHASES[raw.gameState] ?? "upcoming";
  return {
    id: raw.id,
    gameType: raw.gameType,
    gameDate: raw.gameDate,
    startTimeUTC: raw.startTimeUTC,
    phase,
    venue: raw.venue?.default ?? null,
    away: { abbrev: raw.awayTeam.abbrev, score: raw.awayTeam.score ?? null },
    home: { abbrev: raw.homeTeam.abbrev, score: raw.homeTeam.score ?? null },
    periodType:
      raw.gameOutcome?.lastPeriodType ?? (phase === "live" ? (raw.periodDescriptor?.periodType ?? null) : null),
    period: phase === "live" ? (raw.periodDescriptor?.number ?? null) : null,
    links: {
      fullGame: null,
      recap: nhlUrl(raw.threeMinRecap),
      condensed: nhlUrl(raw.condensedGame),
      gameCenter: nhlUrl(raw.gameCenterLink),
    },
    hidden: false,
  };
}

/** Current-season games, oldest first. */
export function normalizeSchedule(raw: ClubScheduleResponse): Game[] {
  return raw.games
    .filter((g) => g.season === raw.currentSeason)
    .map(normalizeGame)
    .sort((a, b) => a.startTimeUTC.localeCompare(b.startTimeUTC));
}

export function normalizeTeamStats(raw: ClubStatsResponse): TeamStats {
  return {
    skaters: raw.skaters.map((p) => ({
      id: p.playerId,
      firstName: p.firstName.default,
      lastName: p.lastName.default,
      position: p.positionCode,
      headshot: p.headshot,
      gamesPlayed: p.gamesPlayed,
      goals: p.goals,
      assists: p.assists,
      points: p.points,
      plusMinus: p.plusMinus,
    })),
    goalies: raw.goalies.map((p) => ({
      id: p.playerId,
      firstName: p.firstName.default,
      lastName: p.lastName.default,
      headshot: p.headshot,
      gamesPlayed: p.gamesPlayed,
      gamesStarted: p.gamesStarted,
      wins: p.wins,
      losses: p.losses,
      otLosses: p.overtimeLosses,
      gaa: p.goalsAgainstAverage ?? null,
      savePct: p.savePercentage ?? null,
      goalsAgainst: p.goalsAgainst,
      shotsAgainst: p.shotsAgainst,
      saves: p.saves,
      timeOnIce: p.timeOnIce,
    })),
  };
}

export function normalizeRoster(raw: RosterResponse): RosterPlayer[] {
  return [...raw.forwards, ...raw.defensemen, ...raw.goalies].map((p) => ({
    id: p.id,
    firstName: p.firstName.default,
    lastName: p.lastName.default,
    number: p.sweaterNumber ?? null,
    position: p.positionCode,
    headshot: p.headshot,
  }));
}

/** "64:40" → 3880. */
function seconds(toi: string): number {
  const [minutes, secs] = toi.split(":").map(Number);
  return (minutes ?? 0) * 60 + (secs ?? 0) || 0;
}

const DECISIONS = new Set(["W", "L", "O"]);

export function normalizeBoxscore(raw: BoxscoreResponse): BoxScore {
  const stats = raw.playerByGameStats;
  type Side = NonNullable<typeof stats>["homeTeam"];
  const skaters = (team: string, players: Side) =>
    [...players.forwards, ...players.defense].map(({ playerId, goals, assists, points, plusMinus }) => ({
      playerId,
      team,
      goals,
      assists,
      points,
      plusMinus,
    }));
  const goalies = (team: string, players: Side): GoalieLine[] =>
    players.goalies.map((g) => ({
      playerId: g.playerId,
      team,
      seconds: seconds(g.toi),
      starter: g.starter ?? false,
      decision: g.decision && DECISIONS.has(g.decision) ? (g.decision as GoalieLine["decision"]) : null,
      goalsAgainst: g.goalsAgainst ?? 0,
      shotsAgainst: g.shotsAgainst ?? 0,
      saves: g.saves ?? 0,
    }));
  const away = raw.awayTeam.abbrev;
  const home = raw.homeTeam.abbrev;
  return {
    gameId: raw.id,
    skaters: stats ? [...skaters(away, stats.awayTeam), ...skaters(home, stats.homeTeam)] : [],
    goalies: stats ? [...goalies(away, stats.awayTeam), ...goalies(home, stats.homeTeam)] : [],
  };
}

/** Every league game in the week the response covers, filed under its Eastern-time day. */
export function normalizeLeagueSchedule(raw: LeagueScheduleResponse): LeagueGame[] {
  return raw.gameWeek.flatMap((day) =>
    day.games.map((g) => ({
      id: g.id,
      gameType: g.gameType,
      gameDate: day.date,
      startTimeUTC: g.startTimeUTC,
      phase: PHASES[g.gameState] ?? "upcoming",
    })),
  );
}

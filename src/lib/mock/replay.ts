/*
 * Replaying a past NHL moment for the playoff mock (see ./playoffs.ts): raw
 * club-schedule games as they stood at `at`, with every date moved forward by
 * whole days so that moment's Eastern day is today. The spoiler shield runs
 * on the real clock, so last night's games get taped just as they would live.
 */
import { addDays, easternDate } from "@/lib/spoilers/shield";

/** A game straight from the NHL's club-schedule endpoint, before validation. */
export type RawGame = Record<string, unknown> & {
  id: number;
  gameType: number;
  gameDate: string;
  startTimeUTC: string;
  seriesStatus?: { round?: number };
};

/** A game that was in progress at the replayed moment, as it stood then. */
export type LiveAt = { id: number; away: number; home: number; period: number };

/**
 * The default moment: Tuesday night, May 19 2026 (ET), the day after MTL beat
 * BUF in game 7 (in overtime) to reach the conference final.
 */
export const DEFAULT_MOMENT = "2026-05-19T23:30:00Z";

/** Games that were on at some moment worth replaying: MIN–COL game 3 at 2026-05-10T01:45:00Z. */
export const LIVE_GAMES: readonly LiveAt[] = [{ id: 2025030233, away: 1, home: 2, period: 2 }];

const PLAYOFFS = 3;
const DAY_MS = 24 * 60 * 60 * 1000;
const GAME_MS = 3 * 60 * 60 * 1000;
/** How far ahead the NHL had a new round's games on the schedule. */
const DRAWN_UP_MS = 4 * DAY_MS;

/** On only when asked for, and never in a production build. */
export function mockEnabled(env: Record<string, string | undefined>): boolean {
  return env.PUCKLER_PLAYOFF_MOCK === "1" && env.NODE_ENV !== "production";
}

/** The moment to replay (ms), from PUCKLER_MOCK_AT or the default. */
export function mockMoment(env: Record<string, string | undefined>): number {
  const at = Date.parse(env.PUCKLER_MOCK_AT ?? DEFAULT_MOMENT);
  if (Number.isNaN(at)) throw new Error(`PUCKLER_MOCK_AT isn't a date: ${env.PUCKLER_MOCK_AT}`);
  return at;
}

/** Whole days from the replayed moment's Eastern day to today's. */
export function shiftDays(at: number, now: Date): number {
  const from = Date.parse(`${easternDate(new Date(at))}T00:00:00Z`);
  const to = Date.parse(`${easternDate(now)}T00:00:00Z`);
  return Math.round((to - from) / DAY_MS);
}

const roundOf = (g: RawGame) => (g.gameType === PLAYOFFS ? (g.seriesStatus?.round ?? 0) : 0);
const start = (g: RawGame) => Date.parse(g.startTimeUTC);

/**
 * `games` as they stood at `at`, moved to today: later games turned back into
 * upcoming ones, playoff rounds not drawn up yet dropped, and any game from
 * `live` that was on at that moment shown in progress.
 */
export function replayGames(
  games: readonly RawGame[],
  { at, now, live = LIVE_GAMES }: { at: number; now: Date; live?: readonly LiveAt[] },
): RawGame[] {
  // A round is on the schedule once it has started, or once its first game is a few days off.
  const rounds = new Set(games.filter((g) => g.gameType === PLAYOFFS && start(g) <= at + DRAWN_UP_MS).map(roundOf));
  const days = shiftDays(at, now);
  return games
    .filter((g) => g.gameType !== PLAYOFFS || rounds.has(roundOf(g)))
    .map((g): RawGame => {
      const on = live.find((l) => l.id === g.id && start(g) <= at && at < start(g) + GAME_MS);
      if (on) {
        return {
          ...unplayed(g),
          gameState: "LIVE",
          awayTeam: { ...(g.awayTeam as object), score: on.away },
          homeTeam: { ...(g.homeTeam as object), score: on.home },
          periodDescriptor: { number: on.period, periodType: "REG" },
        };
      }
      return start(g) > at ? unplayed(g) : g;
    })
    .map((g) => ({
      ...g,
      gameDate: addDays(g.gameDate, days),
      startTimeUTC: new Date(start(g) + days * DAY_MS).toISOString().replace(".000Z", "Z"),
    }));
}

/** Fields that only exist once a game is over. */
const RESULT_FIELDS = /^(gameOutcome|periodDescriptor|threeMinRecap|condensedGame|winningGoalie|winningGoalScorer)/;

/** The game as it was listed before puck drop: no score, outcome or highlights. */
export function unplayed(g: RawGame): RawGame {
  const rest = Object.fromEntries(Object.entries(g).filter(([key]) => !RESULT_FIELDS.test(key))) as RawGame;
  return { ...rest, gameState: "FUT", awayTeam: withoutScore(g.awayTeam), homeTeam: withoutScore(g.homeTeam) };
}

function withoutScore(team: unknown): Record<string, unknown> {
  return Object.fromEntries(Object.entries(team as Record<string, unknown>).filter(([key]) => key !== "score"));
}

import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { Jumbotron, SectionHeading } from "@/components/Scoreboard";
import { LocalTime } from "@/components/LocalTime";
import { Puck } from "@/components/Puck";
import { BoardSkeleton } from "@/components/Skeletons";
import { SpoilerTape } from "@/components/SpoilerTape";
import { TeamLogo } from "@/components/TeamLogo";
import type { CrewMember } from "@/lib/crew/types";
import {
  crewVictor,
  gameNumber,
  ROUNDS,
  ROUNDS_SHORT,
  seriesLine,
  WINS_TO_ADVANCE,
  type PlayoffRun,
  type Series,
  visiblePlayoffGames,
} from "@/lib/domain/playoffs";
import { ordinal, signed } from "@/lib/format";
import { inkOn, teamMeta } from "@/lib/nhl/teams";
import type { Game } from "@/lib/nhl/types";
import { CupClimb } from "./cup-climb";
import { DeckRangeSwitch, OnDeck, type DeckRange } from "./on-deck";
import { VictorBanner } from "./victor-banner";

/**
 * The home page once the playoffs start: the crew ranked by how far each pick
 * goes, live series up top, a lane per pick from round 1 to the Cup.
 */
export function PlayoffStandings({ runs, range }: { runs: PlayoffRun[]; range: DeckRange }) {
  const owners = new Map(runs.map((r) => [r.team.abbrev, r.member]));
  const skating = runs.filter((r) => r.status === "alive");
  const victor = crewVictor(runs);

  return (
    <>
      {victor && <VictorBanner victor={victor} />}
      <Jumbotron kicker="▶ The crew race · Playoffs" title="Chase for the Cup">
        Furthest in the playoffs wins. Knocked out in the same round? Points break the tie, regular season and playoffs
        together. If no crew pick makes it, it&apos;s regular-season points alone.
      </Jumbotron>

      {skating.length > 0 && (
        <>
          <SectionHeading aside={`${skating.length} of ${runs.length} picks still skating`}>
            Still Skating
          </SectionHeading>
          <div className="grid gap-4 md:grid-cols-2">
            {skating.map((run) => (
              <SeriesCard key={run.member.id} run={run} rank={runs.indexOf(run) + 1} owners={owners} />
            ))}
          </div>
        </>
      )}

      <SectionHeading
        aside={
          <Link href="/?view=season" className="hover:text-ink">
            Regular-season table →
          </Link>
        }
      >
        The Cup Run
      </SectionHeading>
      <CupClimb runs={runs} />

      <SectionHeading line="blue" aside={<DeckRangeSwitch current={range} />}>
        On Deck
      </SectionHeading>
      <Suspense fallback={<BoardSkeleton label="Checking the schedule…" />}>
        <OnDeck
          crew={skating.length > 0 ? skating.map((r) => r.member) : runs.map((r) => r.member)}
          range={range}
          playoffGames={visiblePlayoffGames(runs)}
        />
      </Suspense>

      <SectionHeading aside="Scroll sideways on a phone →">Tale of the Tape · Playoffs</SectionHeading>
      <PlayoffTape runs={runs} />
    </>
  );
}

/* ───────────────────────── Still skating ───────────────────────── */

function SeriesCard({ run, rank, owners }: { run: PlayoffRun; rank: number; owners: ReadonlyMap<string, CrewMember> }) {
  const series = run.current;
  const round = run.reached;
  const us = run.team.abbrev;
  const rival = series ? owners.get(series.opponent) : undefined;

  return (
    <article className="jumbotron min-w-0 overflow-hidden px-4 pt-6 pb-4 sm:px-5">
      <header className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <Puck size="sm" glow>
            {rank}
          </Puck>
          <span className="truncate font-display text-xl leading-none">{run.member.name}</span>
        </div>
        <p className="led shrink-0 text-lg leading-none uppercase sm:text-xl">
          {ROUNDS[round - 1] ?? "Round"}
          {series && gameNumber(series) && <span className="text-white/60"> · G{gameNumber(series)}</span>}
        </p>
      </header>

      {series ? (
        <>
          <div className="mt-4 grid grid-cols-[1fr_auto_1fr] items-center gap-3">
            <Side team={us} owner={run.member} lit />
            <div className="text-center">
              <div className="led font-led text-6xl leading-none">
                {series.wins}
                <span className="px-1 text-white/30">–</span>
                {series.losses}
              </div>
              <div className="mt-1 text-[10px] font-bold tracking-[0.25em] text-white/45 uppercase">Series</div>
            </div>
            <Side team={series.opponent} owner={rival} lit={rival !== undefined} />
          </div>
          <div className="mt-3 grid grid-cols-[1fr_auto_1fr] items-center gap-3">
            <Pips wins={series.wins} side="left" color={teamMeta(us).primary} />
            <span className="w-14 sm:w-24" />
            <Pips wins={series.losses} side="right" color="rgb(255 255 255 / 0.55)" />
          </div>
          <footer className="-mx-4 mt-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t-2 border-led/30 px-4 pt-2.5 text-sm font-bold tracking-wide text-white/75 uppercase sm:-mx-5 sm:px-5">
            <span className="flex items-center gap-2">
              {seriesLine(series, us)}
              {series.taped > 0 && <SpoilerTape label={`+${series.taped} taped`} />}
            </span>
            <NextUp series={series} />
          </footer>
          {rival && (
            <p className="mt-2 inline-block -skew-x-12 bg-red-line px-2 py-0.5 font-display text-xs tracking-wider text-white shadow-[3px_3px_0_0_#000]">
              <span className="inline-block skew-x-12">Crew faceoff · winner knocks {rival.name} out</span>
            </p>
          )}
        </>
      ) : (
        <p className="led mt-6 mb-2 text-center text-2xl uppercase">
          Through to {ROUNDS[round - 1]} · waiting on a foe
        </p>
      )}
    </article>
  );
}

function Side({ team, owner, lit }: { team: string; owner?: CrewMember; lit: boolean }) {
  const { primary } = teamMeta(team);
  return (
    <div className="flex min-w-0 flex-col items-center gap-1.5 text-center">
      <span
        className={`grid size-14 place-items-center rounded-full bg-white sm:size-16 ${lit ? "ring-4 ring-led/70" : "opacity-60"}`}
      >
        <TeamLogo team={team} size={44} />
      </span>
      <span className={`font-display text-lg leading-none ${lit ? "text-white" : "text-white/55"}`}>{team}</span>
      {owner && (
        <span
          className="max-w-full -skew-x-12 truncate px-1.5 font-display text-[11px] leading-5 shadow-[2px_2px_0_0_#000]"
          style={{ backgroundColor: primary, color: inkOn(primary) }}
        >
          {owner.name}
        </span>
      )}
    </div>
  );
}

/** Four boxes, one per win needed, filled from the center out. */
function Pips({ wins, side, color }: { wins: number; side: "left" | "right"; color: string }) {
  const boxes = Array.from({ length: WINS_TO_ADVANCE }, (_, i) => i < wins);
  return (
    <div className={`flex gap-1.5 ${side === "left" ? "flex-row-reverse justify-start" : "justify-start"}`}>
      {boxes.map((filled, i) => (
        <span
          key={i}
          className={`h-2.5 w-4 -skew-x-12 ring-1 min-[400px]:w-6 sm:w-8 ${filled ? "ring-black/60" : "bg-white/5 ring-white/15"}`}
          style={filled ? { backgroundColor: color, boxShadow: `0 0 8px ${color}` } : undefined}
        />
      ))}
    </div>
  );
}

function NextUp({ series }: { series: Series }) {
  if (series.live) return <LiveLine game={series.live} />;
  if (!series.next) return null;
  return (
    <span className="led text-lg leading-none normal-case">
      Next · <LocalTime iso={series.next.startTimeUTC} format="datetime" />
    </span>
  );
}

function LiveLine({ game }: { game: Game }) {
  return (
    <span className="flex items-center gap-2 font-led text-xl leading-none text-goal">
      <span className="size-2.5 animate-live rounded-full bg-goal shadow-[0_0_10px_2px_rgb(255_38_38/0.7)]" />
      LIVE {game.period ? `P${game.period}` : ""}
      {game.hidden ? (
        <SpoilerTape label="Score taped" />
      ) : (
        <span className="led">
          {game.away.abbrev} {game.away.score ?? 0}–{game.home.score ?? 0} {game.home.abbrev}
        </span>
      )}
    </span>
  );
}

/* ───────────────────────── Tale of the Tape ───────────────────────── */

function PlayoffTape({ runs }: { runs: PlayoffRun[] }) {
  const columns: { label: string; title: string; value: (r: PlayoffRun) => ReactNode; lit?: boolean }[] = [
    { label: "RND", title: "Furthest round reached", value: (r) => roundCell(r) },
    { label: "SERIES", title: "Current or last series", value: (r) => seriesCell(r) },
    { label: "GP", title: "Playoff games played", value: (r) => r.playoffRecord.gamesPlayed || "—" },
    { label: "W", title: "Playoff wins", value: (r) => (r.status === "missed" ? "—" : r.playoffRecord.wins) },
    { label: "L", title: "Playoff losses", value: (r) => (r.status === "missed" ? "—" : r.playoffRecord.losses) },
    { label: "GF", title: "Playoff goals for", value: (r) => (r.status === "missed" ? "—" : r.playoffRecord.goalsFor) },
    {
      label: "GA",
      title: "Playoff goals against",
      value: (r) => (r.status === "missed" ? "—" : r.playoffRecord.goalsAgainst),
    },
    {
      label: "DIFF",
      title: "Playoff goal differential",
      value: (r) => (r.status === "missed" ? "—" : signed(r.playoffRecord.goalsFor - r.playoffRecord.goalsAgainst)),
    },
    { label: "REG", title: "Regular-season points", value: (r) => r.team.points },
    { label: "PO", title: "Playoff points: 2 a win, 1 an overtime loss", value: (r) => r.playoffPoints },
    { label: "PTS", title: "Regular season + playoffs: the tiebreaker", value: (r) => r.totalPoints, lit: true },
    { label: "NHL", title: "Final regular-season NHL rank", value: (r) => ordinal(r.team.leagueRank) },
  ];

  return (
    <div className="jumbotron overflow-x-auto px-2 pt-5 pb-2">
      <table className="w-full min-w-[760px] text-right text-sm">
        <thead>
          <tr className="text-[11px] tracking-[0.18em] text-white/50 uppercase">
            <th className="px-2 py-1 text-left">Player</th>
            {columns.map((c) => (
              <th key={c.label} className="px-2 py-1" title={c.title}>
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {runs.map((run) => (
            <tr
              key={run.member.id}
              className={`border-t border-white/10 ${run.status === "missed" ? "opacity-55" : run.status === "out" ? "opacity-80" : ""}`}
            >
              <th scope="row" className="px-2 py-2 text-left font-normal">
                <span className="flex items-center gap-2">
                  <span className="grid size-6 place-items-center rounded-full bg-white">
                    <TeamLogo team={run.team.abbrev} size={20} />
                  </span>
                  <span className="font-display">{run.member.name}</span>
                </span>
              </th>
              {columns.map((c) => (
                <td key={c.label} className={`px-2 py-2 font-led text-xl ${c.lit ? "led" : "text-white/85"}`}>
                  {c.value(run)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function roundCell(run: PlayoffRun): ReactNode {
  if (run.status === "missed") return "—";
  if (run.status === "champion") return <span className="text-gold">CUP</span>;
  const label = ROUNDS_SHORT[run.reached - 1];
  return run.status === "alive" ? <span className="text-led">{label} ●</span> : <span>{label} ✕</span>;
}

function seriesCell(run: PlayoffRun): ReactNode {
  const series = run.current ?? run.series.at(-1);
  if (!series) return "—";
  return (
    <span className="inline-flex items-center gap-2">
      {series.taped > 0 && <SpoilerTape label={`+${series.taped}`} />}
      {series.wins}–{series.losses} {series.opponent}
    </span>
  );
}

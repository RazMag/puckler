import { Suspense } from "react";
import { EmptyCrew } from "@/components/EmptyCrew";
import { Jersey } from "@/components/Jersey";
import { LocalTime } from "@/components/LocalTime";
import { PlayoffBadge } from "@/components/PlayoffBadge";
import { Puck } from "@/components/Puck";
import Link from "next/link";
import { Jumbotron, SectionHeading } from "@/components/Scoreboard";
import { StandingsShieldNote } from "@/components/ShieldNote";
import { BoardSkeleton } from "@/components/Skeletons";
import { StickBar } from "@/components/StickBar";
import { TeamLogo } from "@/components/TeamLogo";
import { Term } from "@/components/Term";
import { loadBoard } from "@/lib/data";
import { rankCrew, type CrewRow } from "@/lib/domain/crew-standings";
import { playoffRuns } from "@/lib/domain/playoffs";
import { dayLabel, ordinal, pct, signed } from "@/lib/format";
import type { GlossaryKey } from "@/lib/glossary";
import type { TeamStanding } from "@/lib/nhl/types";
import { DeckRangeSwitch, deckRange, OnDeck } from "./on-deck";
import { PlayoffStandings } from "./playoff-standings";

const HOT_STREAK = 3;

function isHot(team: TeamStanding): boolean {
  return team.streak?.code === "W" && team.streak.count >= HOT_STREAK;
}

function streakText(team: TeamStanding): string {
  return team.streak ? `${team.streak.code}${team.streak.count}` : "—";
}

function record(team: TeamStanding): string {
  return `${team.wins}-${team.losses}-${team.otLosses}`;
}

export async function CrewStandings({ searchParams }: { searchParams: PageProps<"/">["searchParams"] }) {
  const [{ crew, standings, through, schedules, playoffs }, params] = await Promise.all([loadBoard(), searchParams]);
  const range = deckRange(params.deck);
  if (crew.length === 0) return <EmptyCrew />;

  if (playoffs && params.view !== "season") {
    return <PlayoffStandings runs={playoffRuns(crew, standings.teams, schedules)} range={range} />;
  }

  const rows = rankCrew(crew, standings.teams);
  const maxPoints = Math.max(1, ...rows.map((r) => r.team.points));

  return (
    <>
      <Jumbotron kicker="▶ The crew race" title="Crew Standings">
        Every pick, ranked by its team&apos;s place in the NHL. A win is worth 2 points, an overtime or shootout loss
        still earns 1, a regulation loss gets nothing.
        {playoffs && (
          <>
            {" "}
            <Link href="/" className="font-bold text-led underline">
              ← Back to the playoff race
            </Link>
          </>
        )}
      </Jumbotron>
      {through && <StandingsShieldNote through={through} />}
      <Podium rows={rows.slice(0, 3)} />

      <SectionHeading
        aside={
          through ? (
            <>NHL standings through {dayLabel(through)}</>
          ) : (
            standings.updatedAt && (
              <>
                NHL standings as of <LocalTime iso={standings.updatedAt} />
              </>
            )
          )
        }
      >
        The Stick Race
      </SectionHeading>
      <ol className="space-y-3">
        {rows.map((row) => (
          <li
            key={row.member.id}
            className="grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-1 rounded-sm bg-white/70 px-3 py-2 shadow-sm ring-1 ring-black/5 backdrop-blur-sm sm:grid-cols-[12rem_1fr] sm:px-4"
          >
            <div className="flex items-center gap-2">
              <Puck size="sm" glow={isHot(row.team)}>
                {row.rank}
              </Puck>
              <div className="min-w-0">
                <div className="truncate font-display text-lg leading-tight">{row.member.name}</div>
                <div className="flex items-center gap-1 text-sm font-semibold text-ink-soft">
                  <TeamLogo team={row.team.abbrev} size={18} />
                  {row.team.commonName}
                </div>
              </div>
            </div>
            <div className="col-span-2 sm:col-span-1">
              <StickBar
                team={row.team.abbrev}
                value={row.team.points}
                max={maxPoints}
                label={`${row.member.name} points`}
              />
              <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm font-semibold text-ink-soft">
                <Term term="record">{record(row.team)}</Term>
                <Term term="gp">{row.team.gamesPlayed} GP</Term>
                <Term term="gd">{signed(row.team.goalDiff)} GD</Term>
                <Term
                  term={isHot(row.team) ? "hot" : "streak"}
                  className={isHot(row.team) ? "font-extrabold text-goal" : ""}
                >
                  {streakText(row.team)}
                  {isHot(row.team) && " 🚨"}
                </Term>
                <Term term="pace">{row.projectedPoints} pace</Term>
                {row.pointsBehindLeader > 0 && (
                  <Term term="ptsBack">
                    {row.pointsBehindLeader} pt{row.pointsBehindLeader === 1 ? "" : "s"} back
                  </Term>
                )}
                <PlayoffBadge status={row.playoff} division={row.team.division} />
              </div>
            </div>
          </li>
        ))}
      </ol>

      <SectionHeading line="blue" aside={<DeckRangeSwitch current={range} />}>
        On Deck
      </SectionHeading>
      <Suspense fallback={<BoardSkeleton label="Checking the schedule…" />}>
        <OnDeck crew={rows.map((r) => r.member)} range={range} />
      </Suspense>

      <SectionHeading aside="Scroll sideways on a phone →">Tale of the Tape</SectionHeading>
      <TapeTable rows={rows} />
    </>
  );
}

function Podium({ rows }: { rows: CrewRow[] }) {
  // Silver, gold, bronze from left to right, like a real podium.
  const order = [rows[1], rows[0], rows[2]].filter((r): r is CrewRow => r !== undefined);
  return (
    <section aria-label="Top of the crew" className="flex items-end justify-center gap-2 sm:gap-6">
      {order.map((row) => {
        const first = row.rank === 1;
        return (
          <figure
            key={row.member.id}
            className={`flex flex-col items-center text-center ${first ? "w-40 sm:w-56" : "w-28 sm:w-40"}`}
          >
            <Jersey
              team={row.team.abbrev}
              name={row.member.name}
              number={row.rank}
              className="w-full drop-shadow-[0_12px_10px_rgb(9_14_26/0.3)]"
            />
            <figcaption className="mt-2">
              <div className={`font-display leading-tight ${first ? "text-2xl" : "text-lg"}`}>{row.member.name}</div>
              <div className="flex items-center justify-center gap-1 text-sm font-semibold text-ink-soft">
                <TeamLogo team={row.team.abbrev} size={18} />
                <Term term="pts">{row.team.points} pts</Term>
              </div>
            </figcaption>
            <div
              className={`mt-2 w-full -skew-x-6 font-display ${
                first
                  ? "h-16 bg-gold text-black"
                  : row.rank === 2
                    ? "h-10 bg-silver text-black"
                    : "h-6 bg-[#c98a4b] text-white"
              } grid place-items-center shadow-[4px_4px_0_0_#000]`}
            >
              <span className="skew-x-6">{ordinal(row.rank)}</span>
            </div>
          </figure>
        );
      })}
    </section>
  );
}

function TapeTable({ rows }: { rows: CrewRow[] }) {
  const columns: { label: string; term: GlossaryKey; value: (r: CrewRow) => string | number }[] = [
    { label: "GP", term: "gp", value: (r) => r.team.gamesPlayed },
    { label: "W", term: "w", value: (r) => r.team.wins },
    { label: "L", term: "l", value: (r) => r.team.losses },
    { label: "OT", term: "ot", value: (r) => r.team.otLosses },
    { label: "PTS", term: "pts", value: (r) => r.team.points },
    { label: "P%", term: "pct", value: (r) => pct(r.team.pointPct) },
    { label: "GF", term: "gf", value: (r) => r.team.goalsFor },
    { label: "GA", term: "ga", value: (r) => r.team.goalsAgainst },
    { label: "DIFF", term: "gd", value: (r) => signed(r.team.goalDiff) },
    {
      label: "L10",
      term: "l10",
      value: (r) => `${r.team.last10.wins}-${r.team.last10.losses}-${r.team.last10.otLosses}`,
    },
    { label: "STRK", term: "streak", value: (r) => streakText(r.team) },
    { label: "PACE", term: "pace", value: (r) => r.projectedPoints },
    { label: "NHL", term: "nhlRank", value: (r) => ordinal(r.team.leagueRank) },
    {
      label: "DIV",
      term: "divRank",
      value: (r) => `${ordinal(r.team.divisionRank)} ${r.team.division.slice(0, 3)}`,
    },
  ];

  return (
    <div className="jumbotron overflow-x-auto px-2 pt-5 pb-2">
      <table className="w-full min-w-[760px] text-right text-sm">
        <thead>
          <tr className="text-[11px] tracking-[0.18em] text-white/50 uppercase">
            <th className="px-2 py-1 text-left">Player</th>
            {columns.map((c) => (
              <th key={c.label} className="px-2 py-1">
                <Term term={c.term}>{c.label}</Term>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.member.id} className="border-t border-white/10">
              <th scope="row" className="px-2 py-2 text-left font-normal">
                <span className="flex items-center gap-2">
                  <span className="grid size-6 place-items-center rounded-full bg-white">
                    <TeamLogo team={row.team.abbrev} size={20} />
                  </span>
                  <span className="font-display">{row.member.name}</span>
                </span>
              </th>
              {columns.map((c) => (
                <td
                  key={c.label}
                  className={`px-2 py-2 font-led text-xl ${c.label === "PTS" ? "led" : "text-white/85"}`}
                >
                  {c.value(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

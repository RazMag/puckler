import { Jersey } from "@/components/Jersey";
import { StanleyCup } from "@/components/StanleyCup";
import { TeamLogo } from "@/components/TeamLogo";
import { ROUNDS, ROUNDS_SHORT, seriesLine, type PlayoffRun, type Victor } from "@/lib/domain/playoffs";
import { teamMeta } from "@/lib/nhl/teams";

/*
 * The banner across the top of the page once the crew's winner is settled:
 * spotlights, confetti in the winner's team colors, their jersey, and how they
 * won it. It only ever sees results the spoiler shield lets through, and
 * stays down while any crew game is on tape (see crewVictor).
 */

const KICKER: Record<Victor["how"], string> = {
  champion: "★ Crew champion · Stanley Cup winner ★",
  final: "★ Crew champion ★",
  clinched: "★ Title clinched ★",
};

export function VictorBanner({ victor }: { victor: Victor }) {
  const { run, how } = victor;
  const { primary, secondary } = teamMeta(run.team.abbrev);
  const record = run.playoffRecord;

  return (
    <section
      aria-label="Crew champion"
      className="jumbotron relative mb-10 overflow-hidden px-5 pt-10 pb-7 sm:px-8"
      style={{
        background: `radial-gradient(ellipse 70% 90% at 20% 115%, ${primary}cc, transparent 70%), radial-gradient(ellipse 50% 60% at 95% -10%, rgb(242 193 78 / 0.25), transparent 70%), linear-gradient(180deg, #0b0f1a, #141c30)`,
      }}
    >
      <Spotlights />
      <Confetti colors={[primary, secondary, "#f2c14e", "#ffffff", "#f2c14e"]} />

      <div className="relative grid items-center gap-6 md:grid-cols-[auto_1fr] md:gap-10">
        <div className="flex items-end justify-center gap-3">
          <Jersey
            team={run.team.abbrev}
            name={run.member.name}
            number={1}
            className="w-40 drop-shadow-[0_0_24px_rgb(242_193_78/0.55)] sm:w-48"
          />
          {how === "champion" && <StanleyCup lit className="h-36 sm:h-44" />}
        </div>

        <div className="min-w-0 text-center md:text-left">
          <p className="inline-block -skew-x-12 bg-gold px-3 py-1 font-display text-sm tracking-wider text-black shadow-[4px_4px_0_0_#000] sm:text-base">
            <span className="inline-block skew-x-12">{KICKER[how]}</span>
          </p>
          <h2 className="mt-4 font-display text-5xl leading-none tracking-wide break-words drop-shadow-[0_4px_0_#000] sm:text-7xl">
            {run.member.name}
          </h2>
          <p className="mt-3 flex items-center justify-center gap-2 text-lg font-semibold text-white md:justify-start">
            <span className="grid size-7 place-items-center rounded-full bg-white">
              <TeamLogo team={run.team.abbrev} size={22} />
            </span>
            {run.team.name}
          </p>

          {/* A scoreboard plate over the confetti, so the story and numbers stay readable. */}
          <div className="mt-5 overflow-hidden rounded-md bg-black/75 text-left shadow-[0_6px_0_0_#000] ring-1 ring-white/15 backdrop-blur-sm">
            <p className="px-4 py-3 text-base leading-snug font-medium text-white sm:px-5 sm:text-lg">
              {story(victor)}
            </p>
            <dl className="flex divide-x divide-white/15 border-t border-white/15">
              <Stat label="Went to" value={reachedLabel(run)} />
              <Stat label="Points" value={run.totalPoints} />
              {run.status !== "missed" && (
                <Stat label="Playoffs W-L" short="W-L" value={`${record.wins}-${record.losses}`} />
              )}
            </dl>
          </div>
        </div>
      </div>
    </section>
  );
}

function Stat({ label, short, value }: { label: string; short?: string; value: string | number }) {
  return (
    <div className="min-w-0 flex-1 px-3 py-3 text-center sm:px-5 md:text-left">
      <dt className="text-[11px] font-bold tracking-[0.18em] whitespace-nowrap text-gold uppercase sm:text-xs">
        {short ? (
          <>
            <span className="sm:hidden">{short}</span>
            <span className="hidden sm:inline">{label}</span>
          </>
        ) : (
          label
        )}
      </dt>
      <dd className="led mt-1.5 text-3xl leading-none sm:text-4xl">{value}</dd>
    </div>
  );
}

function reachedLabel(run: PlayoffRun): string {
  if (run.status === "champion") return "Cup";
  if (run.status === "missed") return "—";
  return ROUNDS_SHORT[run.reached - 1] ?? "—";
}

/** How they won it, in a sentence or two. */
function story({ run, how, runnerUp }: Victor): string {
  const team = run.team.commonName;
  const tiebreak =
    runnerUp && runnerUp.reached === run.reached && runnerUp.status === run.status
      ? ` Took the tiebreak on points over ${runnerUp.member.name}, ${run.totalPoints} to ${runnerUp.totalPoints}.`
      : "";
  if (how === "champion") return `The ${team} won the Stanley Cup, and that settles everything.`;
  if (how === "clinched") return `Nobody left can catch the ${team}. ${whereNow(run)}`;
  if (run.status === "missed") {
    return `No crew pick made the playoffs, so it came down to points: ${run.team.points} in the regular season.${tiebreak}`;
  }
  return `The ${team} went the furthest, out in ${roundName(run.reached)}.${tiebreak}`;
}

/** Where a clinched pick's team stands now, from the games the viewer may see. */
function whereNow(run: PlayoffRun): string {
  const round = roundName(run.reached);
  const series = run.current;
  if (!series) return `They're through to ${round}, waiting on their opponent.`;
  if (series.wins + series.losses === 0) {
    return `They're in ${round}, with game 1 against ${series.opponent} up next.`;
  }
  return `They're still skating in ${round}: ${seriesLine(series, run.team.abbrev)}.`;
}

/** "Round 2", "the Conf. Final": a round's name as it reads mid-sentence. */
function roundName(round: number): string {
  const name = ROUNDS[round - 1] ?? ROUNDS[0];
  return name.startsWith("Round") ? name : `the ${name}`;
}

/** Two beams sweeping down from the rafters. */
function Spotlights() {
  return (
    <>
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -top-10 -left-10 h-[140%] w-1/2 origin-top-left rotate-[-8deg] bg-[conic-gradient(from_160deg_at_0%_0%,transparent_0deg,rgb(255_255_255/0.12)_10deg,transparent_22deg)]"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -top-10 -right-10 h-[140%] w-1/2 origin-top-right rotate-[8deg] bg-[conic-gradient(from_178deg_at_100%_0%,transparent_0deg,rgb(255_255_255/0.12)_12deg,transparent_24deg)]"
      />
    </>
  );
}

/** Where the confetti lands: a fixed seed, not Math.random, so server and client agree. */
const PIECES = (() => {
  let seed = 7;
  const next = () => {
    seed = (seed * 9301 + 49297) % 233280;
    return seed / 233280;
  };
  return Array.from({ length: 46 }, () => ({
    left: next() * 100,
    top: next() * 100,
    rotate: Math.round(next() * 360),
    wide: next() > 0.5,
    opacity: 0.55 + next() * 0.45,
  }));
})();

function Confetti({ colors }: { colors: readonly string[] }) {
  const pieces = PIECES.map((p, i) => ({ ...p, color: colors[i % colors.length]! }));
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0">
      {pieces.map((p, i) => (
        <span
          key={i}
          className={`absolute ${p.wide ? "h-1.5 w-3" : "h-3 w-1.5"} rounded-[1px]`}
          style={{
            left: `${p.left}%`,
            top: `${p.top}%`,
            transform: `rotate(${p.rotate}deg)`,
            backgroundColor: p.color,
            opacity: p.opacity,
          }}
        />
      ))}
    </div>
  );
}

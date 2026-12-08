import type { ReactNode } from "react";
import { Jersey } from "@/components/Jersey";
import { Puck } from "@/components/Puck";
import { SpoilerTape } from "@/components/SpoilerTape";
import { StanleyCup } from "@/components/StanleyCup";
import { TeamLogo } from "@/components/TeamLogo";
import { shorthand } from "@/lib/domain/crew-standings";
import { ROUNDS, type PlayoffRun } from "@/lib/domain/playoffs";

/*
 * The Cup Climb: the playoffs as a staircase under the arena lights, one step
 * per round, the Stanley Cup on a pedestal at the top. Every pick stands on the
 * step their team reached, in crew order: lit while still alive, taped OUT once
 * knocked out there. Picks that missed the playoffs are off at the golf course.
 * Only results the spoiler shield lets through move anyone up a step.
 */

const STEP_HEIGHT = ["h-12", "h-24", "h-36", "h-48"] as const;
/** On a phone the stairs turn to face you: each step starts further right the higher it is. */
const STEP_INSET = ["ml-0", "ml-[16%]", "ml-[32%]", "ml-[48%]"] as const;

type Step = { round: number; label: string; runs: PlayoffRun[] };

export function CupClimb({ runs }: { runs: readonly PlayoffRun[] }) {
  const rankOf = (run: PlayoffRun) => runs.indexOf(run) + 1;
  const steps: Step[] = ROUNDS.map((label, i) => ({
    round: i + 1,
    label,
    runs: runs.filter((r) => r.status !== "missed" && r.status !== "champion" && r.reached === i + 1),
  }));
  const champion = runs.find((r) => r.status === "champion") ?? null;
  const missed = runs.filter((r) => r.status === "missed");
  const anyIn = runs.some((r) => r.status !== "missed");

  return (
    <div className="space-y-5">
      {anyIn && (
        <section aria-label="The Cup Climb" className="jumbotron overflow-hidden px-3 pt-8 sm:px-5">
          {/* The spotlight on the Cup. */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 right-0 w-full bg-[radial-gradient(ellipse_45%_70%_at_92%_0%,rgb(242_193_78/0.3),transparent_70%)] md:w-2/3"
          />

          {/* Wide screens: the stairs climb left to right. */}
          <div className="relative hidden grid-cols-5 items-end md:grid">
            {steps.map((step) => (
              <div key={step.round} className="flex flex-col justify-end">
                <Standing runs={step.runs} rankOf={rankOf} />
                <Riser step={step} className={STEP_HEIGHT[step.round - 1] ?? "h-12"} />
              </div>
            ))}
            <div className="flex flex-col justify-end">
              <Summit champion={champion} rankOf={rankOf} />
            </div>
          </div>

          {/* Phones: the stairs from the Cup down, each step a panel with its picks on it, a little further left. */}
          <ol className="relative space-y-1.5 pb-3 md:hidden">
            <li className="ml-[48%]">
              <Summit champion={champion} rankOf={rankOf} compact />
            </li>
            {steps.toReversed().map((step) => (
              <li key={step.round} className={STEP_INSET[step.round - 1] ?? ""}>
                <Riser step={step} className="pb-1" compact>
                  <div className="pt-2">
                    <Standing runs={step.runs} rankOf={rankOf} />
                  </div>
                </Riser>
              </li>
            ))}
          </ol>
        </section>
      )}
      {missed.length > 0 && <GolfCourse runs={missed} rankOf={rankOf} alone={!anyIn} />}
    </div>
  );
}

/** One step: its top edge, then the round and how many picks are on it on the face. */
function Riser({
  step,
  className,
  compact = false,
  children,
}: {
  step: Step;
  className: string;
  compact?: boolean;
  /** On a phone the picks stand inside the step's panel. */
  children?: ReactNode;
}) {
  const alive = step.runs.filter((r) => r.status === "alive").length;
  const out = step.runs.length - alive;
  return (
    <div
      className={`relative border-t-4 border-kickplate bg-[linear-gradient(180deg,#26324d,var(--color-boards-2)_35%,#0b111e)] shadow-[inset_1px_0_0_rgb(255_255_255/0.08),inset_-1px_0_0_rgb(0_0_0/0.6)] ${className}`}
    >
      <div
        className={`flex items-baseline justify-between gap-2 px-2 ${compact ? "pt-1.5" : "flex-col items-start pt-2 xl:flex-row xl:items-baseline"}`}
      >
        <span className="led text-base leading-none uppercase lg:text-lg">{step.label}</span>
        <span className="text-[10px] font-bold tracking-widest text-white/45 uppercase">
          {alive > 0 && <span className="text-led/80">{alive} alive</span>}
          {alive > 0 && out > 0 && " · "}
          {out > 0 && `${out} out`}
        </span>
      </div>
      {children}
    </div>
  );
}

/** The picks standing on a step, in crew order. */
function Standing({ runs, rankOf }: { runs: readonly PlayoffRun[]; rankOf: (run: PlayoffRun) => number }) {
  if (runs.length === 0) {
    return <p className="pb-2 text-center text-[10px] font-bold tracking-[0.2em] text-white/20 uppercase">Empty</p>;
  }
  return (
    <ol className="flex flex-wrap items-end justify-center gap-x-0.5 gap-y-3 px-0.5 pb-1.5">
      {runs.map((run) => (
        <li key={run.member.id}>
          <Pick run={run} rank={rankOf(run)} />
        </li>
      ))}
    </ol>
  );
}

/** A pick as their jersey, crew rank on the back, with their total points and where the series stands. */
function Pick({ run, rank, size = "md" }: { run: PlayoffRun; rank: number; size?: "md" | "lg" }) {
  const alive = run.status === "alive" || run.status === "champion";
  const series = run.current ?? run.series.at(-1) ?? null;
  return (
    <figure className={`relative flex flex-col items-center text-center ${size === "lg" ? "w-20" : "w-[3.75rem]"}`}>
      {/* A pool of light to stand in, so dark jerseys don't vanish into the arena. */}
      <span
        aria-hidden="true"
        className={`absolute -top-3 left-1/2 aspect-square w-[150%] -translate-x-1/2 rounded-full ${
          alive
            ? "bg-[radial-gradient(circle,rgb(255_255_255/0.22),transparent_62%)]"
            : "bg-[radial-gradient(circle,rgb(255_255_255/0.12),transparent_62%)]"
        }`}
      />
      <div className="relative w-full">
        <Jersey
          team={run.team.abbrev}
          name={shorthand(run.member)}
          number={rank}
          className={`w-full ${
            alive
              ? "drop-shadow-[0_0_1.5px_rgb(255_255_255/0.9)] drop-shadow-[0_0_10px_rgb(255_178_28/0.5)]"
              : "opacity-70 drop-shadow-[0_0_1.5px_rgb(255_255_255/0.55)] grayscale-[0.35]"
          }`}
        />
        {!alive && (
          <span className="absolute top-[42%] left-1/2 -translate-x-1/2 -rotate-12 bg-red-line px-1.5 font-display text-[11px] leading-5 text-white shadow-[2px_2px_0_0_#000]">
            OUT
          </span>
        )}
      </div>
      <figcaption className="mt-0.5 w-full">
        <div className={`truncate font-display text-xs leading-tight ${alive ? "text-white" : "text-white/55"}`}>
          {run.member.name}
        </div>
        <div className="led text-sm leading-none" title="Regular season + playoffs">
          {run.totalPoints}
          <span className="text-white/40"> pts</span>
        </div>
        {series && (
          <div className="mt-1 flex flex-col items-center gap-1">
            <span
              className={`flex items-center gap-1 px-1 text-[10px] leading-4 font-extrabold whitespace-nowrap ${
                run.status === "out"
                  ? "bg-red-line/85 text-white"
                  : series.over
                    ? "bg-white/15 text-white"
                    : "bg-led/90 text-boards"
              }`}
            >
              {series.over ? (series.won ? "W " : "L ") : ""}
              {series.wins}–{series.losses}
              <span className="grid size-3.5 place-items-center rounded-full bg-white">
                <TeamLogo team={series.opponent} size={11} />
              </span>
            </span>
            {series.taped > 0 && <SpoilerTape label={`${series.taped} taped`} />}
          </div>
        )}
        {!series && run.status === "alive" && (
          <div className="mt-1 text-[10px] font-bold tracking-wide text-white/50 uppercase">Waiting</div>
        )}
      </figcaption>
    </figure>
  );
}

/** The pedestal at the top of the stairs: the Cup, and the champion beside it once there is one. */
function Summit({
  champion,
  rankOf,
  compact = false,
}: {
  champion: PlayoffRun | null;
  rankOf: (run: PlayoffRun) => number;
  compact?: boolean;
}) {
  if (compact) {
    return (
      <div className="border-t-4 border-gold bg-[linear-gradient(180deg,#5b4a1d,#2a220c_40%,#140f05)] px-2 pt-1.5 pb-2">
        <span className="font-display text-xs leading-none tracking-wider text-gold uppercase">
          {champion ? "Champion" : "The Cup"}
        </span>
        <div className="flex items-end justify-center gap-2 pt-1">
          <StanleyCup lit={champion !== null} className="h-14" />
          {champion && <Pick run={champion} rank={rankOf(champion)} />}
        </div>
      </div>
    );
  }
  return (
    <div className="flex flex-col items-center">
      <div className="flex items-end justify-center gap-2 pb-1.5">
        <StanleyCup lit={champion !== null} className="h-28" />
        {champion && <Pick run={champion} rank={rankOf(champion)} size="lg" />}
      </div>
      <div className="grid h-60 w-full place-items-start border-t-4 border-gold bg-[linear-gradient(180deg,#5b4a1d,#2a220c_40%,#140f05)] px-2 pt-1.5 shadow-[inset_1px_0_0_rgb(255_255_255/0.12)]">
        <span className="font-display text-xs leading-none tracking-wider text-gold uppercase lg:text-sm">
          {champion ? "Champion" : "The Cup"}
        </span>
      </div>
    </div>
  );
}

/* ── The golf course ─────────────────────────────────────────────────── */

/** Picks that missed the playoffs, in order of regular-season points. */
function GolfCourse({
  runs,
  rankOf,
  alone,
}: {
  runs: readonly PlayoffRun[];
  rankOf: (run: PlayoffRun) => number;
  alone: boolean;
}) {
  return (
    <section
      aria-label="Missed the playoffs"
      className="relative overflow-hidden rounded-sm border-[3px] border-black bg-[repeating-linear-gradient(90deg,rgb(255_255_255/0.06)_0_48px,transparent_48px_96px),linear-gradient(180deg,#3f8a45,#2c6a33)] px-3 pt-3 pb-4 text-white shadow-[0_10px_0_-4px_rgb(9_14_26/0.25),0_18px_40px_-18px_rgb(9_14_26/0.6)] sm:px-5"
    >
      {/* A sand trap and the flag, for the scenery. */}
      <span
        aria-hidden="true"
        className="absolute -right-6 -bottom-8 h-20 w-40 rounded-[50%] bg-[#e8d8a8]/80 sm:right-10 sm:h-24 sm:w-56"
      />
      <span aria-hidden="true" className="absolute top-3 right-4 text-3xl sm:right-8 sm:text-4xl">
        ⛳
      </span>
      <div className="relative">
        <h3 className="font-display text-lg tracking-wide sm:text-xl">The Golf Course</h3>
        <p className="mb-3 text-sm font-semibold text-white/75">
          {alone
            ? "No crew pick made the playoffs, so regular-season points alone decide it."
            : "Missed the playoffs. Ranked by regular-season points."}
        </p>
        <ol className="flex flex-wrap gap-2 pr-12">
          {runs.map((run) => (
            <li
              key={run.member.id}
              className="flex items-center gap-2 rounded-full bg-white/90 py-1 pr-3 pl-1 text-ink shadow-[2px_2px_0_0_rgb(0_0_0/0.6)]"
            >
              <Puck size="sm" className="text-base!">
                {rankOf(run)}
              </Puck>
              <TeamLogo team={run.team.abbrev} size={20} />
              <span className="font-display text-sm">{run.member.name}</span>
              <span className="text-sm font-bold text-ink-soft">{run.team.points} pts</span>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

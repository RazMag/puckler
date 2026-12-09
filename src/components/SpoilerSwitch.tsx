"use client";

import { useRouter } from "next/navigation";
import { useEffect, useOptimistic, useState, useTransition } from "react";
import { setSpoilers } from "@/lib/spoilers/actions";

const HELP = {
  on: "Spoilers on: everything that started before you flipped this shows. It flips back off when the next game starts.",
  off: "Spoilers off: games you haven't caught up on are taped over. Flip this on once you're caught up.",
};

/** setTimeout's longest delay; anything further out waits for the tab to come back instead. */
const MAX_DELAY = 2 ** 31 - 1;

/** How far from the top or bottom of the page the puck always stays open, in px. */
const EDGE = 80;
/** How far a scroll has to travel before the puck tucks or opens, so a jittery thumb doesn't flap it. */
const SLACK = 12;

/**
 * Tucked while you scroll down the page, open again when you scroll back up or reach
 * either end. It stays tucked while you stop to read: opening on every pause would
 * spread the capsule back over what you're reading.
 */
function useTuckOnScroll() {
  const [tucked, setTucked] = useState(false);

  useEffect(() => {
    let last = window.scrollY;
    let lastHeight = document.documentElement.scrollHeight;
    let frame = 0;
    const update = () => {
      frame = 0;
      const y = window.scrollY;
      const height = document.documentElement.scrollHeight;
      const atEdge = y < EDGE || y + window.innerHeight > height - EDGE;
      // The page grew or shrank under the reader (tape coming off after a flip, say), and
      // scroll anchoring moved them to keep their place: they didn't scroll, so leave it be.
      const reflowed = height !== lastHeight;
      lastHeight = height;
      if (atEdge) setTucked(false);
      else if (!reflowed) {
        if (Math.abs(y - last) <= SLACK) return;
        setTucked(y > last);
      }
      last = y;
    };
    const onScroll = () => {
      frame ||= requestAnimationFrame(update);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(frame);
    };
  }, []);

  return [tucked, setTucked] as const;
}

/**
 * The docked switch: off keeps last night's results taped over, on means "I'm caught up".
 * On a phone it shrinks to a goal-light puck while you scroll down; a tap on the puck
 * still flips it, and keyboard focus opens it back up.
 * The layout it sits in isn't refetched on navigation, so once `offAt` passes it
 * refreshes itself rather than reading on above newly taped-over games.
 */
export function SpoilerSwitch({
  on,
  offAt = null,
  disabled = false,
}: {
  on: boolean;
  offAt?: string | null;
  disabled?: boolean;
}) {
  const [shown, setShown] = useOptimistic(on);
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const [tucked, setTucked] = useTuckOnScroll();

  useEffect(() => {
    if (offAt === null) return;
    const due = Date.parse(offAt);
    const check = () => {
      if (Date.now() >= due) router.refresh();
    };
    // Timers stall in a background tab or a sleeping phone, so check again on the way back too.
    const timer = setTimeout(check, Math.min(Math.max(due - Date.now(), 0), MAX_DELAY));
    document.addEventListener("visibilitychange", check);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, [offAt, router]);

  const toggle = () =>
    startTransition(async () => {
      setShown(!shown);
      await setSpoilers(!shown);
    });

  return (
    <button
      type="button"
      role="switch"
      aria-checked={shown}
      aria-label="Spoilers"
      title={shown ? HELP.on : HELP.off}
      disabled={disabled}
      onClick={toggle}
      onFocus={(event) => {
        if (event.currentTarget.matches(":focus-visible")) setTucked(false);
      }}
      data-tucked={tucked || undefined}
      className={`group relative flex cursor-pointer items-center rounded-full border-[3px] border-black bg-boards py-1.5 pr-2.5 pl-3 text-white outline-offset-4 transition-[translate,box-shadow,padding] duration-150 hover:-translate-y-0.5 focus-visible:outline-3 focus-visible:outline-kickplate active:translate-x-[2px] active:translate-y-[2px] disabled:cursor-wait disabled:hover:translate-y-0 motion-reduce:transition-none data-tucked:max-sm:px-[11px] ${
        shown
          ? "shadow-[inset_0_0_0_2px_var(--color-red-line),4px_4px_0_0_#000,0_0_28px_-2px_rgb(255_38_38/0.55)] active:shadow-[inset_0_0_0_2px_var(--color-red-line),2px_2px_0_0_#000,0_0_28px_-2px_rgb(255_38_38/0.55)]"
          : "shadow-[inset_0_0_0_2px_var(--color-kickplate),4px_4px_0_0_#000,0_14px_30px_-10px_rgb(0_0_0/0.6)] active:shadow-[inset_0_0_0_2px_var(--color-kickplate),2px_2px_0_0_#000,0_14px_30px_-10px_rgb(0_0_0/0.6)]"
      }`}
    >
      <GoalLight lit={shown} />
      {/* Folds shut on a phone mid-scroll: grid columns animate from 1fr to 0fr, which width can't. */}
      <span className="grid grid-cols-[1fr] transition-[grid-template-columns,opacity] duration-300 ease-out motion-reduce:transition-none group-data-tucked:max-sm:grid-cols-[0fr] group-data-tucked:max-sm:opacity-0">
        <span className="min-w-0 overflow-hidden">
          <span className="flex items-center gap-2.5 pt-0.5 pr-0.5 pb-1 pl-2.5">
            <span
              className={`text-sm font-bold tracking-wider uppercase transition-colors ${
                shown ? "text-white" : "text-white/80 group-hover:text-white"
              }`}
            >
              Spoilers
            </span>
            <span
              className={`relative grid h-6 w-[3.25rem] -skew-x-12 items-center shadow-[2px_2px_0_0_#000] transition-colors ${
                shown ? "bg-red-line" : "tape-white"
              } ${pending ? "opacity-80" : ""}`}
            >
              <span
                className={`skew-x-12 px-1.5 font-display text-[10px] leading-none ${
                  shown ? "justify-self-start text-white" : "justify-self-end text-ink/70"
                }`}
              >
                {shown ? "ON" : "OFF"}
              </span>
              <span
                aria-hidden="true"
                className={`absolute top-1/2 left-0.5 size-5 -translate-y-1/2 skew-x-12 rounded-full bg-[radial-gradient(circle_at_35%_30%,#3a404c,#0b0d12_62%)] shadow-[inset_0_0_0_2px_#000,0_2px_0_0_#000] transition-transform duration-300 ease-[cubic-bezier(0.2,0.9,0.3,1.2)] ${
                  shown ? "translate-x-[1.75rem]" : ""
                }`}
              />
            </span>
          </span>
        </span>
      </span>
    </button>
  );
}

/** The red lamp behind the net: lit when the scores are showing. */
function GoalLight({ lit }: { lit: boolean }) {
  return (
    <svg
      viewBox="0 0 20 24"
      aria-hidden="true"
      className={`h-6 w-5 transition-[filter] duration-300 ${lit ? "drop-shadow-[0_0_6px_rgb(255_38_38/0.9)]" : ""}`}
    >
      <path d="M3 15a7 7 0 0 1 14 0z" fill={lit ? "var(--color-goal)" : "#3a404c"} />
      <path d="M6 12a4 4 0 0 1 3-3.6" stroke="#fff" strokeOpacity={lit ? 0.7 : 0.25} strokeWidth="1.5" fill="none" />
      <rect x="1.5" y="15" width="17" height="3" fill="#c7cfd9" />
      <rect x="4" y="18" width="12" height="4" fill="#4a5871" />
    </svg>
  );
}

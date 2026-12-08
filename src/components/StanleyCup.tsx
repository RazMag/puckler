import { useId } from "react";

/** A small Stanley Cup: bowl, collar and the stacked bands. `lit` turns it gold with a glow. */
export function StanleyCup({ lit = false, className = "" }: { lit?: boolean; className?: string }) {
  const id = useId();
  return (
    <svg
      viewBox="0 0 40 64"
      className={`${className} ${lit ? "drop-shadow-[0_0_10px_rgb(242_193_78/0.9)]" : ""}`}
      role="img"
      aria-label="Stanley Cup"
    >
      <defs>
        <linearGradient id={id} x1="0" x2="1">
          <stop offset="0" stopColor={lit ? "#a87b16" : "#7d8796"} />
          <stop offset="0.45" stopColor={lit ? "#fff3c4" : "#eef2f6"} />
          <stop offset="1" stopColor={lit ? "#b8891f" : "#8a95a4"} />
        </linearGradient>
      </defs>
      <g fill={`url(#${id})`} stroke="#0b1220" strokeWidth="1.2">
        <path d="M8 4 H32 C32 13 27 17 20 17 C13 17 8 13 8 4 Z" />
        <rect x="16" y="17" width="8" height="5" />
        <rect x="13" y="22" width="14" height="7" />
        <rect x="11" y="29" width="18" height="8" />
        <rect x="9" y="37" width="22" height="9" />
        <rect x="6" y="46" width="28" height="14" rx="1" />
      </g>
    </svg>
  );
}

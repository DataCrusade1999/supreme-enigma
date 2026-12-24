/** A letter in a bottle, on the way to somebody. */
export function Bottle() {
  return (
    <svg aria-hidden="true" viewBox="0 0 520 300" className="bottle">
      <circle cx="400" cy="76" r="58" fill="var(--site-yellow)" />
      <path
        d="M60 70q14-16 28 0q14-16 28 0M150 36q10-12 20 0q10-12 20 0"
        fill="none"
        stroke="currentcolor"
        strokeWidth="5"
        strokeLinecap="round"
      />
      <g transform="rotate(-16 260 170)">
        <path
          d="M112 112h196q34 0 52 26h50v52h-50q-18 26-52 26H112q-26 0-26-26v-52q0-26 26-26z"
          fill="var(--site-paper)"
          stroke="currentcolor"
          strokeWidth="7"
          strokeLinejoin="round"
        />
        <path d="M408 142h40v44h-40z" fill="var(--site-red)" />
        <path d="M396 132h14v64h-14z" fill="currentcolor" />
        <path d="M134 128h160v72H134z" fill="var(--site-yellow)" />
        <path
          d="M134 128h160v72H134zM134 128l80 44 80-44"
          fill="none"
          stroke="currentcolor"
          strokeWidth="5"
          strokeLinejoin="round"
        />
        <circle cx="214" cy="172" r="12" fill="var(--site-red)" />
      </g>
      <path
        d="M0 232q20-18 40 0t40 0 40 0 40 0 40 0 40 0 40 0 40 0 40 0 40 0 40 0 40 0 40 0V300H0z"
        fill="var(--site-green)"
      />
      <path
        d="M50 266q14-10 28 0t28 0M210 278q14-10 28 0t28 0M370 262q14-10 28 0t28 0"
        fill="none"
        stroke="var(--site-paper)"
        strokeWidth="5"
        strokeLinecap="round"
      />
    </svg>
  );
}

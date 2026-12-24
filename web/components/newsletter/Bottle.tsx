import "../site/pages.css";

/** A letter in a bottle with the sun behind it, on the way to somebody. It
 * floats in the sea of the .page-top or .shore around it (pages.css), which
 * covers its lower half. */
export function Bottle() {
  return (
    <>
      <svg viewBox="0 0 2 2" className="bottle-sun">
        <circle cx="1" cy="1" r="1" fill="var(--site-yellow)" />
      </svg>
      <svg viewBox="0 0 420 250" className="bottle">
        <g transform="rotate(-14 210 150)">
          <path
            d="M62 82h196q34 0 52 26h50v52h-50q-18 26-52 26H62q-26 0-26-26v-52q0-26 26-26z"
            fill="var(--site-paper)"
            stroke="var(--site-ink)"
            strokeWidth="7"
            strokeLinejoin="round"
          />
          <path d="M358 112h40v44h-40z" fill="var(--site-red)" />
          <path d="M346 102h14v64h-14z" fill="var(--site-ink)" />
          <path
            d="M84 98h160v72H84zM84 98l80 44 80-44"
            fill="var(--site-yellow)"
            stroke="var(--site-ink)"
            strokeWidth="5"
            strokeLinejoin="round"
          />
          <circle cx="164" cy="142" r="12" fill="var(--site-red)" />
        </g>
      </svg>
      <svg viewBox="0 0 500 80" className="bottle-waves">
        <path
          d="M10 30q14-12 28 0t28 0M210 60q14-12 28 0t28 0M400 24q14-12 28 0t28 0"
          fill="none"
          stroke="var(--site-paper)"
          strokeWidth="6"
          strokeLinecap="round"
        />
      </svg>
    </>
  );
}

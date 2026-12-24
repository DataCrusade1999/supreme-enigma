export function Ship() {
  return (
    <svg aria-hidden="true" viewBox="0 0 330 140" className="draw-ship">
      <path d="M52 56h44v34H52zM146 56h44v34h-44zM99 20h44v34H99z" fill="var(--site-red)" />
      <path d="M99 56h44v34H99zM193 56h44v34h-44z" fill="var(--site-yellow)" />
      <path d="M52 20h44v34H52zM146 20h44v34h-44z" fill="var(--site-paper)" />
      <path d="M250 34h44v56h-44z" fill="var(--site-paper)" />
      <path d="M258 44h28v12h-28z" fill="var(--site-ink)" />
      <path d="M264 10h14v24h-14z" fill="var(--site-red)" />
      <path d="M14 92h304l-30 44H40z" fill="var(--draw-hull)" />
      <path d="M20 101h292l-7 10H27z" fill="var(--draw-stripe)" />
    </svg>
  );
}

/** A channel buoy: a hull afloat, an open tower and a lamp. */
export function Buoy() {
  return (
    <svg aria-hidden="true" viewBox="0 0 52 68" className="draw-buoy">
      <path
        d="M20 17l-7 27M32 17l7 27M17 29h18M18 29l19 14M34 29L15 43"
        fill="none"
        stroke="var(--site-red)"
        strokeWidth="3.5"
      />
      <path d="M17 14h18v5H17z" fill="var(--site-red)" />
      <path d="M21 14V8a5 5 0 0 1 10 0v6z" fill="var(--site-yellow)" />
      <path d="M4 43h44l-4 17q-18 5-36 0z" fill="var(--site-red)" />
      <path d="M5.4 49h41.2l-1.5 6.5H6.9z" fill="var(--draw-foam, var(--site-paper))" />
      <path
        d="M0 63q6.5-5 13 0t13 0 13 0 13 0"
        fill="none"
        stroke="var(--draw-foam, var(--site-paper))"
        strokeWidth="3"
      />
    </svg>
  );
}

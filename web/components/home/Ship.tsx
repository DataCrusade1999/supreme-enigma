export function Ship() {
  return (
    <svg aria-hidden="true" viewBox="0 0 330 140" className="draw-ship">
      <path d="M52 56h44v34H52zM146 56h44v34h-44zM99 20h44v34H99z" fill="var(--site-red)" />
      <path d="M99 56h44v34H99zM193 56h44v34h-44z" fill="var(--site-yellow)" />
      <path d="M52 20h44v34H52zM146 20h44v34h-44z" fill="var(--site-paper)" />
      <path d="M250 34h44v56h-44z" fill="var(--site-paper)" />
      <path d="M258 44h28v12h-28z" fill="var(--site-ink)" />
      <path d="M264 10h14v24h-14z" fill="var(--site-red)" />
      <path d="M14 92h304l-30 44H40z" fill="var(--site-ink)" />
      <path d="M20 101h292l-7 10H27z" fill="var(--site-red)" />
    </svg>
  );
}

export function Buoy() {
  return (
    <svg aria-hidden="true" viewBox="0 0 36 46" className="draw-buoy">
      <path d="M15 2h6v14h-6zM11 14h14l7 26H4z" fill="var(--site-red)" />
      <path d="M8.3 24h19.4l2.2 8H6.1z" fill="var(--site-paper)" />
      <path d="M0 40h36v6H0z" fill="var(--site-ink)" />
    </svg>
  );
}

"use client";
import { useState, type PointerEvent } from "react";
import type { DnsSeries } from "../../lib/dns/model";

// Fixed viewBox: the SVG scales with its box, so nothing here measures the DOM.
const W = 640;
const H = 200;
const PAD = { top: 12, right: 64, bottom: 24, left: 44 };
const PLOT_W = W - PAD.left - PAD.right;
const PLOT_H = H - PAD.top - PAD.bottom;

/** The smallest 1, 2 or 5 × 10^n at or above `n`, so the top tick is a clean number. */
function niceCeil(n: number): number {
  if (n <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(n));
  for (const m of [1, 2, 5, 10]) if (m * p >= n) return m * p;
  return 10 * p;
}

function tick(n: number): string {
  return n >= 10_000 ? `${Math.round(n / 1000)}K` : n.toLocaleString("en-US");
}

function when(t: number, step: number): string {
  const d = new Date(t * 1000);
  return step >= 3600
    ? d.toLocaleString("en-GB", { weekday: "short", hour: "2-digit", minute: "2-digit" })
    : d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
}

export function QueryChart({ series, label }: { series: DnsSeries; label: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const n = Math.min(series.queries.length, series.blocked.length);
  if (series.start === 0 || n === 0) {
    return <p className="mt-3 text-sm text-muted">No query history yet.</p>;
  }

  const max = niceCeil(Math.max(...series.queries.slice(0, n), ...series.blocked.slice(0, n)));
  const x = (i: number) => PAD.left + (n === 1 ? PLOT_W / 2 : (i / (n - 1)) * PLOT_W);
  const y = (v: number) => PAD.top + PLOT_H - (v / max) * PLOT_H;
  const path = (vals: number[]) => vals.slice(0, n).map((v, i) => `${i ? "L" : "M"}${x(i)},${y(v)}`).join("");
  const base = PAD.top + PLOT_H;
  const area = `${path(series.queries)}L${x(n - 1)},${base}L${x(0)},${base}Z`;
  const time = (i: number) => series.start + i * series.step;
  const lastQ = series.queries[n - 1];
  const lastB = series.blocked[n - 1];
  // End labels only when they don't collide; the legend always names both.
  const labelBlocked = y(lastB) - y(lastQ) >= 12;

  function onMove(e: PointerEvent<SVGSVGElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    if (r.width === 0) return;
    const vx = ((e.clientX - r.left) / r.width) * W;
    const i = Math.round(((vx - PAD.left) / PLOT_W) * (n - 1));
    setHover(Math.max(0, Math.min(n - 1, i)));
  }

  return (
    <figure className="mt-3">
      <div className="flex gap-4 text-xs text-muted">
        <span className="flex items-center gap-1.5"><span aria-hidden="true" className="block h-0.5 w-3 bg-accent" />Queries</span>
        <span className="flex items-center gap-1.5"><span aria-hidden="true" className="block h-0.5 w-3 bg-peak" />Blocked</span>
      </div>
      <div className="relative mt-2">
        <svg
          role="img"
          aria-label={`Queries and blocked, ${label}`}
          viewBox={`0 0 ${W} ${H}`}
          className="block h-auto w-full touch-pan-y"
          onPointerMove={onMove}
          onPointerLeave={() => setHover(null)}
        >
          {[0, max / 2, max].map((v) => (
            <g key={v}>
              <line x1={PAD.left} x2={PAD.left + PLOT_W} y1={y(v)} y2={y(v)} className="stroke-line" strokeWidth={1} />
              <text x={PAD.left - 6} y={y(v)} textAnchor="end" dominantBaseline="middle" className="fill-muted text-[11px] tabular-nums">{tick(v)}</text>
            </g>
          ))}
          {[0, Math.floor((n - 1) / 2), n - 1].map((i, k) => (
            <text key={k} x={x(i)} y={H - 6} textAnchor={k === 0 ? "start" : k === 2 ? "end" : "middle"} className="fill-muted text-[11px]">
              {when(time(i), series.step)}
            </text>
          ))}
          <path d={area} className="fill-accent" fillOpacity={0.1} />
          <path d={path(series.queries)} fill="none" className="stroke-accent" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
          <path d={path(series.blocked)} fill="none" className="stroke-peak" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
          <text x={x(n - 1) + 6} y={y(lastQ)} dominantBaseline="middle" className="fill-muted text-[11px]">Queries</text>
          {labelBlocked ? <text x={x(n - 1) + 6} y={y(lastB)} dominantBaseline="middle" className="fill-muted text-[11px]">Blocked</text> : null}
          {hover !== null ? (
            <g>
              <line x1={x(hover)} x2={x(hover)} y1={PAD.top} y2={base} className="stroke-muted" strokeWidth={1} />
              <circle cx={x(hover)} cy={y(series.queries[hover])} r={4} className="fill-accent stroke-bg" strokeWidth={2} />
              <circle cx={x(hover)} cy={y(series.blocked[hover])} r={4} className="fill-peak stroke-bg" strokeWidth={2} />
            </g>
          ) : null}
        </svg>
        {hover !== null ? (
          <div
            className="pointer-events-none absolute top-0 border border-line bg-bg px-2 py-1 text-xs"
            style={hover > n / 2 ? { right: `${100 - (x(hover) / W) * 100 + 1}%` } : { left: `${(x(hover) / W) * 100 + 1}%` }}
          >
            <p className="text-muted">{when(time(hover), series.step)}</p>
            <p>{series.queries[hover].toLocaleString("en-US")} queries</p>
            <p>{series.blocked[hover].toLocaleString("en-US")} blocked</p>
          </div>
        ) : null}
      </div>
      <details className="mt-2 text-xs text-muted">
        <summary className="cursor-pointer">Table</summary>
        <table className="mt-2 tabular-nums">
          <thead><tr><th className="pr-4 text-left font-normal">Time</th><th className="pr-4 text-right font-normal">Queries</th><th className="text-right font-normal">Blocked</th></tr></thead>
          <tbody>
            {series.queries.slice(0, n).map((q, i) => (
              <tr key={i} className="text-fg">
                <td className="pr-4">{when(time(i), series.step)}</td>
                <td className="pr-4 text-right">{q.toLocaleString("en-US")}</td>
                <td className="text-right">{series.blocked[i].toLocaleString("en-US")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}

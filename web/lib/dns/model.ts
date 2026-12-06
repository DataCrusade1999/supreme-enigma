/** The `dns` item that the VM's agent writes (infra/vpn/agent/vpn_agent/dns_stats.py,
 * `build_item`). All timestamps are epoch seconds. */

export interface DnsSeries {
  /** Epoch seconds of the first bucket; 0 with empty arrays when there is no data. */
  start: number;
  /** Seconds per bucket. */
  step: number;
  queries: number[];
  blocked: number[];
}

export interface DnsReport {
  pk: "dns";
  collectedAt: number;
  hostname: string | null;
  mode: "pihole" | "fallback" | "both" | "none";
  dnsdist: boolean;
  unbound: boolean;
  upstream: "unbound" | "quad9" | "none";
  tlsNotAfter: number | null;
  tlsRenewedAt: number | null;
  pihole: {
    queries24h: number;
    blocked24h: number;
    cached24h: number;
    blocklistDomains: number;
    gravityUpdatedAt: number;
    imageCreatedAt: number | null;
    topBlocked: { domain: string; count: number }[];
  } | null;
  dot: {
    queries24h: number;
    refused24h: number;
    rateLimited24h: number;
    distinctSources24h: number;
    latencyAvgUs: number;
  } | null;
  vm: {
    load5Pct: number;
    memUsedMb: number;
    memTotalMb: number;
    diskUsedGb: number;
    diskTotalGb: number;
    uptimeS: number;
    rebootPending: boolean;
    /** "YYYY-MM" (UTC) that `txBytesMonth` counts. */
    month: string;
    txBytesMonth: number;
  };
  history: { tenMin: DnsSeries; hourly: DnsSeries };
}

/** The agent reports every five minutes; 15 minutes without a report is stale. */
const STALE_AFTER_S = 900;

/** `now` is in epoch seconds, the unit of `collectedAt` (not `Date.now()` milliseconds). */
export function dnsStatus(report: DnsReport | null, now: number): "missing" | "stale" | "fresh" {
  if (!report) return "missing";
  return now - report.collectedAt > STALE_AFTER_S ? "stale" : "fresh";
}

/** One decimal under 10 %, whole numbers from there; "0%" for an empty whole. */
export function percent(part: number, whole: number): string {
  if (whole === 0) return "0%";
  // Round to one decimal first, so 9.95 to 9.99 read "10%", not "10.0%".
  const p = Math.round((part / whole) * 1000) / 10;
  return p < 10 ? `${p.toFixed(1)}%` : `${Math.round(p)}%`;
}

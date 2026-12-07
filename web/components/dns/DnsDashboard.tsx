"use client";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { dnsStatus, percent, type DnsReport } from "../../lib/dns/model";
import { DEFAULT_DESIRED, serverStatus, type ServerReport } from "../../lib/vpn/model";
import { ago, bytes } from "../../lib/format";
import { QueryChart } from "./QueryChart";

const POLL_MS = 15_000;
const DAY = 86400;
// The probe alarms under 14 days, so the page warns at the same point.
const TLS_WARNING_DAYS = 14;
// Oracle's free outbound allowance per month.
const FREE_OUTBOUND = 10 * 1000 ** 4;

const H2 = "text-xs uppercase tracking-[0.14em] text-muted";

function days(notAfter: number, now: number): number {
  return Math.floor((notAfter - now) / DAY);
}

function daysLeft(notAfter: number, now: number): string {
  return notAfter <= now ? "expired" : `${days(notAfter, now)} days left`;
}

/** Decimal units, to match the decimal 10 TB allowance it is compared against. */
function decimalBytes(n: number): string {
  return n >= 1000 ** 4 ? `${(n / 1000 ** 4).toFixed(2)} TB` : `${(n / 1000 ** 3).toFixed(1)} GB`;
}

/** What `/api/dns` sends from the VPN's desired peers. */
type NamedPeer = { name: string; address: string; publicKey: string };

function duration(s: number): string {
  if (s < 3600) return `${Math.floor(s / 60)} min`;
  if (s < DAY) return `${Math.floor(s / 3600)} h`;
  return `${Math.floor(s / DAY)} d`;
}

const num = (n: number) => n.toLocaleString("en-US");

// The probe asks example.com and ad.doubleclick.net every 5 minutes, and
// Pi-hole's totals cannot leave those out.
const PROBE_NOTE = "Includes the health probe: about 576 queries a day, half of them ad.doubleclick.net.";

function modeText(mode: DnsReport["mode"]): string {
  switch (mode) {
    case "pihole": return "Pi-hole on";
    case "both": return "Pi-hole on, fallback also running";
    case "fallback": return "Fallback, unfiltered: Pi-hole off";
    case "none": return "No resolver: Pi-hole and the fallback are both down";
  }
}

function Section({ label, children }: { label: string; children: ReactNode }) {
  return (
    <section aria-label={label}>
      <h2 className={H2}>{label}</h2>
      <div className="mt-3 flex flex-col gap-1 text-sm">{children}</div>
    </section>
  );
}

function Row({ name, children }: { name: string; children: ReactNode }) {
  return (
    <p className="flex flex-wrap gap-x-3">
      <span className="text-muted">{name}</span>
      <span>{children}</span>
    </p>
  );
}

export function DnsDashboard() {
  const [dns, setDns] = useState<DnsReport | null>(null);
  const [server, setServer] = useState<ServerReport | null>(null);
  const [peers, setPeers] = useState<NamedPeer[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [now, setNow] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [week, setWeek] = useState(false);
  const latestLoad = useRef(0);

  const load = useCallback(async () => {
    const n = ++latestLoad.current;
    try {
      const res = await fetch("/api/dns");
      if (n !== latestLoad.current) return;
      if (!res.ok) {
        setError("Couldn't load the DNS state.");
        return;
      }
      const body = await res.json();
      if (n !== latestLoad.current) return;
      setError(null);
      setDns(body.dns ?? null);
      setServer(body.server ?? null);
      setPeers(body.peers ?? []);
      setLoaded(true);
    } catch {
      if (n === latestLoad.current) setError("Couldn't load the DNS state.");
    } finally {
      // Failed polls move the clock too, so a kept report keeps ageing and turns stale.
      if (n === latestLoad.current) setNow(Math.floor(Date.now() / 1000));
    }
  }, []);

  useEffect(() => {
    // Loads on mount; load() sets state only after the request returns.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
    const t = setInterval(() => {
      if (document.visibilityState === "visible") void load();
    }, POLL_MS);
    return () => clearInterval(t);
  }, [load]);

  async function copy(hostname: string) {
    try {
      await navigator.clipboard.writeText(hostname);
      setCopied(true);
    } catch {
      setError("Couldn't copy the hostname.");
    }
  }

  const status = dnsStatus(dns, now);

  return (
    <div className="mt-10 flex flex-col gap-12">
      {error ? <p role="alert" className="text-sm text-accent">{error}</p> : null}

      {!loaded ? (
        error ? null : <p className="text-sm text-muted">Loading…</p>
      ) : !dns ? (
        <p className="text-sm text-muted">The VM hasn&apos;t reported DNS numbers yet.</p>
      ) : (
        <Report dns={dns} server={server} peers={peers} now={now} stale={status === "stale"} copied={copied} onCopy={copy} week={week} onWeek={setWeek} />
      )}
    </div>
  );
}

function Report({ dns, server, peers, now, stale, copied, onCopy, week, onWeek }: {
  dns: DnsReport; server: ServerReport | null; peers: NamedPeer[]; now: number; stale: boolean;
  copied: boolean; onCopy: (h: string) => void; week: boolean; onWeek: (w: boolean) => void;
}) {
  const { pihole, dot, vm } = dns;
  const vpn = server ? serverStatus(server, DEFAULT_DESIRED, now) : null;
  const tlsDays = dns.tlsNotAfter === null ? null : days(dns.tlsNotAfter, now);
  const piholeAbsent = dns.mode === "pihole" || dns.mode === "both"
    ? "Pi-hole didn't answer, so there are no Pi-hole numbers."
    : "Pi-hole is off, so there are no Pi-hole numbers.";
  const dotAbsent = dns.dnsdist ? "dnsdist didn't answer, so there are no encrypted DNS numbers." : "Encrypted DNS is off.";

  return (
    <>
      <Section label="Status">
        <p>{modeText(dns.mode)}</p>
        <p>{dns.dnsdist ? "Encrypted DNS on" : <span className="text-accent">Encrypted DNS off</span>}</p>
        <p>{dns.unbound ? "Unbound answering" : <span className="text-accent">Unbound down</span>}</p>
        <p>
          {dns.upstream === "unbound" ? "Upstream: Unbound"
            : dns.upstream === "quad9" ? <span className="text-accent">Backup: Quad9</span>
            : <span className="text-accent">No upstream answering</span>}
        </p>
        <p className="text-muted">{`Last report ${ago(dns.collectedAt, now)}`}</p>
        {stale ? <p className="text-accent">The VM has stopped reporting, so the numbers below are old.</p> : null}
      </Section>

      <div className={`flex flex-col gap-12 ${stale ? "opacity-60" : ""}`}>
        <Section label="Certificates">
          <Row name="TLS">
            {tlsDays === null ? "unknown" : (
              <span className={tlsDays < TLS_WARNING_DAYS ? "text-accent" : ""}>
                {daysLeft(dns.tlsNotAfter!, now)}
                {dns.tlsRenewedAt ? <span className="text-muted"> · renewed {ago(dns.tlsRenewedAt, now)}</span> : null}
              </span>
            )}
          </Row>
          <Row name="VM">
            {server && vpn ? (
              <span className={vpn.certExpiresSoon ? "text-accent" : ""}>{daysLeft(server.certNotAfter, now)}</span>
            ) : "the VPN server hasn't reported"}
          </Row>
        </Section>

        <Section label="Phone setup">
          {dns.hostname ? (
            <p className="flex flex-wrap items-baseline gap-x-3">
              <code className="break-all">{dns.hostname}</code>
              <button aria-label="Copy hostname" className="text-accent hover:text-fg" onClick={() => onCopy(dns.hostname!)}>
                {copied ? "Copied" : "Copy"}
              </button>
            </p>
          ) : (
            <p className="text-muted">The VM hasn&apos;t set a hostname yet.</p>
          )}
          <p className="text-muted">Settings → Network &amp; internet → Private DNS → Private DNS provider hostname.</p>
          <p className="text-muted">Signal or Wi-Fi but nothing loads? Set Private DNS to Off or Automatic first.</p>
        </Section>

        <Section label="Last 24 hours">
          {pihole ? (
            <>
              <Row name="Queries">{num(pihole.queries24h)}</Row>
              <Row name="Blocked">{percent(pihole.blocked24h, pihole.queries24h)}</Row>
              <Row name="From cache">{percent(pihole.cached24h, pihole.queries24h)}</Row>
              <p className="text-muted">{PROBE_NOTE}</p>
            </>
          ) : <p className="text-muted">{piholeAbsent}</p>}
          {dot ? <Row name="Average response">{`${(dot.latencyAvgUs / 1000).toFixed(1)} ms`}</Row> : null}
          <div className="mt-2 flex gap-3 text-xs">
            <button aria-pressed={!week} className={week ? "text-muted hover:text-fg" : "text-fg"} onClick={() => onWeek(false)}>24 hours</button>
            <button aria-pressed={week} className={week ? "text-fg" : "text-muted hover:text-fg"} onClick={() => onWeek(true)}>7 days</button>
          </div>
          {week
            ? <QueryChart key="week" series={dns.history.hourly} label="last 7 days" />
            : <QueryChart key="day" series={dns.history.tenMin} label="last 24 hours" />}
        </Section>

        <Section label="Top blocked">
          {pihole ? <p className="text-muted">{PROBE_NOTE}</p> : null}
          {pihole ? (
            pihole.topBlocked.length ? (
              <ol className="flex flex-col">
                {pihole.topBlocked.map((d) => (
                  <li key={d.domain} className="flex gap-4 border-b border-line py-2">
                    <span className="break-all">{d.domain}</span>
                    <span className="ml-auto tabular-nums text-muted">{num(d.count)}</span>
                  </li>
                ))}
              </ol>
            ) : <p className="text-muted">Nothing blocked in the last 24 hours.</p>
          ) : <p className="text-muted">{piholeAbsent}</p>}
        </Section>

        <Section label="Usage">
          {dot ? (
            <>
              <Row name="Distinct sources">{num(dot.distinctSources24h)}</Row>
              <Row name="Refused, wrong hostname">{num(dot.refused24h)}</Row>
              <Row name="Rate-limited">{num(dot.rateLimited24h)}</Row>
            </>
          ) : <p className="text-muted">{dotAbsent}</p>}
        </Section>

        <Section label="VPN">
          {server && vpn ? (
            <>
              <p>{vpn.online ? "Online" : "Offline"} <span className="text-muted">— last seen {ago(server.lastSeen, now)}</span></p>
              <ul className="mt-2 flex flex-col">
                {peers.map((p) => {
                  const st = server.peers?.[p.publicKey];
                  return (
                    <li key={p.publicKey} className="flex flex-wrap items-baseline gap-x-4 gap-y-1 border-b border-line py-3">
                      <span className="font-medium">{p.name}</span>
                      <span className="text-muted">{p.address}</span>
                      <span className="text-muted">{st ? ago(st.latestHandshake, now) : "never"}</span>
                      {st ? <span className="text-muted">received {bytes(st.rxBytes)}</span> : null}
                      {st ? <span className="text-muted">sent {bytes(st.txBytes)}</span> : null}
                    </li>
                  );
                })}
                {peers.length === 0 ? <li className="py-3 text-muted">No devices yet.</li> : null}
              </ul>
            </>
          ) : <p className="text-muted">The VPN server hasn&apos;t reported.</p>}
        </Section>

        <Section label="VM">
          <Row name="Load">{`${vm.load5Pct}%`}</Row>
          <Row name="Memory">{`${num(vm.memUsedMb)} MB of ${num(vm.memTotalMb)} MB`}</Row>
          <Row name="Disk">{`${num(vm.diskUsedGb)} GB of ${num(vm.diskTotalGb)} GB`}</Row>
          <Row name="Uptime">{duration(vm.uptimeS)}</Row>
          <Row name="Reboot pending">{vm.rebootPending ? <span className="text-accent">yes</span> : "no"}</Row>
          <Row name={`Outbound ${vm.month}`}>
            <span className={vm.txBytesMonth > FREE_OUTBOUND * 0.8 ? "text-accent" : ""}>
              {`${decimalBytes(vm.txBytesMonth)} of 10 TB (${percent(vm.txBytesMonth, FREE_OUTBOUND)})`}
            </span>
          </Row>
          {pihole ? (
            <>
              <Row name="Blocklist">{`${num(pihole.blocklistDomains)} domains, updated ${ago(pihole.gravityUpdatedAt, now)}`}</Row>
              <Row name="Pi-hole image">{pihole.imageCreatedAt ? `built ${ago(pihole.imageCreatedAt, now)}` : "unknown"}</Row>
            </>
          ) : <Row name="Blocklist">unknown</Row>}
        </Section>
      </div>
    </>
  );
}

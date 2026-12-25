"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  CellBar,
  CopyButton,
  Counter,
  CounterGroup,
  SegmentedControl,
  ShareBar,
  StatusBadge,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
  TimeSeries,
  type Status,
} from "@datacrusade1999/riso-tape/react";
import { dnsStatus, percent, type DnsReport, type DnsSeries } from "../../lib/dns/model";
import { DEFAULT_DESIRED, serverStatus, type ServerReport } from "../../lib/vpn/model";
import { ago } from "../../lib/format";
import { isRefusal } from "../../lib/refusals";
import { Band, Fact, Facts, Section } from "../tools/Band";
import { ErrorText } from "../tools/ErrorText";
import { ToolBanner } from "../tools/ToolBanner";
import { Traffic, trafficRows, type NamedPeer } from "../vpn/Traffic";

const POLL_MS = 15_000;
const DAY = 86400;
// The probe alarms under 14 days, so the page warns at the same point.
const TLS_WARNING_DAYS = 14;
// Oracle's free outbound allowance per month.
const FREE_OUTBOUND = 10 * 1000 ** 4;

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

/** The last known state of each part, for the banner. */
function badges(dns: DnsReport): [label: string, up: boolean][] {
  return [
    [modeText(dns.mode), dns.mode === "pihole" || dns.mode === "both"],
    dns.dnsdist ? ["Encrypted DNS on", true] : ["Encrypted DNS off", false],
    dns.unbound ? ["Unbound answering", true] : ["Unbound down", false],
    dns.upstream === "unbound"
      ? ["Upstream: Unbound", true]
      : [dns.upstream === "quad9" ? "Backup: Quad9" : "No upstream answering", false],
  ];
}

function when(t: number, step: number): string {
  const d = new Date(t * 1000);
  return step >= 3600
    ? d.toLocaleString("en-GB", { weekday: "short", hour: "2-digit", minute: "2-digit" })
    : d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
}

function QueryHistory({ series, label }: { series: DnsSeries; label: string }) {
  const n = Math.min(series.queries.length, series.blocked.length);
  if (series.start === 0 || n === 0) return <p>No query history yet.</p>;
  return (
    <div className="tool-dense">
      <TimeSeries
        title={`Queries and blocked, ${label}`}
        groupLabel="Time"
        series={[
          { label: "Queries", slot: "plain" },
          { label: "Blocked", slot: "plain-2" },
        ]}
        points={series.queries.slice(0, n).map((queries, i) => {
          const at = series.start + i * series.step;
          return { label: when(at, series.step), at, values: [queries, series.blocked[i]] };
        })}
      />
    </div>
  );
}

/** Why the state couldn't be loaded, for ErrorText. */
function reason(error: unknown): string | null {
  if (error === "not_configured") return "It isn't set up on this site.";
  return isRefusal(error) ? error : null;
}

/** `sample`: the data isn't real (`showsSampleData`), so say so and hide the phone setup. */
export function DnsDashboard({ sample = false }: { sample?: boolean }) {
  const [dns, setDns] = useState<DnsReport | null>(null);
  const [server, setServer] = useState<ServerReport | null>(null);
  const [peers, setPeers] = useState<NamedPeer[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [now, setNow] = useState(0);
  const [loadFailed, setLoadFailed] = useState<{ why: string | null } | null>(null);
  const latestLoad = useRef(0);

  const load = useCallback(async () => {
    const n = ++latestLoad.current;
    try {
      const res = await fetch("/api/dns");
      if (n !== latestLoad.current) return;
      const body = await res.json().catch((err) => {
        if (res.ok) throw err;
        return {};
      });
      if (n !== latestLoad.current) return;
      if (!res.ok) {
        setLoadFailed({ why: reason(body.error) });
        return;
      }
      setLoadFailed(null);
      setDns(body.dns ?? null);
      setServer(body.server ?? null);
      setPeers(body.peers ?? []);
      setLoaded(true);
    } catch {
      if (n === latestLoad.current) setLoadFailed({ why: null });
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

  const stale = dnsStatus(dns, now) === "stale";
  const state = (up: boolean): Status => (stale ? "stale" : up ? "live" : "down");

  return (
    <>
      <ToolBanner tool="dns" title="DNS" lead="Pi-hole over Private DNS and the VPN, the resolver behind it, and the VM it runs on.">
        {sample ? <p className="font-bold">Sample data. The real server reports only to the live site.</p> : null}
        {dns ? (
          <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
            {badges(dns).map(([label, up]) => (
              <StatusBadge key={label} status={state(up)} label={label} />
            ))}
            <span>{`Last report ${ago(dns.collectedAt, now)}`}</span>
          </div>
        ) : null}
        {stale ? <p className="font-bold">The VM has stopped reporting, so the numbers below are old.</p> : null}
      </ToolBanner>

      {loadFailed || !dns ? (
        <Band>
          {loadFailed ? (
            <p role="alert" className="tool-error"><ErrorText what="Couldn't load the DNS state." error={loadFailed.why} /></p>
          ) : null}
          {!loaded ? (
            loadFailed ? null : <p>Loading…</p>
          ) : !dns ? (
            <p>The VM hasn&apos;t reported DNS numbers yet.</p>
          ) : null}
        </Band>
      ) : null}

      {loaded && dns ? <Report dns={dns} server={server} peers={peers} now={now} sample={sample} /> : null}
    </>
  );
}

function Report({ dns, server, peers, now, sample }: {
  dns: DnsReport; server: ServerReport | null; peers: NamedPeer[]; now: number; sample: boolean;
}) {
  const [week, setWeek] = useState(false);
  const hostname = useRef<HTMLElement>(null);
  const { pihole, dot, vm } = dns;
  const traffic = trafficRows(peers, server);
  const vpn = server ? serverStatus(server, DEFAULT_DESIRED, now) : null;
  const tlsDays = dns.tlsNotAfter === null ? null : days(dns.tlsNotAfter, now);
  const piholeAbsent = dns.mode === "pihole" || dns.mode === "both"
    ? "Pi-hole didn't answer, so there are no Pi-hole numbers."
    : "Pi-hole is off, so there are no Pi-hole numbers.";
  const dotAbsent = dns.dnsdist ? "dnsdist didn't answer, so there are no encrypted DNS numbers." : "Encrypted DNS is off.";

  return (
    <>
      <Band>
        <div className="grid gap-x-10 gap-y-12 lg:grid-cols-12">
          <Section label="Last 24 hours" className="lg:col-span-12">
            <CounterGroup>
              {pihole ? (
                <>
                  <Counter label="Queries" value={pihole.queries24h} />
                  <Counter label="Blocked" value={pihole.blocked24h} format={(n) => percent(n, pihole.queries24h)} />
                  <Counter label="From cache" value={pihole.cached24h} format={(n) => percent(n, pihole.queries24h)} />
                </>
              ) : null}
              {dot ? (
                <Counter label="Average response" value={dot.latencyAvgUs / 1000} format={(n) => `${n.toFixed(1)} ms`} />
              ) : null}
            </CounterGroup>
            <p className="tool-note">{pihole ? PROBE_NOTE : piholeAbsent}</p>
            <SegmentedControl
              label="Period"
              labelHidden
              value={week ? "week" : "day"}
              onValueChange={(value) => setWeek(value === "week")}
              options={[
                { value: "day", label: "24 hours" },
                { value: "week", label: "7 days" },
              ]}
            />
            {week
              ? <QueryHistory key="week" series={dns.history.hourly} label="last 7 days" />
              : <QueryHistory key="day" series={dns.history.tenMin} label="last 24 hours" />}
          </Section>

          <Section label="Where the answers came from" className="lg:col-span-7">
            {pihole ? (
              pihole.queries24h > 0 ? (
                <ShareBar
                  title={`${num(pihole.queries24h)} queries`}
                  segments={[
                    { label: "Blocked", slot: "plain-2", value: pihole.blocked24h },
                    { label: "From cache", slot: "plain", value: pihole.cached24h },
                    {
                      label: "Looked up",
                      slot: "other",
                      value: Math.max(0, pihole.queries24h - pihole.blocked24h - pihole.cached24h),
                    },
                  ]}
                />
              ) : <p>Nothing asked in the last 24 hours.</p>
            ) : <p>{piholeAbsent}</p>}
          </Section>

          <Section label="Top blocked" className="lg:col-span-5">
            {pihole ? (
              pihole.topBlocked.length ? (
                <Table>
                  <TableCaption visuallyHidden>Top blocked domains</TableCaption>
                  <TableHead>
                    <TableRow>
                      <TableHeaderCell>Domain</TableHeaderCell>
                      <TableHeaderCell align="end">Blocked</TableHeaderCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {pihole.topBlocked.map((d) => (
                      <TableRow key={d.domain}>
                        <th scope="row" className="rt-table__td rt-table__rowhead break-all">{d.domain}</th>
                        <TableCell align="end">
                          <CellBar value={d.count} max={Math.max(...pihole.topBlocked.map((t) => t.count))}>
                            {num(d.count)}
                          </CellBar>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              ) : <p>Nothing blocked in the last 24 hours.</p>
            ) : null}
            <p className="tool-note">{pihole ? PROBE_NOTE : piholeAbsent}</p>
          </Section>
        </div>
      </Band>

      <Band kind="strong">
        <div className="grid gap-x-10 gap-y-12 lg:grid-cols-12">
          <Section
            label="VPN"
            className="lg:col-span-7"
            aside={vpn && server ? (
              <span className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <StatusBadge size="chip" status={vpn.online ? "live" : "down"} label={vpn.online ? "Online" : "Offline"} />
                <span className="tool-note">Last seen {ago(server.lastSeen, now)}</span>
              </span>
            ) : null}
          >
            {server ? (
              peers.length ? (
                <>
                  {traffic.length ? <Traffic rows={traffic} /> : null}
                  <ul className="tool-list tool-list-thin">
                    {peers.map((p) => {
                      const st = server.peers?.[p.publicKey];
                      return (
                        <li key={p.publicKey} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                          <strong>{p.name}</strong>
                          <span>{p.address}, {st ? `connected ${ago(st.latestHandshake, now)}` : "never connected"}</span>
                        </li>
                      );
                    })}
                  </ul>
                </>
              ) : <p>No devices yet.</p>
            ) : <p>The VPN server hasn&apos;t reported.</p>}
          </Section>

          <Section label="Phone setup" className="lg:col-span-5">
            {sample ? <p>Set up a phone from the live site.</p> : (
              <>
                {dns.hostname ? (
                  <>
                    <code ref={hostname} className="font-semibold break-all">{dns.hostname}</code>
                    <div>
                      <CopyButton aria-label="Copy hostname" text={dns.hostname} selectRef={hostname} />
                    </div>
                  </>
                ) : <p>The VM hasn&apos;t set a hostname yet.</p>}
                <p className="tool-note">On the phone: Settings, Network &amp; internet, Private DNS, then Private DNS provider hostname.</p>
                <p className="tool-note">Signal or Wi-Fi but nothing loads? Set Private DNS to Off or Automatic first.</p>
              </>
            )}
          </Section>
        </div>
      </Band>

      <Band kind="ground">
        <div className="grid gap-x-10 gap-y-12 lg:grid-cols-12">
          <Section label="VM" className="lg:col-span-5">
            <Facts>
              <Fact name="Load">{`${vm.load5Pct}%`}</Fact>
              <Fact name="Memory">{`${num(vm.memUsedMb)} MB of ${num(vm.memTotalMb)} MB`}</Fact>
              <Fact name="Disk">{`${num(vm.diskUsedGb)} GB of ${num(vm.diskTotalGb)} GB`}</Fact>
              <Fact name="Uptime">{duration(vm.uptimeS)}</Fact>
              <Fact name="Reboot pending">{vm.rebootPending ? <Warn>yes</Warn> : "no"}</Fact>
              <Fact name={`Outbound ${vm.month}`}>
                <Warn when={vm.txBytesMonth > FREE_OUTBOUND * 0.8}>
                  {`${decimalBytes(vm.txBytesMonth)} of 10 TB (${percent(vm.txBytesMonth, FREE_OUTBOUND)})`}
                </Warn>
              </Fact>
            </Facts>
          </Section>

          <Section label="Certificates" className="lg:col-span-4">
            <Facts>
              <Fact name="TLS">
                {tlsDays === null ? "unknown" : (
                  <Warn when={tlsDays < TLS_WARNING_DAYS}>{daysLeft(dns.tlsNotAfter!, now)}</Warn>
                )}
              </Fact>
              {tlsDays !== null && dns.tlsRenewedAt ? <Fact name="TLS renewed">{ago(dns.tlsRenewedAt, now)}</Fact> : null}
              <Fact name="VM">
                {server && vpn ? (
                  <Warn when={vpn.certExpiresSoon}>{daysLeft(server.certNotAfter, now)}</Warn>
                ) : "the VPN server hasn't reported"}
              </Fact>
              {pihole ? (
                <>
                  <Fact name="Blocklist">{`${num(pihole.blocklistDomains)} domains, updated ${ago(pihole.gravityUpdatedAt, now)}`}</Fact>
                  <Fact name="Pi-hole image">{pihole.imageCreatedAt ? `built ${ago(pihole.imageCreatedAt, now)}` : "unknown"}</Fact>
                </>
              ) : <Fact name="Blocklist">unknown</Fact>}
            </Facts>
          </Section>

          <Section label="Usage" className="lg:col-span-3">
            {dot ? (
              <Facts>
                <Fact name="Distinct sources">{num(dot.distinctSources24h)}</Fact>
                <Fact name="Refused, wrong hostname">{num(dot.refused24h)}</Fact>
                <Fact name="Rate-limited">{num(dot.rateLimited24h)}</Fact>
              </Facts>
            ) : <p>{dotAbsent}</p>}
          </Section>
        </div>
      </Band>
    </>
  );
}

/** A value that needs looking at. */
function Warn({ when = true, children }: { when?: boolean; children: string }) {
  return when ? <span className="tool-error">{children}</span> : children;
}

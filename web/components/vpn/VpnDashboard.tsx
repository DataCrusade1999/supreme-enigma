"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button, Chip, RadioGroup, StatusBadge, TextArea, TextField } from "@datacrusade1999/riso-tape/react";
import { generateKeypair } from "../../lib/vpn/keys";
import { clientConfig, confFilename } from "../../lib/vpn/client-config";
import { serverStatus, type Desired, type Peer, type ServerReport, type Settings } from "../../lib/vpn/model";
import { ago } from "../../lib/format";
import { vpnError } from "../../lib/vpn/errors";
import { Band, Section } from "../tools/Band";
import { ErrorText } from "../tools/ErrorText";
import { ToolBanner } from "../tools/ToolBanner";
import { NewPeerConfig } from "./NewPeerConfig";
import { Traffic, trafficRows } from "./Traffic";

const POLL_MS = 15_000;

// What the dialog needs, held only while it is open.
type Shown = { config: string; filename: string };

/** `sample`: the data isn't real (`showsSampleData`), so say so and allow no changes. */
export function VpnDashboard({ sample = false }: { sample?: boolean }) {
  const [desired, setDesired] = useState<Desired | null>(null);
  const [server, setServer] = useState<ServerReport | null>(null);
  const [now, setNow] = useState(0);
  const [error, setError] = useState<string | null>(null);
  // Kept apart from a change's error: the next poll that succeeds clears it.
  const [loadFailed, setLoadFailed] = useState<{ why: string | null } | null>(null);
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState("");
  const [confirming, setConfirming] = useState<string | null>(null);
  const [shown, setShown] = useState<Shown | null>(null);
  const latestLoad = useRef(0);

  const load = useCallback(async () => {
    const n = ++latestLoad.current;
    try {
      const res = await fetch("/api/vpn");
      if (n !== latestLoad.current) return;
      const body = await res.json().catch((err) => {
        if (res.ok) throw err;
        return {};
      });
      if (n !== latestLoad.current) return;
      // This answer says whether the session has ended, so an older one that did goes.
      setError((e) => (e === "unauthorized" ? null : e));
      if (!res.ok) {
        setLoadFailed({ why: vpnError(body.error) });
        return;
      }
      setLoadFailed(null);
      // Polls are eventually consistent (#625): the read right after a change can be
      // older than the `desired` that change returned, so keep the newer one.
      setDesired((prev) => (prev && body.desired.version < prev.version ? prev : body.desired));
      setServer(body.server ?? null);
    } catch {
      if (n === latestLoad.current) setLoadFailed({ why: null });
    } finally {
      // Failed polls move the clock too, so the last-seen time keeps ageing.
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

  async function send(url: string, method: string, body?: unknown): Promise<{ ok: boolean; body: Record<string, unknown> }> {
    setError(null);
    setBusy(true);
    try {
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) setError(vpnError(data.error) ?? "The change failed.");
      return { ok: res.ok, body: data };
    } catch {
      setError("The change failed.");
      return { ok: false, body: {} };
    } finally {
      setBusy(false);
    }
  }

  // Makes the keypair here, sends only the public half, and builds the config from the answer.
  async function issue(url: string, peerName: string | null): Promise<boolean> {
    if (!server) return false;
    const { privateKey, publicKey } = generateKeypair();
    const r = await send(url, "POST", peerName === null ? { publicKey } : { name: peerName, publicKey });
    if (!r.ok) return false;
    const d = r.body.desired as Desired;
    const peer = r.body.peer as Peer;
    // The write's own read of the server, not the poll's, which can predate a VM rebuild (#642).
    const fresh = (r.body.server as ServerReport | null) ?? server;
    setDesired(d);
    setShown({ config: clientConfig({ privateKey, peer, settings: d.settings, server: fresh }), filename: confFilename(peer.name) });
    void load();
    return true;
  }

  async function remove(id: string) {
    setConfirming(null);
    const r = await send(`/api/vpn/peers/${encodeURIComponent(id)}`, "DELETE");
    if (r.ok) {
      setDesired(r.body.desired as Desired);
      void load();
    }
  }

  async function saveSettings(s: Settings) {
    const r = await send("/api/vpn/settings", "PUT", s);
    if (r.ok) {
      setDesired(r.body.desired as Desired);
      void load();
    }
  }

  const status = desired ? serverStatus(server, desired, now) : null;
  const locked = busy || sample;
  const canIssue = !!server && !locked;

  const traffic = desired ? trafficRows(desired.peers, server) : [];

  return (
    <>
      <ToolBanner
        tool="vpn"
        title="VPN"
        lead="Add and remove WireGuard devices on the San Jose exit, and see when each last connected."
      >
        {sample ? <p className="font-bold">Sample data. The real server reports only to the live site, so nothing can be changed here.</p> : null}
        {status && server ? (
          <>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
              <StatusBadge status={status.online ? "live" : "down"} label={status.online ? "Online" : "Offline"} />
              <span>{`Last seen ${ago(server.lastSeen, now)}`}</span>
              {status.applying ? <span>Applying…</span> : null}
            </div>
            {status.certExpiresSoon ? <p className="font-bold">The server certificate expires in under 30 days.</p> : null}
            {server.error ? <p className="font-bold">Agent error: {server.error}</p> : null}
          </>
        ) : null}
      </ToolBanner>

      <Band>
        <div className="flex flex-col gap-12">
          {error || loadFailed ? (
            <div role="alert" className="tool-error flex flex-col gap-2">
              {error ? <p><ErrorText error={error} /></p> : null}
              {loadFailed ? <p><ErrorText what="Couldn't load the VPN state." error={loadFailed.why} /></p> : null}
            </div>
          ) : null}
          {!desired && !loadFailed ? <p>Loading…</p> : null}
          {desired && !server ? (
            <p>The VPN server hasn&apos;t reported yet, so devices can&apos;t be added or re-issued.</p>
          ) : null}
          {desired ? (
            <>
              <Section label="Add a device">
                <form
                  aria-label="Add a device"
                  className="flex flex-wrap items-end gap-4"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    // Enter in the field submits even while the button is disabled.
                    if (!canIssue || name.trim() === "") return;
                    if (await issue("/api/vpn/peers", name.trim())) setName("");
                  }}
                >
                  <TextField
                    label="Name"
                    value={name}
                    maxLength={40}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full sm:w-80"
                  />
                  <Button type="submit" variant="primary" disabled={!canIssue || name.trim() === ""}>
                    Add peer
                  </Button>
                </form>
              </Section>

              <Section label="Devices">
                {desired.peers.length === 0 ? <p>No devices yet.</p> : (
                  <ul className="tool-list">
                    {desired.peers.map((p) => {
                      const st = server?.peers?.[p.publicKey];
                      return (
                        <li key={p.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4">
                          <div>
                            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                              <strong className="text-xl">{p.name}</strong>
                              {p.settingsVersion < desired.settingsVersion ? <Chip>Out of date, re-issue</Chip> : null}
                            </div>
                            <p>{p.address}, {st ? `connected ${ago(st.latestHandshake, now)}` : "never connected"}</p>
                          </div>
                          <div className="flex flex-wrap gap-3">
                            <Button
                              aria-label={`Re-issue ${p.name}`}
                              disabled={!canIssue}
                              onClick={() => void issue(`/api/vpn/peers/${encodeURIComponent(p.id)}/reissue`, null)}
                            >
                              Re-issue
                            </Button>
                            {confirming === p.id ? (
                              <>
                                <Button
                                  variant="danger"
                                  aria-label={`Confirm remove ${p.name}`}
                                  disabled={busy}
                                  onClick={() => void remove(p.id)}
                                >
                                  Confirm remove
                                </Button>
                                <Button variant="ghost" onClick={() => setConfirming(null)}>Cancel</Button>
                              </>
                            ) : (
                              <Button
                                variant="quiet-danger"
                                aria-label={`Remove ${p.name}`}
                                disabled={locked}
                                onClick={() => setConfirming(p.id)}
                              >
                                Remove
                              </Button>
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </Section>
            </>
          ) : null}
        </div>
      </Band>

      {traffic.length ? (
        <Band kind="strong">
          <Section label="Traffic">
            <Traffic rows={traffic} />
          </Section>
        </Band>
      ) : null}

      {desired ? (
        <Band kind="ground">
          <SettingsForm key={desired.settingsVersion} settings={desired.settings} disabled={locked} onSave={saveSettings} />
        </Band>
      ) : null}

      {shown ? <NewPeerConfig config={shown.config} filename={shown.filename} onClose={() => setShown(null)} /> : null}
    </>
  );
}

function SettingsForm({ settings, disabled, onSave }: { settings: Settings; disabled: boolean; onSave: (s: Settings) => void }) {
  const [dns, setDns] = useState(settings.dns.join(", "));
  const [tunnel, setTunnel] = useState(settings.tunnel);
  const [cidrs, setCidrs] = useState(settings.cidrs.join("\n"));
  const list = (s: string) => s.split(/[\s,]+/).filter(Boolean);

  return (
    <Section label="Settings">
      <form
        aria-label="Settings"
        className="flex flex-col gap-8"
        onSubmit={(e) => {
          e.preventDefault();
          if (!disabled) onSave({ dns: list(dns), tunnel, cidrs: list(cidrs) });
        }}
      >
        <div className="grid items-start gap-x-10 gap-y-8 lg:grid-cols-12">
          <TextField
            label="DNS servers, comma-separated"
            value={dns}
            onChange={(e) => setDns(e.target.value)}
            className="lg:col-span-4"
          />
          <RadioGroup
            legend="Tunnel"
            value={tunnel}
            onValueChange={(value) => setTunnel(value as Settings["tunnel"])}
            options={[
              { value: "full", label: "Full" },
              { value: "split", label: "Split" },
            ]}
            className="lg:col-span-3"
          />
          {tunnel === "split" ? (
            <TextArea
              label="CIDRs sent through the VPN, one per line"
              rows={4}
              value={cidrs}
              onChange={(e) => setCidrs(e.target.value)}
              className="lg:col-span-5"
            />
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
          <Button type="submit" disabled={disabled}>Save settings</Button>
          <span className="tool-note">Existing devices keep their old config until re-issued.</span>
        </div>
      </form>
    </Section>
  );
}

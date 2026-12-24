"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Button,
  Select,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
  TextField,
} from "@datacrusade1999/riso-tape/react";
import type { AccessStatus, AccessUser } from "../../lib/access-admin";
import type { Grant } from "../../lib/authz/grants";
import { GRANT_KEYS, GRANTS, type GrantKey } from "../../lib/route-gate";
import { isUnexpired } from "../../lib/authz/grant-status";
import { formatDay, formatUntil, formatUses } from "../../lib/access-format";
import { isRefusal } from "../../lib/refusals";
import { Band, Section } from "../tools/Band";
import { ErrorText } from "../tools/ErrorText";

type Row = AccessUser & { status: AccessStatus; grants: Grant[] };

const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

/** The two cells of a grant, and whether it still opens anything. */
function grantState(g: Grant, now: number): { left: string; until: string; spent: boolean } {
  if (!isUnexpired(g, now)) return { left: "expired", until: formatDay(g.expiresAt), spent: true };
  const until = formatUntil(g.expiresAt);
  if (!GRANTS[g.action].metered) return { left: "no limit", until, spent: false };
  const left = (g.limit ?? 0) - (g.used ?? 0);
  if (left <= 0) return { left: "used up", until, spent: true };
  return { left: `${left} of ${formatUses(g.limit ?? 0)}`, until, spent: false };
}

export function AccessAdmin() {
  const [users, setUsers] = useState<Row[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Kept apart from a change's error: the next load that succeeds clears it.
  const [loadFailed, setLoadFailed] = useState<{ why: string | null } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // Epoch seconds at the last load, so row state is not computed during render.
  const [now, setNow] = useState(0);
  // What each row is doing while its change runs, e.g. "Approving…", by sub (#526).
  const [busy, setBusy] = useState<Record<string, string>>({});
  // Reloads can return out of order; only the latest one may replace the list.
  const latestLoad = useRef(0);

  const load = useCallback(async () => {
    const n = ++latestLoad.current;
    try {
      const res = await fetch("/api/access/users");
      if (n !== latestLoad.current) return;
      const body = await res.json().catch((err) => {
        if (res.ok) throw err;
        return {};
      });
      if (n !== latestLoad.current) return;
      // This answer says whether the session has ended, so an older one that did goes.
      setError((e) => (e === "unauthorized" ? null : e));
      if (!res.ok) {
        setLoadFailed({ why: isRefusal(body.error) ? body.error : null });
        return;
      }
      setUsers(body.users);
      setLoadFailed(null);
      setNow(Math.floor(Date.now() / 1000));
    } catch {
      if (n === latestLoad.current) setLoadFailed({ why: null });
    }
  }, []);

  useEffect(() => {
    // The directory is fetched once on mount; load() sets state only after the request returns.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  // Signing in again happens in another tab, and nothing here polls.
  const signedOut = error === "unauthorized" || loadFailed?.why === "unauthorized";
  useEffect(() => {
    if (!signedOut) return;
    const back = () => {
      if (document.visibilityState === "visible") void load();
    };
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
  }, [signedOut, load]);

  /** Runs one change for one row. On success `apply` updates the list straight away
   * and the directory reloads in the background, so the row doesn't wait on a
   * reload of every user (#526). */
  async function change(
    sub: string,
    running: string,
    url: string,
    init: RequestInit,
    apply: (rows: Row[], body: { grant?: Grant }) => Row[],
  ): Promise<boolean> {
    setError(null);
    setNotice(null);
    setBusy((b) => ({ ...b, [sub]: running }));
    try {
      const res = await fetch(url, { ...init, headers: { "Content-Type": "application/json" } });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(typeof body.error === "string" ? body.error : "The change failed.");
        return false;
      }
      if (body.emailError) setNotice(`Saved, but the email failed: ${body.emailError}`);
      setUsers((rows) => (rows ? apply(rows, body) : rows));
      void load();
      return true;
    } catch {
      setError("The change failed.");
      // The server may have saved it before the connection dropped.
      void load();
      return false;
    } finally {
      setBusy((b) => {
        const rest = { ...b };
        delete rest[sub];
        return rest;
      });
    }
  }

  const without = (sub: string) => (rows: Row[]) => rows.filter((u) => u.sub !== sub);
  const edit = (sub: string, f: (u: Row) => Row) => (rows: Row[]) => rows.map((u) => (u.sub === sub ? f(u) : u));

  const by = (status: AccessStatus) => (users ?? []).filter((u) => u.status === status);

  return (
    <>
      <Band>
        <div className="flex flex-col gap-14">
          {error || loadFailed ? (
            <div role="alert" className="tool-error flex flex-col gap-2">
              {error ? <p><ErrorText error={error} /></p> : null}
              {loadFailed ? <p><ErrorText what="Couldn't load users." error={loadFailed.why} /></p> : null}
            </div>
          ) : null}
          {notice ? <p role="status" className="font-bold">{notice}</p> : null}
          {!users && !loadFailed ? <p>Loading…</p> : null}

          <Section label="Waiting">
            {users && by("pending").length === 0 ? <p>Nobody is waiting.</p> : null}
            {by("pending").length ? (
              <ul className="tool-list">
                {by("pending").map((u) => (
                  <li key={u.sub} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4">
                    <div className="min-w-0">
                      <h3 className="tool-file-name">{u.email}</h3>
                      <p>First signed in {day(u.createdAt)}</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-3">
                      {busy[u.sub] ? <span>{busy[u.sub]}</span> : null}
                      <Button
                        variant="primary"
                        aria-label={`Approve ${u.email}`}
                        disabled={!!busy[u.sub]}
                        onClick={() =>
                          change(u.sub, "Approving…", "/api/access/members", { method: "POST", body: JSON.stringify({ sub: u.sub }) },
                            edit(u.sub, (r) => ({ ...r, status: "member" })))
                        }
                      >
                        Approve
                      </Button>
                      <Button
                        aria-label={`Dismiss ${u.email}`}
                        disabled={!!busy[u.sub]}
                        onClick={() => change(u.sub, "Dismissing…", `/api/access/pending/${encodeURIComponent(u.sub)}`, { method: "DELETE" }, without(u.sub))}
                      >
                        Dismiss
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            ) : null}
          </Section>

          <Section label="Members">
            {users && by("member").length === 0 ? <p>No members yet.</p> : null}
            {by("member").length ? (
              <ul className="tool-list">
                {by("member").map((u) => (
                  <li key={u.sub} className="flex flex-col gap-6">
                    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4">
                      <h3 className="tool-file-name">{u.email}</h3>
                      <div className="flex flex-wrap items-center gap-3">
                        {busy[u.sub] ? <span>{busy[u.sub]}</span> : null}
                        <Button
                          variant="quiet-danger"
                          aria-label={`Remove ${u.email}`}
                          disabled={!!busy[u.sub]}
                          onClick={() => change(u.sub, "Removing…", `/api/access/members/${encodeURIComponent(u.sub)}`, { method: "DELETE" }, without(u.sub))}
                        >
                          Remove
                        </Button>
                      </div>
                    </div>
                    {u.grants.length ? (
                      <div className="tool-grants">
                        <Table>
                          <TableCaption visuallyHidden>Grants for {u.email}</TableCaption>
                          <TableHead>
                            <TableRow>
                              <TableHeaderCell>Grant</TableHeaderCell>
                              <TableHeaderCell>Left</TableHeaderCell>
                              <TableHeaderCell>Until</TableHeaderCell>
                              <TableHeaderCell align="end">Action</TableHeaderCell>
                            </TableRow>
                          </TableHead>
                          <TableBody>
                            {u.grants.map((g) => {
                              const { left, until, spent } = grantState(g, now);
                              return (
                                <TableRow key={g.action} className={spent ? "tool-spent" : undefined}>
                                  <th scope="row" className="rt-table__td rt-table__rowhead">{GRANTS[g.action].label}</th>
                                  <TableCell>{left}</TableCell>
                                  <TableCell>{until}</TableCell>
                                  <TableCell align="end">
                                    <Button
                                      variant="ghost"
                                      aria-label={`Revoke ${GRANTS[g.action].label} for ${u.email}`}
                                      disabled={!!busy[u.sub]}
                                      onClick={() =>
                                        change(u.sub, "Revoking…", `/api/access/grants/${encodeURIComponent(u.sub)}/${encodeURIComponent(g.action)}`, { method: "DELETE" },
                                          edit(u.sub, (r) => ({ ...r, grants: r.grants.filter((x) => x.action !== g.action) })))
                                      }
                                    >
                                      Revoke
                                    </Button>
                                  </TableCell>
                                </TableRow>
                              );
                            })}
                          </TableBody>
                        </Table>
                      </div>
                    ) : null}
                    <GrantForm
                      email={u.email}
                      disabled={!!busy[u.sub]}
                      onGrant={(values) =>
                        change(u.sub, "Granting…", "/api/access/grants", { method: "PUT", body: JSON.stringify({ sub: u.sub, ...values }) },
                          (rows, { grant }) =>
                            grant ? edit(u.sub, (r) => ({ ...r, grants: [...r.grants.filter((x) => x.action !== grant.action), grant] }))(rows) : rows)
                      }
                    />
                  </li>
                ))}
              </ul>
            ) : null}
          </Section>
        </div>
      </Band>

      <Band kind="sheet">
        <Section label="You">
          {by("owner").map((u) => (
            <p key={u.sub}>
              <strong>{u.email}</strong> <span>Owner, not editable here.</span>
            </p>
          ))}
        </Section>
      </Band>
    </>
  );
}

function GrantForm({
  email,
  disabled,
  onGrant,
}: {
  email: string;
  disabled: boolean;
  onGrant: (values: { action: GrantKey; limit?: number; expiresInDays: number; note: string }) => Promise<boolean>;
}) {
  const [action, setAction] = useState<GrantKey>("newsdesk:ask");
  const [limit, setLimit] = useState("20");
  const [days, setDays] = useState("7");
  const [note, setNote] = useState("");
  const { metered } = GRANTS[action];

  return (
    <form
      aria-label={`Grant to ${email}`}
      className="tool-grant"
      data-uses={metered ? undefined : "no"}
      onSubmit={async (e) => {
        e.preventDefault();
        // Enter in a field submits even while the button is disabled.
        if (disabled) return;
        const ok = await onGrant({ action, ...(metered ? { limit: Number(limit) } : {}), expiresInDays: Number(days), note });
        if (ok) {
          setAction("newsdesk:ask");
          setLimit("20");
          setDays("7");
          setNote("");
        }
      }}
    >
      <Select
        label="Action"
        native
        value={action}
        onValueChange={(value) => setAction(value as GrantKey)}
        options={GRANT_KEYS.map((value) => ({ value, label: GRANTS[value].label }))}
      />
      {metered ? (
        <TextField label="Uses" type="number" min={1} max={1000} value={limit} onChange={(e) => setLimit(e.target.value)} />
      ) : null}
      <TextField label="Days" type="number" min={1} max={90} value={days} onChange={(e) => setDays(e.target.value)} />
      <TextField label="Note" className="tool-grant-note" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} />
      <Button type="submit" variant="primary" disabled={disabled}>Grant</Button>
    </form>
  );
}

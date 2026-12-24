"use client";

import { useState } from "react";
import { Button, Disclosure, FilterChip, SegmentedControl, useToast } from "@datacrusade1999/riso-tape/react";
import { formatAge } from "../../lib/news-desk/format";
import { TOPICS, type Topic } from "../../lib/news-desk/tags";
import { regionOf, type IndicatorValue, type Region, type Snapshot } from "../../lib/news-desk/types";
import { canRetry, errorText, isRefusal } from "../../lib/refusals";
import { Band, Card } from "../tools/Band";
import { ErrorText } from "../tools/ErrorText";
import { ToolBanner } from "../tools/ToolBanner";
import { ChatPanel } from "./ChatPanel";
import { HeadlineList } from "./HeadlineList";
import { IndicatorTable } from "./IndicatorTable";

type Tab = "All" | Topic | "Hidden";

const REGION_TABS: { region: Region; label: string }[] = [
  { region: "local", label: "Local" },
  { region: "international", label: "International" },
];

export function NewsDesk({
  initial,
  problem,
  nowIso,
}: {
  initial: Snapshot | null;
  problem: string | null;
  nowIso: string;
}) {
  const [snapshot, setSnapshot] = useState(initial);
  const [refreshing, setRefreshing] = useState(false);
  const toast = useToast();
  // The action refused because the session has ended. It is said on the page,
  // since a toast can't hold the link to sign in again.
  const [signedOut, setSignedOut] = useState<{ id: string; title: string } | null>(null);
  const [region, setRegion] = useState<Region>("local");
  const [tab, setTab] = useState<Tab>("All");
  // Ages are computed against the server's render time, never `new Date()` in
  // render: the server and the browser would print different "Nm ago" strings
  // and React would report a hydration mismatch. Updated only in the click
  // handler, which runs in the browser alone.
  const [now, setNow] = useState(() => new Date(nowIso));

  /** One toast per action, so a second failure replaces the first. No status means
   * no answer came back. The routes answer 503 when they aren't configured. */
  function fail(id: string, title: string, again: () => void, error: unknown, status?: number) {
    if (error === "unauthorized") {
      setSignedOut({ id, title });
      return;
    }
    const mayPass = isRefusal(error) ? canRetry(error) : !status || (status >= 500 && status !== 503);
    toast.show({
      id,
      kind: "error",
      title,
      description: errorText(error) ?? undefined,
      retry: mayPass ? again : undefined,
    });
  }

  async function refresh() {
    const failed = (error: unknown, status?: number) => fail("refresh", "Couldn't refresh.", refresh, error, status);
    setRefreshing(true);
    toast.dismiss("refresh");
    setSignedOut(null);
    try {
      const res = await fetch("/api/news-desk/refresh", { method: "POST" });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        failed(body?.error ?? `Status ${res.status}`, res.status);
        return;
      }
      // The new list settles any removal that failed.
      snapshot?.indicators.forEach((v) => toast.dismiss(v.id));
      setSnapshot(body as Snapshot);
      setNow(new Date());
    } catch {
      failed("Network error.");
    } finally {
      setRefreshing(false);
    }
  }

  async function remove(id: string) {
    const label = snapshot?.indicators.find((v) => v.id === id)?.label ?? "the indicator";
    const failed = (error: unknown, status?: number) => fail(id, `Couldn't remove ${label}.`, () => remove(id), error, status);
    toast.dismiss(id);
    setSignedOut(null);
    try {
      const res = await fetch(`/api/news-desk/indicators/${encodeURIComponent(id)}`, { method: "DELETE" });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        failed(body?.error ?? `Status ${res.status}`, res.status);
        return;
      }
      setSnapshot((s) => (s ? { ...s, indicators: s.indicators.filter((v) => v.id !== id) } : s));
    } catch {
      failed("Network error.");
    }
  }

  function pinned(row: IndicatorValue) {
    setSnapshot((s) => (s ? { ...s, indicators: [...s.indicators.filter((v) => v.id !== row.id), row] } : s));
  }

  const failed = snapshot?.sourceErrors ?? [];
  // Drop items stay in the snapshot so they are not re-tagged on the next
  // refresh. They are kept out of All and listed under Hidden, so a real story
  // the model got wrong can still be found. Untagged items appear only under All.
  // Topic tabs count and filter within the selected region.
  const everything = snapshot?.headlines ?? [];
  const regionTabs = REGION_TABS.map((r) => ({
    ...r,
    count: everything.filter((h) => regionOf(h) === r.region && h.tag !== "Drop").length,
  }));
  const all = everything.filter((h) => regionOf(h) === region);
  const shown = all.filter((h) => h.tag !== "Drop");
  const hidden = all.filter((h) => h.tag === "Drop");
  const tabs: { label: Tab; count: number }[] = [
    { label: "All", count: shown.length },
    ...TOPICS.map((t) => ({ label: t, count: shown.filter((h) => h.tag === t).length })),
    { label: "Hidden", count: hidden.length },
  ];
  const visible =
    tab === "All" ? shown : tab === "Hidden" ? hidden : shown.filter((h) => h.tag === tab);

  function pickRegion(next: Region) {
    setRegion(next);
    setTab("All");
  }

  const signInAgain = signedOut ? (
    <p role="alert" className="tool-error mb-6">
      <ErrorText what={signedOut.title} error="unauthorized" />
    </p>
  ) : null;

  const regionLabel = REGION_TABS.find((r) => r.region === region)!.label;

  return (
    <>
      <ToolBanner
        tool="news-desk"
        title="News Desk"
        lead="Indian economy, reforms and legislation, from 13 free sources. Refresh fetches everything again; nothing updates on its own."
      >
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
          <strong>{snapshot ? `Refreshed ${formatAge(snapshot.refreshedAt, now)}` : "Never refreshed"}</strong>
          <ChatPanel onPinned={pinned} />
          <Button variant="primary" onClick={refresh} disabled={refreshing}>
            {refreshing ? "Refreshing…" : "Refresh"}
          </Button>
        </div>
        {failed.length > 0 && (
          <Disclosure look="link" summary={`${failed.length} ${failed.length === 1 ? "source" : "sources"} failed`}>
            <ul>
              {failed.map((f) => (
                <li key={f.source}>
                  {f.source}: {f.message}
                </li>
              ))}
            </ul>
          </Disclosure>
        )}
      </ToolBanner>

      <Band>
        {signedOut?.id === "refresh" ? signInAgain : null}
        <div className="grid items-start gap-10 lg:grid-cols-12">
          {/* First, so a phone shows it above the headlines (spec §4). On a wide
              screen it stays in view beside them. */}
          <aside className="tool-beside min-w-0 lg:col-span-4 lg:col-start-9 lg:row-start-1">
            <Card>
              {signedOut && signedOut.id !== "refresh" ? signInAgain : null}
              <IndicatorTable indicators={snapshot?.indicators ?? []} now={now} onRemove={remove} />
            </Card>
          </aside>

          <div className="flex min-w-0 flex-col gap-6 lg:col-span-8 lg:col-start-1 lg:row-start-1">
            {problem ? (
              <p>{problem}</p>
            ) : snapshot && snapshot.headlines.length > 0 ? (
              <>
                <SegmentedControl
                  label="Regions"
                  labelHidden
                  value={region}
                  onValueChange={(value) => pickRegion(value as Region)}
                  options={regionTabs.map((r) => ({ value: r.region, label: `${r.label} ${r.count}` }))}
                />
                <div role="group" aria-label="Topics" className="flex flex-wrap gap-2.5">
                  {tabs.map(({ label, count }) => (
                    // Pressing the chosen one again keeps it: one topic is always on.
                    <FilterChip key={label} pressed={tab === label} onPressedChange={() => setTab(label)}>
                      {`${label} ${count}`}
                    </FilterChip>
                  ))}
                </div>
                {visible.length > 0 ? (
                  <HeadlineList headlines={visible} now={now} />
                ) : (
                  <p>
                    {all.length === 0
                      ? `No ${regionLabel.toLowerCase()} headlines saved.`
                      : tab === "Hidden"
                        ? "No hidden headlines."
                        : tab === "All"
                          ? "Every saved headline is hidden."
                          : `No headlines tagged ${tab}.`}
                  </p>
                )}
              </>
            ) : (
              <p>Nothing saved yet. Press Refresh to fetch headlines.</p>
            )}
          </div>
        </div>
      </Band>
    </>
  );
}

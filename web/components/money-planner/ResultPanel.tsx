"use client";

import {
  Disclosure,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
  TimeSeries,
} from "@datacrusade1999/riso-tape/react";
import { useState, type ReactNode } from "react";
import type { AffordResult } from "../../lib/money-planner";
import { parseIso, type IsoDate } from "../../lib/money-planner-dates";
import { Card } from "../tools/Band";
import { formatAway, formatInr, formatLongDate, formatShortDate } from "./format";

type Timeline = Extract<AffordResult, { kind: "date" }>["timeline"];

export function ResultPanel({
  result,
  targetName,
  price,
  net,
  today,
}: {
  result: AffordResult;
  targetName: string;
  price: number;
  /** What is left over in an average month. */
  net: number;
  today: IsoDate;
}) {
  const thing = targetName.trim() || "it";

  return (
    <>
      <Card kind="yellow">
        <div className="flex flex-col gap-3">
          <Answer result={result} thing={thing} today={today} />
          {/* The number that explains every answer above. */}
          {Number.isFinite(net) && <p className="tool-note">{formatInr(net)} spare a month, on average.</p>}
        </div>
      </Card>
      {result.kind === "date" ? <BalanceChart timeline={result.timeline} price={price} today={today} /> : null}
      {result.kind === "date" ? <Breakdown timeline={result.timeline} /> : null}
    </>
  );
}

function Answer({ result, thing, today }: { result: AffordResult; thing: string; today: IsoDate }) {
  const say = (heading: string, answer: ReactNode) => (
    <>
      <p>{heading}</p>
      <p className="tool-answer">{answer}</p>
    </>
  );

  switch (result.kind) {
    case "invalid":
      return (
        <>
          <p className="tool-heading">Not ready</p>
          <ul className="flex flex-col gap-1.5">
            {result.problems.map((problem) => (
              <li key={problem}>{problem}</li>
            ))}
          </ul>
        </>
      );
    case "already":
      return say("The answer", `You can buy ${thing} today.`);
    case "unreachable":
      return say(
        "The answer",
        result.reason === "negative"
          ? `Not on this budget: you are ${formatInr(Math.abs(result.monthlyNet))} short each month.`
          : result.reason === "break-even"
            ? "Not on this budget: it breaks even, with nothing left over to save."
            : `More than ten years away at ${formatInr(result.monthlyNet)} spare a month.`,
      );
    case "date":
      return (
        <>
          {say(`You can buy ${thing} on`, formatLongDate(result.date))}
          <p>
            {formatAway(today, result.date)}, {formatInr(result.balanceThen)} in hand that day.
          </p>
        </>
      );
  }
}

/** Whole days, so the line is spaced by the calendar. */
function dayNumber(date: IsoDate): number {
  const { year, month, day } = parseIso(date);
  return Date.UTC(year, month - 1, day) / 86_400_000;
}

function BalanceChart({ timeline, price, today }: { timeline: Timeline; price: number; today: IsoDate }) {
  if (timeline.length === 0) return null;
  // The balance each day ends on, from today's.
  const days = new Map<IsoDate, number>([[today, timeline[0].balanceAfter - timeline[0].delta]]);
  for (const event of timeline) days.set(event.date, event.balanceAfter);
  const points = [...days].map(([date, balance]) => ({
    label: formatShortDate(date),
    at: dayNumber(date),
    values: [balance],
  }));
  // riso-tape's line starts at zero. The table under it has every balance.
  if (points.length < 2 || points.some((p) => p.values[0] < 0)) return null;

  return (
    <Card>
      <div className={points.length > 24 ? "tool-balance tool-dense" : "tool-balance"}>
        <TimeSeries
          title="Balance until then"
          groupLabel="Date"
          series={[{ label: "Balance", slot: "plain" }]}
          marker={{ label: "Price", value: price }}
          formatValue={formatInr}
          points={points}
        />
      </div>
    </Card>
  );
}

function Breakdown({ timeline }: { timeline: Timeline }) {
  // Ten years of rows are not redrawn at every key press while nobody sees them.
  const [open, setOpen] = useState(false);
  return (
    <Card className="tool-sums-box">
      <Disclosure look="link" summary="How this adds up" onToggle={(e) => setOpen(e.currentTarget.open)}>
        {/* Scrolls inside the panel: ten years of monthly events is hundreds of
          * rows, and the answer above should stay in reach. The header sticks to
          * the top of this box, not the page. */}
        {open ? (
          <div className="tool-sums" role="group" aria-label="How this adds up" tabIndex={0}>
            <Table>
              <TableCaption visuallyHidden>How the balance reaches the price, event by event</TableCaption>
              <TableHead>
                <TableRow>
                  <TableHeaderCell>Date</TableHeaderCell>
                  <TableHeaderCell>Item</TableHeaderCell>
                  <TableHeaderCell align="end">Amount</TableHeaderCell>
                  <TableHeaderCell align="end">Balance</TableHeaderCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {timeline.map((event, index) => {
                  // Several events share a day (every bill due on the 1st). The
                  // date is shown once, on the first of them, with a rule above
                  // it; the rest keep it for screen readers only.
                  const firstOfDay = index === 0 || timeline[index - 1].date !== event.date;
                  return (
                    <TableRow key={`${event.date}-${event.label}-${index}`} data-day={firstOfDay ? "" : undefined}>
                      <TableCell>
                        <span className={firstOfDay ? undefined : "sr-only"}>{formatShortDate(event.date)}</span>
                      </TableCell>
                      <TableCell>{event.label}</TableCell>
                      <TableCell align="end" className={event.delta < 0 ? undefined : "font-bold"}>
                        {formatInr(event.delta)}
                      </TableCell>
                      <TableCell align="end">{formatInr(event.balanceAfter)}</TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        ) : null}
      </Disclosure>
    </Card>
  );
}

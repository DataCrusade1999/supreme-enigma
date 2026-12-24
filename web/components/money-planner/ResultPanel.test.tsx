import { describe, expect, it } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import { ResultPanel } from "./ResultPanel";
import type { AffordResult } from "../../lib/money-planner";

const TODAY = "2026-09-19";

function panel(result: AffordResult, net = Number.NaN) {
  render(<ResultPanel result={result} targetName="Camera" price={120_000} net={net} today={TODAY} />);
}

async function openBreakdown() {
  fireEvent.click(screen.getByText("How this adds up"));
  await screen.findByRole("group", { name: "How this adds up" });
}
const breakdown = () => within(screen.getByRole("group", { name: "How this adds up" }));

describe("ResultPanel", () => {
  it("shows the date and how far off it is", () => {
    panel({
      kind: "date",
      date: "2027-03-04",
      balanceThen: 125_000,
      timeline: [{ date: "2026-10-01", label: "Salary", delta: 80_000, balanceAfter: 80_000 }],
    });
    expect(screen.getByText("4 March 2027")).toBeInTheDocument();
    expect(screen.getByText(/5 months away/)).toBeInTheDocument();
    expect(screen.getByText(/Camera/)).toBeInTheDocument();
  });

  it("lists the events behind the answer", async () => {
    // The answer date differs from every timeline date on purpose: the heading
    // renders a long date too, and a shared one would match twice.
    panel({
      kind: "date",
      date: "2026-11-01",
      balanceThen: 160_000,
      timeline: [
        { date: "2026-10-01", label: "Salary", delta: 80_000, balanceAfter: 80_000 },
        { date: "2026-10-04", label: "Wifi", delta: -1_800, balanceAfter: 78_200 },
      ],
    });
    await openBreakdown();
    expect(breakdown().getByText("1 Oct 2026")).toBeInTheDocument();
    expect(breakdown().getByText("Wifi")).toBeInTheDocument();
  });

  it("lays the events out as a table with a header per column", async () => {
    panel({
      kind: "date",
      date: "2026-11-01",
      balanceThen: 160_000,
      timeline: [
        { date: "2026-10-01", label: "Salary", delta: 80_000, balanceAfter: 80_000 },
        { date: "2026-10-04", label: "Wifi", delta: -1_800, balanceAfter: 78_200 },
      ],
    });
    await openBreakdown();
    const table = breakdown().getByRole("table");
    expect(
      within(table)
        .getAllByRole("columnheader")
        .map((cell) => cell.textContent),
    ).toEqual(["Date", "Item", "Amount", "Balance"]);
    const [, salary, wifi] = within(table).getAllByRole("row");
    expect(
      within(wifi)
        .getAllByRole("cell")
        .map((cell) => cell.textContent),
    ).toEqual(["4 Oct 2026", "Wifi", "-₹1,800", "₹78,200"]);
    // Money in stands out from money out.
    expect(within(salary).getAllByText("₹80,000")[0]).toHaveClass("font-bold");
  });

  it("shows a shared date once, but keeps it on every row for screen readers", async () => {
    panel({
      kind: "date",
      date: "2026-11-01",
      balanceThen: 160_000,
      timeline: [
        { date: "2026-10-01", label: "Netflix", delta: -199, balanceAfter: 39_801 },
        { date: "2026-10-01", label: "Apple", delta: -99, balanceAfter: 39_702 },
      ],
    });
    await openBreakdown();
    const [first, second] = breakdown().getAllByText("1 Oct 2026");
    expect(first).not.toHaveClass("sr-only");
    expect(second).toHaveClass("sr-only");
  });

  it("draws the balance from today, one point for each day", () => {
    panel({
      kind: "date",
      date: "2026-11-01",
      balanceThen: 160_000,
      timeline: [
        { date: "2026-10-01", label: "Salary", delta: 80_000, balanceAfter: 90_000 },
        { date: "2026-10-01", label: "Rent", delta: -20_000, balanceAfter: 70_000 },
        { date: "2026-11-01", label: "Salary", delta: 90_000, balanceAfter: 160_000 },
      ],
    });
    const chart = within(screen.getByRole("figure", { name: "Balance until then" }));
    const rows = chart.getAllByRole("row", { hidden: true }).map((row) => row.textContent);
    expect(rows).toEqual(["DateBalance", "19 Sep 2026₹10,000", "1 Oct 2026₹70,000", "1 Nov 2026₹1,60,000"]);
  });

  it("leaves the chart out when the balance goes below zero, which it can't draw", async () => {
    panel({
      kind: "date",
      date: "2026-11-01",
      balanceThen: 160_000,
      timeline: [
        { date: "2026-10-01", label: "Rent", delta: -20_000, balanceAfter: -5_000 },
        { date: "2026-11-01", label: "Salary", delta: 165_000, balanceAfter: 160_000 },
      ],
    });
    expect(screen.queryByRole("figure")).not.toBeInTheDocument();
    await openBreakdown();
    expect(breakdown().getByText("-₹5,000")).toBeInTheDocument();
  });

  it("says what is left over in a month, once it is known", () => {
    panel({ kind: "already" }, 32_917);
    expect(screen.getByText("₹32,917 spare a month, on average.")).toBeInTheDocument();
  });

  it("says the money is already there", () => {
    panel({ kind: "already" });
    expect(screen.getByText(/today/i)).toBeInTheDocument();
  });

  it("gives the monthly shortfall when the net is negative", () => {
    panel({ kind: "unreachable", reason: "negative", monthlyNet: -4_200 });
    expect(screen.getByText(/4,200 short each month/)).toBeInTheDocument();
  });

  it("says it breaks even rather than ₹0 short when nothing is left over", () => {
    panel({ kind: "unreachable", reason: "break-even", monthlyNet: 0 });
    expect(screen.getByText(/breaks even, with nothing left over/)).toBeInTheDocument();
    expect(screen.queryByText(/short each month/)).not.toBeInTheDocument();
    expect(screen.queryByText(/₹0/)).not.toBeInTheDocument();
  });

  it("says more than ten years rather than never when the net is positive", () => {
    panel({ kind: "unreachable", reason: "horizon", monthlyNet: 1_000 });
    expect(screen.getByText(/more than ten years/i)).toBeInTheDocument();
    expect(screen.queryByText(/short each month/)).not.toBeInTheDocument();
  });

  it("lists what is wrong with an invalid plan", () => {
    panel({ kind: "invalid", problems: ["Pay day must be a whole day between 1 and 31"] });
    expect(screen.getByText("Pay day must be a whole day between 1 and 31")).toBeInTheDocument();
  });
});

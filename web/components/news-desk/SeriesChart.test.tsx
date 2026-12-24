import { describe, expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { SeriesChart } from "./SeriesChart";

const POINTS = [
  { period: "May 2026", value: 5 },
  { period: "Jun 2026", value: 8.8 },
  { period: "Jul 2026", value: 6.7 },
];

describe("SeriesChart", () => {
  it("draws the series under its title, with every value in the chart's table", () => {
    render(<SeriesChart title="IIP growth" unit="%" points={POINTS} />);
    const chart = within(screen.getByRole("figure", { name: "IIP growth" }));
    const row = chart.getByRole("cell", { name: "8.8%", hidden: true }).closest("tr")!;
    expect(row).toHaveTextContent("Jun 2026");
  });

  it("draws a single point", () => {
    const { container } = render(<SeriesChart title="GDP" unit="%" points={[POINTS[0]]} />);
    expect(screen.getByRole("figure", { name: "GDP" })).toBeInTheDocument();
    expect(container.innerHTML).not.toContain("NaN");
  });

  it("starts the axis near an index that moves little, and still prints its real values", () => {
    const points = [190.3, 193.7, 196].map((value, i) => ({ period: `${["Jan", "Feb", "Mar"][i]} 2026`, value }));
    const { container } = render(<SeriesChart title="CPI" unit="" points={points} />);
    expect(Array.from(container.querySelectorAll(".rt-time__y span"), (tick) => tick.textContent)).toContain("190");
    expect(container.querySelector(".rt-time__y")).not.toHaveTextContent(/(^|\D)0(\D|$)/);
    const cells = within(screen.getByRole("figure", { name: "CPI" })).getAllByRole("cell", { hidden: true });
    expect(cells.map((cell) => cell.textContent)).toEqual(expect.arrayContaining(["190.3", "193.7", "196"]));
  });

  it("lists the values when one is below zero, which the chart can't draw", () => {
    render(<SeriesChart title="WPI inflation" unit="%" points={[...POINTS, { period: "Aug 2026", value: -0.5 }]} />);
    expect(screen.queryByRole("figure")).not.toBeInTheDocument();
    const table = screen.getByRole("table", { name: "WPI inflation" });
    expect(within(table).getByRole("cell", { name: "-0.5%" })).toBeInTheDocument();
    expect(within(table).getAllByRole("row")).toHaveLength(5);
  });
});

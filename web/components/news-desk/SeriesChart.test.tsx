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

  it("lists the values when one is below zero, which the chart can't draw", () => {
    render(<SeriesChart title="WPI inflation" unit="%" points={[...POINTS, { period: "Aug 2026", value: -0.5 }]} />);
    expect(screen.queryByRole("figure")).not.toBeInTheDocument();
    const table = screen.getByRole("table", { name: "WPI inflation" });
    expect(within(table).getByRole("cell", { name: "-0.5%" })).toBeInTheDocument();
    expect(within(table).getAllByRole("row")).toHaveLength(5);
  });
});

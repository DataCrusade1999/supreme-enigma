import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
  TimeSeries,
} from "@datacrusade1999/riso-tape/react";
import type { Point } from "../../lib/news-desk/series";

/** One series from MoSPI, as a line. */
export function SeriesChart({ title, unit, points }: { title: string; unit: string; points: Point[] }) {
  const say = (value: number) => `${value}${unit}`;

  // riso-tape's line starts at zero, and a growth rate can be below it. Those
  // are listed instead of being drawn outside the chart.
  if (points.some((p) => p.value < 0)) {
    return (
      <Table>
        <TableCaption>{title}</TableCaption>
        <TableHead>
          <TableRow>
            <TableHeaderCell>Period</TableHeaderCell>
            <TableHeaderCell align="end">Value</TableHeaderCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {points.map((p) => (
            <TableRow key={p.period}>
              <TableCell>{p.period}</TableCell>
              <TableCell align="end">{say(p.value)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    );
  }

  return (
    <TimeSeries
      title={title}
      groupLabel="Period"
      series={[{ label: "Value", slot: "plain" }]}
      points={points.map((p) => ({ label: p.period, values: [p.value] }))}
      formatValue={say}
    />
  );
}

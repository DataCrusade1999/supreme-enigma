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

/** Where the axis starts. riso-tape's always starts at zero, and an index that
 * moves between 190 and 196 is a flat line on that, so it is drawn as its
 * distance from a round number just below it, with the real values printed
 * (DataCrusade1999/riso-tape#453). */
function floorOf(values: number[]) {
  const min = Math.min(...values);
  const span = Math.max(...values) - min;
  if (span === 0 || span > min / 2) return 0;
  const step = 10 ** Math.floor(Math.log10(span));
  return Math.floor(min / step) * step;
}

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

  const floor = floorOf(points.map((p) => p.value));
  return (
    <TimeSeries
      title={title}
      groupLabel="Period"
      series={[{ label: "Value", slot: "plain" }]}
      points={points.map((p) => ({ label: p.period, values: [p.value - floor] }))}
      // The subtraction leaves digits like 190.29999999999998.
      formatValue={(value) => say(Number((value + floor).toFixed(6)))}
    />
  );
}

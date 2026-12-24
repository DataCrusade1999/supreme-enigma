import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from "@datacrusade1999/riso-tape/react";
import { isPinId } from "../../lib/news-desk/chat-types";
import { formatAge } from "../../lib/news-desk/format";
import type { IndicatorValue } from "../../lib/news-desk/types";

function show(value: number | null, unit: string): string {
  if (value === null) return "—";
  // MoSPI publishes at least one decimal (CPI two, the rest one). Parsing drops a
  // trailing zero, so a whole number gets its ".0" back.
  return `${Number.isInteger(value) ? value.toFixed(1) : value}${unit}`;
}

export function IndicatorTable({
  indicators,
  now,
  onRemove,
}: {
  indicators: IndicatorValue[];
  now: Date;
  onRemove?: (id: string) => void;
}) {
  if (indicators.length === 0) {
    return <p>Indicators load on the next Refresh.</p>;
  }
  return (
    <Table className="tool-indicators">
      <TableCaption>Official indicators</TableCaption>
      <TableHead>
        <TableRow>
          <TableHeaderCell>Indicator</TableHeaderCell>
          <TableHeaderCell>Period</TableHeaderCell>
          <TableHeaderCell align="end">Latest</TableHeaderCell>
          <TableHeaderCell align="end">Prev</TableHeaderCell>
        </TableRow>
      </TableHead>
      <TableBody>
        {indicators.map((row) => (
          <TableRow key={row.id}>
            <th scope="row" className="rt-table__td rt-table__rowhead">
              {row.label}
              {row.error && (
                <span
                  className="tool-error ml-1.5"
                  title={
                    row.lastGoodAt
                      ? `Stale since ${formatAge(row.lastGoodAt, now)}. The last refresh failed: ${row.error}`
                      : `Not loaded yet: ${row.error}`
                  }
                >
                  {row.lastGoodAt ? "stale" : "not loaded"}
                </span>
              )}
              {onRemove && isPinId(row.id) && (
                <button
                  type="button"
                  aria-label={`Remove ${row.label}`}
                  onClick={() => onRemove(row.id)}
                  className="tool-remove"
                >
                  ×
                </button>
              )}
            </th>
            <TableCell>{row.period ?? "—"}</TableCell>
            <TableCell align="end">{show(row.latest, row.unit)}</TableCell>
            {/* A latest value with no previous one means the rows MoSPI returned
              * held a single period, not that the value is unknown (#266). */}
            {row.latest !== null && row.prev === null ? (
              <TableCell align="end" title="MoSPI's latest rows held no earlier period for this series">
                not found
              </TableCell>
            ) : (
              <TableCell align="end" title={row.prevPeriod ?? undefined}>
                {show(row.prev, row.unit)}
              </TableCell>
            )}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { SeriesChart } from "./SeriesChart";

const meta = {
  title: "News Desk/SeriesChart",
  component: SeriesChart,
} satisfies Meta<typeof SeriesChart>;

export default meta;
type Story = StoryObj<typeof meta>;

const points = [
  { period: "Jan 2026", value: 5.2 },
  { period: "Feb 2026", value: 2.9 },
  { period: "Mar 2026", value: 3.0 },
  { period: "Apr 2026", value: 2.7 },
  { period: "May 2026", value: 5.0 },
  { period: "Jun 2026", value: 8.8 },
  { period: "Jul 2026", value: 6.7 },
];

export const Monthly: Story = { args: { title: "IIP growth, General", unit: "%", points } };

export const Index: Story = {
  args: { title: "CPI, all items", unit: "", points: points.map((p) => ({ ...p, value: 190 + p.value })) },
};

export const SinglePoint: Story = {
  args: { title: "GDP growth (real)", unit: "%", points: [{ period: "Q1 2026-27", value: 7.8 }] },
};

export const BelowZero: Story = {
  args: { title: "WPI inflation", unit: "%", points: [...points, { period: "Aug 2026", value: -0.5 }] },
};

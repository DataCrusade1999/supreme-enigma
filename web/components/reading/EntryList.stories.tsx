import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { EntryList, type ListedEntry } from "./EntryList";

const meta = {
  title: "Reading/EntryList",
  component: EntryList,
  parameters: { layout: "fullscreen" },
  decorators: [
    (Story) => (
      <div className="site-page">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof EntryList>;

export default meta;
type Story = StoryObj<typeof meta>;

const entries: ListedEntry[] = [
  {
    slug: "newest",
    title: "Why the release tag comes last",
    date: "2026-12-24",
    summary: "A release job that tags first can publish a version nothing else knows about.",
    tags: ["releases", "github actions"],
  },
  {
    slug: "second",
    title: "A title long enough to run over more than one line of the list on most screens",
    date: "2026-10-02",
    summary: "Every job is billed as a whole minute.",
    tags: ["ci"],
  },
  { slug: "third", title: "Without tags", date: "2026-08-01", summary: "Two dates and one time zone." },
];

export const Posts: Story = { args: { path: "/blog", entries } };

export const Issues: Story = {
  args: { path: "/newsletter", entries: entries.map((entry) => ({ ...entry, tags: undefined })) },
};

export const OnlyOne: Story = { args: { path: "/blog", entries: entries.slice(0, 1) } };

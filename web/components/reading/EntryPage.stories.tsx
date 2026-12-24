import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { EntryPage } from "./EntryPage";

const meta = {
  title: "Reading/EntryPage",
  component: EntryPage,
  parameters: { layout: "fullscreen" },
  decorators: [
    (Story) => (
      <div className="site-page">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof EntryPage>;

export default meta;
type Story = StoryObj<typeof meta>;

const children = (
  <>
    <p>The release job does four things. The order looked like a detail. It wasn&apos;t.</p>
    <h2>What went wrong</h2>
    <p>
      The tag used to come first. When a later step failed, <a href="#release">the release page</a>{" "}
      already showed a version <code>dev</code> had never heard of.
    </p>
    <blockquote>
      <p>If the last step is the one people see, a half-finished run looks like no run at all.</p>
    </blockquote>
    <h3>The order now</h3>
    <ol>
      <li>Rename the heading, only if it hasn&apos;t been renamed.</li>
      <li>Tag, and publish the release.</li>
    </ol>
    <pre>
      <code>{'gh release create "v$VERSION" --notes-file notes.md'}</code>
    </pre>
  </>
);

export const Post: Story = {
  args: {
    kind: "post",
    title: "Why the release tag comes last",
    date: "2026-12-24",
    tags: ["releases", "github actions"],
    newer: null,
    older: { slug: "older", title: "One job instead of four", date: "2026-10-02" },
    children,
  },
};

export const Issue: Story = {
  args: {
    kind: "issue",
    title: "Backups that restore",
    date: "2026-11-26",
    newer: { slug: "newer", title: "What I changed in December", date: "2026-12-24" },
    older: { slug: "older", title: "Hello", date: "2026-11-01" },
    children,
  },
};

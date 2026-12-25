import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import CommandPanel from "./CommandPanel";

const meta = {
  title: "Site/CommandBar",
  component: CommandPanel,
  args: { open: true, onOpenChange: () => {}, onToolPage: false },
} satisfies Meta<typeof CommandPanel>;

export default meta;
type Story = StoryObj<typeof meta>;

export const OnThePublicSite: Story = {};

export const OnAToolPage: Story = { args: { onToolPage: true } };

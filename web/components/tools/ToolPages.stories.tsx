import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { Door } from "./Door";
import { ToolBanner } from "./ToolBanner";

const meta = {
  title: "Tools/Pages",
  // The still pictures: the 3D views over them never draw the same twice.
  parameters: { chromatic: { prefersReducedMotion: "reduce" } },
} satisfies Meta;

export default meta;
type Story = StoryObj;

export const Banners: Story = {
  render: () => (
    <div className="site-page tool-page flex flex-col gap-8">
      <ToolBanner tool="dns" title="DNS" lead="What the resolver answered and what it blocked." />
      <ToolBanner tool="vpn" title="VPN" lead="The devices that may join." />
      <ToolBanner tool="news-desk" title="News Desk" lead="Headlines from free sources." />
      <ToolBanner tool="money-planner" title="Money Planner" lead="When the thing you want is yours." />
      <ToolBanner tool="bgm-looper" title="BGM Looper" lead="A track that loops without a seam." />
      <ToolBanner tool="access-admin" title="Access" lead="Who may open what." />
      <ToolBanner tool="resume-admin" title="Resume admin" lead="From a PDF to the page." />
      <ToolBanner tool="newsletter-admin" title="Send an issue" lead="Every archived issue, newest first." />
    </div>
  ),
};

export const DoorAjar: Story = { render: () => <Door state="ajar" /> };
export const DoorShut: Story = { render: () => <Door state="shut" /> };
export const DoorOnItsChain: Story = { render: () => <Door state="chain" /> };
export const DoorLocked: Story = { render: () => <Door state="locked" /> };

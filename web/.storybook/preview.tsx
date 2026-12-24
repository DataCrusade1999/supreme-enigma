import type { Preview } from "@storybook/nextjs-vite";
import { withSiteTheme } from "./decorators";
import "../app/globals.css";

const preview: Preview = {
  // The toolbar switcher. Chromatic's modes below set this same global, so one
  // story export is captured once per theme.
  globalTypes: {
    theme: {
      description: "Colour theme",
      toolbar: {
        title: "Theme",
        icon: "contrast",
        items: ["light", "dark"],
        dynamicTitle: true,
      },
    },
  },
  // What a visitor without JavaScript gets, per app/layout.tsx.
  initialGlobals: { theme: "dark" },
  parameters: {
    // Mounts the App Router context. The framework mocks both Next routers but
    // defaults to the pages router, and CommandBar's useRouter from
    // next/navigation throws "invariant expected app router to be mounted"
    // without this — the story renders nothing and snapshots a blank frame.
    // Global rather than per-story: every component here is rendered from app/.
    nextjs: { appDirectory: true },
    // globals.css sets html { background-color: var(--color-bg) }, so the
    // canvas already tracks the theme. Storybook's own backgrounds addon would
    // paint over it.
    backgrounds: { disable: true },
    // Two snapshots per story from one export. Chromatic's docs factor these
    // into a separate .storybook/modes.ts; inlined here because there are two
    // modes and one consumer.
    chromatic: {
      modes: {
        light: { theme: "light" },
        dark: { theme: "dark" },
      },
    },
  },
  decorators: [
    // `dark` on <html> via lib/site/theme.ts's setTheme — see decorators.tsx
    // for why this is not @storybook/addon-themes.
    withSiteTheme,
    // Presentation padding and the base text colour.
    (Story) => (
      <div className="bg-bg p-8 font-ui text-fg">
        <Story />
      </div>
    ),
  ],
};

export default preview;

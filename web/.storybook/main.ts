import type { StorybookConfig } from "@storybook/nextjs-vite";

const config: StorybookConfig = {
  // Colocated with the components, the same place *.test.tsx lives.
  stories: ["../components/**/*.stories.tsx"],
  addons: [
    // Visual-test addon: surfaces Chromatic changes in the Storybook UI.
    "@chromatic-com/storybook",
  ],
  framework: "@storybook/nextjs-vite",
  staticDirs: ["../public"],
};

export default config;

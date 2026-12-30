import type { StorybookConfig } from "storybook-builder-bun/react";

export default {
  framework: "storybook-builder-bun/react",
  stories: ["../src/**/*.mdx", "../src/**/*.stories.tsx"],
  addons: ["@storybook/addon-docs", "@storybook/addon-a11y"],
  core: { disableTelemetry: true },
} satisfies StorybookConfig;

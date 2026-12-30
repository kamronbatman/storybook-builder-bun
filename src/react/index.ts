import type { StorybookConfig as BaseConfig } from "storybook/internal/types";

export * from "@storybook/react";

export interface FrameworkOptions {
  /** Bun plugins for the preview, as package names or paths from the folder that holds `.storybook`. Replaces the list in bunfig.toml. */
  plugins?: string[];
}

export type StorybookConfig = Omit<BaseConfig, "framework"> & {
  framework: "storybook-builder-bun/react" | { name: "storybook-builder-bun/react"; options?: FrameworkOptions };
};

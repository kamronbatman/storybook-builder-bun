import type { StorybookConfig as BaseConfig } from "storybook/internal/types";

export * from "@storybook/react";

export type StorybookConfig = Omit<BaseConfig, "framework"> & {
  framework: "storybook-builder-bun/react" | { name: "storybook-builder-bun/react"; options?: Record<string, never> };
};

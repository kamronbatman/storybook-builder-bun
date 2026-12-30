import { testStories } from "storybook-builder-bun/test";
import * as preview from "./.storybook/preview";

await testStories({ stories: import.meta.glob("./src/**/*.stories.tsx"), preview });

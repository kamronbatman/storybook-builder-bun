# storybook-builder-bun

Run Storybook 11 on Bun's bundler and dev server. No Vite, and no changes to Storybook itself.

Needs Bun 1.5.0 or newer. Supports React.

## Setup

```sh
bun add -d storybook-builder-bun storybook @storybook/react
```

```ts
// .storybook/main.ts
import type { StorybookConfig } from "storybook-builder-bun/react";

export default {
  framework: "storybook-builder-bun/react",
  stories: ["../src/**/*.mdx", "../src/**/*.stories.tsx"],
  addons: ["@storybook/addon-docs"],
} satisfies StorybookConfig;
```

```json
{
  "scripts": {
    "storybook": "bunx --bun storybook dev -p 6006",
    "build-storybook": "bunx --bun storybook build"
  }
}
```

Use `bunx --bun storybook`, not `bun --bun storybook`. With a script named `storybook`, the second form calls that script again, forever.

### Tailwind and other plugins

Plugins come from the `bunfig.toml` next to `.storybook`, or else from the one in the working directory. They apply to both `dev` and `build`.

```toml
[serve.static]
plugins = ["bun-plugin-tailwind"]
```

Import your stylesheet in `.storybook/preview.ts`. Other `[serve.static]` settings are not read.

### Environment variables

Variables that start with `STORYBOOK` are available to stories as `process.env.STORYBOOK_X` and `import.meta.env.STORYBOOK_X`.

### Generated files

The builder writes to `.storybook/.bun-builder`, which ignores itself in git. It can't live in `node_modules`, because Bun's dev server doesn't watch files there.

## Stories as tests

`testStories` turns every story into a `bun test` case that renders the story and runs its `play` function.

```sh
bun add -d @happy-dom/global-registrator
```

```toml
# bunfig.toml
[test]
preload = ["storybook-builder-bun/test/setup"]
```

```ts
// stories.test.ts
import { testStories } from "storybook-builder-bun/test";
import * as preview from "./.storybook/preview";

await testStories({ stories: import.meta.glob("./src/**/*.stories.tsx"), preview });
```

Stories tagged `!test` are skipped. These tests run in happy-dom, not in a browser, so they don't check layout or real CSS.

## Not supported

- `@storybook/addon-vitest`, `viteFinal`, and addons that depend on them
- `sb.mock()` module mocking
- `--stats-json`, and so Chromatic TurboSnap
- Storybook's change detection
- Frameworks other than React

Storybook still installs esbuild, which it uses for its own interface.

## Development

`bun run example` starts the example. `bun run test` runs the unit and end-to-end tests, which need Chrome, Edge or Chromium. `bun run typecheck` checks types.

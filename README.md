<div align="center">

# storybook-builder-bun

**Storybook 11 on Bun's bundler and dev server. No Vite.**

[![CI](https://github.com/kamronbatman/storybook-builder-bun/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/kamronbatman/storybook-builder-bun/actions/workflows/ci.yml)
[![Bun 1.5+](https://img.shields.io/badge/Bun-1.5%2B-f9f1e1?logo=bun&logoColor=white)](https://bun.com)
[![Storybook 11](https://img.shields.io/badge/Storybook-11-ff4785?logo=storybook&logoColor=white)](https://storybook.js.org)
[![MIT license](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

[Install](#install) · [Tailwind](#tailwind-and-shadcn) · [Test your stories](#test-your-stories) · [Limits](#what-doesnt-work) · [How it works](#how-it-works)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/storybook-dark.png">
  <img src="docs/storybook-light.png" alt="Storybook running on Bun, showing a button story with its controls" width="820">
</picture>

</div>

## Why

If your project already runs on Bun, Storybook is often the last thing that needs Vite. This package replaces Storybook's builder, and leaves Storybook itself unchanged.

- **Hot reload that keeps React state.** Component, story, preview and Tailwind edits apply without a page reload.
- **Static builds with `Bun.build`.** Host them anywhere, including in a subfolder.
- **Docs included.** Autodocs, props tables and MDX work.
- **Stories as tests.** Run every story and its `play` function with `bun test`, without Vitest.

## Install

You need [Bun](https://bun.com/docs/installation) 1.5.0 or newer and a React 18 or 19 project.

**1. Add the packages**

```sh
bun add -d github:kamronbatman/storybook-builder-bun storybook@11 @storybook/react@11 @storybook/addon-docs@11
```

> [!NOTE]
> The package isn't on npm yet, so this installs it from GitHub.

**2. Create `.storybook/main.ts`**

```ts
import type { StorybookConfig } from "storybook-builder-bun/react";

export default {
  framework: "storybook-builder-bun/react",
  stories: ["../src/**/*.mdx", "../src/**/*.stories.tsx"],
  addons: ["@storybook/addon-docs"],
} satisfies StorybookConfig;
```

**3. Add the scripts to `package.json`**

```json
{
  "scripts": {
    "storybook": "bunx --bun storybook dev -p 6006",
    "build-storybook": "bunx --bun storybook build"
  }
}
```

> [!IMPORTANT]
> Keep `bunx --bun`. With a script named `storybook`, `bun --bun storybook` runs that same script again, forever.

**4. Write a story**, for example `src/hello.stories.tsx`

```tsx
import type { Meta, StoryObj } from "storybook-builder-bun/react";

const Hello = ({ name }: { name: string }) => <h1>Hello, {name}!</h1>;

export default { component: Hello } satisfies Meta<typeof Hello>;

export const Bun: StoryObj<typeof Hello> = { args: { name: "Bun" } };
```

**5. Start it**

```sh
bun run storybook
```

Open <http://localhost:6006>. To make a static site in `storybook-static`, run `bun run build-storybook`.

<details>
<summary><b>Moving from <code>@storybook/react-vite</code></b></summary>

<br>

1. Install the packages above, then run `bun remove @storybook/react-vite`.
2. Set `framework` to `"storybook-builder-bun/react"` in `.storybook/main.ts`.
3. Delete `viteFinal`. Move any plugins you still need to `bunfig.toml`, as Bun plugins.
4. Import types from `storybook-builder-bun/react` instead of `@storybook/react-vite`.
5. Change the scripts to `bunx --bun storybook`.

Check [what doesn't work](#what-doesnt-work) first.

</details>

## Tailwind and shadcn

```sh
bun add -d tailwindcss bun-plugin-tailwind
```

Turn the plugin on in `bunfig.toml`:

```toml
[serve.static]
plugins = ["bun-plugin-tailwind"]
```

Then import your stylesheet in `.storybook/preview.ts`:

```ts
import "../src/globals.css";

export default {};
```

shadcn files that also export something like `buttonVariants` update without a page reload, but the component's state resets.

If components written as arrow functions lose their state on every save, run `bun add -d react-refresh@0.19.0`. The builder's fix for them needs that package where your project can find it, and Bun's isolated installs can hide it.

If your app needs different plugins there, list Storybook's own in `.storybook/main.ts`. That list replaces the one in `bunfig.toml`:

```ts
framework: {
  name: "storybook-builder-bun/react",
  options: { plugins: ["bun-plugin-tailwind"] },
},
```

Other Bun plugins go in the same list and apply to both `dev` and `build`. Paths start from the folder that holds `.storybook`. Without the option, the builder reads the `bunfig.toml` next to `.storybook`, or else the one in the folder you start Storybook from. It ignores other `[serve.static]` settings.

## Test your stories

`testStories` makes one `bun test` case per story. It renders the story, then runs its `play` function.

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

await testStories({
  stories: import.meta.glob("./src/**/*.stories.tsx"),
  preview,
});
```

```sh
bun test
```

Tag a story with `!test` to skip it.

> [!NOTE]
> These tests use happy-dom, not a real browser. They can't check layout or real CSS.

## Environment variables

Variables that start with `STORYBOOK` are available in stories, as either `process.env.STORYBOOK_API_URL` or `import.meta.env.STORYBOOK_API_URL`. They end up in the built files, so don't put secrets in them.

## What doesn't work

| Feature | Use instead |
| --- | --- |
| `@storybook/addon-vitest` | [`testStories`](#test-your-stories) with `bun test` |
| `viteFinal`, and addons that need it | Bun plugins in `bunfig.toml` |
| `sb.mock()` module mocking | – |
| `--stats-json`, so no Chromatic TurboSnap | – |
| Storybook's change detection | – |
| Vue, Svelte and other frameworks | – |

Storybook still installs esbuild, which it uses for its own interface.

### Props tables with TypeScript 7

On Linux and macOS, props tables and controls are incomplete with TypeScript 7, and Storybook prints `React docgen is unavailable`. TypeScript 7 relies on a Node internal that Bun 1.5.0 doesn't have. Windows isn't affected. Bun is tracking this in [oven-sh/bun#39747](https://github.com/oven-sh/bun/issues/39747).

**Simplest fix:** use TypeScript 6 in the package that contains your Storybook.

```sh
bun add -d typescript@6
```

**To stay on TypeScript 7,** patch it. The patch works only with TypeScript 7.1.2, and is tested on Linux but not on macOS. Run this in the root of your repo:

```sh
bun add -d --exact typescript@7.1.2
mkdir -p patches
curl -fsSL -o patches/typescript@7.1.2.patch https://raw.githubusercontent.com/kamronbatman/storybook-builder-bun/main/patches/typescript@7.1.2.patch
```

Add this to the root `package.json`, then run `bun install`:

```json
{
  "patchedDependencies": {
    "typescript@7.1.2": "patches/typescript@7.1.2.patch"
  }
}
```

Commit the patch file. Remove it once your Bun version includes a fix for that issue. If you upgrade TypeScript before then, you'll need a new patch.

## How it works

```mermaid
flowchart LR
  Browser <--> Storybook["Storybook server"]
  Storybook -- "story list" --> Files[".storybook/.bun-builder"]
  Files --> Bun["Bun dev server"]
  Storybook <-- "preview and hot reload" --> Bun
```

In dev, Bun's own dev server runs as a child process behind Storybook's server, so there's a single URL to open. For static builds, the same generated files go through `Bun.build`.

Those files live in `.storybook/.bun-builder`, which git ignores automatically. They can't go in `node_modules`, because Bun's dev server doesn't watch it.

## Contributing

```sh
git clone https://github.com/kamronbatman/storybook-builder-bun
cd storybook-builder-bun
bun install
bun run example     # start the example Storybook
bun run test        # unit and browser tests; needs Chrome, Edge or Chromium
bun run typecheck
```

## License

[MIT](LICENSE)

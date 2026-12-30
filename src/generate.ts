import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { loadPreviewOrConfigFile } from "storybook/internal/common";
import { globalsNameReferenceMap } from "storybook/internal/preview/globals";
import type { Options } from "storybook/internal/types";

/** Everything the bundler side needs. Serialized to JSON, because the dev server is a separate process. */
export interface BuilderConfig {
  dev: boolean;
  root: string;
  configDir: string;
  app: string;
  html: string;
  /** Import specifier -> generated file that reads the matching Storybook global. */
  externals: Record<string, string>;
  /** Absolute paths of the project's own Bun plugins. */
  userPlugins: string[];
  env: Record<string, string>;
  define: Record<string, string>;
}

export const slash = (path: string) => path.replaceAll("\\", "/");
const js = JSON.stringify;

/** Writes only on change, so the dev server's watcher stays quiet. */
async function put(file: string, content: string) {
  const old = await readFile(file, "utf8").catch(() => undefined);
  if (old !== content) {
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, content);
  }
  return slash(file);
}

export function storiesCode(importPaths: string[], cwd: string) {
  const unique = [...new Set(importPaths)];
  const abs = (path: string) => slash(resolve(cwd, path));
  return `const files = ${js(Object.fromEntries(unique.map((p) => [abs(p), p])))};
const importers = {
${unique.map((p) => `  ${js(p)}: () => import(${js(abs(p))}),`).join("\n")}
};
const updated = {};
export async function importFn(path) {
  if (updated[path]) return updated[path];
  if (!Object.hasOwn(importers, path)) throw new Error("Storybook has no story file " + path);
  return importers[path]();
}
if (import.meta.hot) {
  import.meta.hot.accept();
  const refresh = () => window.__STORYBOOK_PREVIEW__?.onStoriesChanged({ importFn: (path) => importFn(path) });
  // Called by the accept handler that the bundler plugin appends to every story file.
  window.__SB_BUN_STORY_UPDATED__ = (file, module) => {
    updated[files[file]] = module;
    refresh();
  };
  if (import.meta.hot.data.loaded) refresh();
  import.meta.hot.data.loaded = true;
}
`;
}

export function annotationsCode(modules: string[], hasPreview: boolean) {
  return `import { composeConfigs } from "storybook/preview-api";
${modules.map((m, i) => `import * as a${i} from ${js(m)};`).join("\n")}
export function getProjectAnnotations() {
  const configs = [${modules.map((_, i) => `a${i}`).join(", ")}];
  const preview = ${hasPreview ? `configs[${modules.length - 1}].default` : "undefined"};
  return preview?._tag === "Preview" ? preview.composed : composeConfigs(configs);
}
if (import.meta.hot) {
  import.meta.hot.accept();
  if (import.meta.hot.data.loaded) window.__STORYBOOK_PREVIEW__?.onGetProjectAnnotationsChanged({ getProjectAnnotations });
  import.meta.hot.data.loaded = true;
}
`;
}

const CHANNEL = `import { createBrowserChannel } from "storybook/internal/channels";
import { addons } from "storybook/preview-api";
const channel = createBrowserChannel({ page: "preview" });
addons.setChannel(channel);
if (window.CONFIG_TYPE === "DEVELOPMENT") window.__STORYBOOK_SERVER_CHANNEL__ = channel;
`;

const APP = `import "./setup.js";
import "./channel.js";
import { STORY_HOT_UPDATED } from "storybook/internal/core-events";
import { PreviewWeb } from "storybook/preview-api";
import { importFn } from "./stories.js";
import { getProjectAnnotations } from "./annotations.js";
window.__STORYBOOK_PREVIEW__ ||= new PreviewWeb(importFn, getProjectAnnotations);
window.__STORYBOOK_STORY_STORE__ ||= window.__STORYBOOK_PREVIEW__.storyStore;
if (import.meta.hot) {
  import.meta.hot.on("bun:afterUpdate", () => window.__STORYBOOK_PREVIEW__.channel.emit(STORY_HOT_UPDATED));
}
`;

/** The `plugins` framework option, or else the list in the bunfig.toml next to `.storybook` or in the working directory. */
export async function readUserPlugins(root: string, option?: string[], cwd = process.cwd()) {
  if (option) return option.map((plugin) => slash(Bun.resolveSync(plugin, root)));
  for (const dir of new Set([root, cwd])) {
    const text = await readFile(join(dir, "bunfig.toml"), "utf8").catch(() => undefined);
    if (text === undefined) continue;
    const plugins = (Bun.TOML.parse(text) as any).serve?.static?.plugins ?? [];
    return (plugins as string[]).map((plugin) => slash(Bun.resolveSync(plugin, dir)));
  }
  return [];
}

/** What stories see as `process.env` and `import.meta.env`. */
export function previewEnv(raw: Record<string, unknown>, dev: boolean): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (key.startsWith("STORYBOOK") && value !== undefined) env[key] = String(value);
  }
  const mode = dev ? "development" : "production";
  return { ...env, NODE_ENV: mode, MODE: mode };
}

export async function writeStories(options: Options, dir: string) {
  const generator: any = await options.presets.apply("storyIndexGenerator" as any);
  const index = await generator.getIndex();
  const paths = Object.values<any>(index.entries).map((entry) => entry.importPath);
  return put(join(dir, "stories.js"), storiesCode(paths, process.cwd()));
}

export async function generate(options: Options, mode: "dev" | "build") {
  const configDir = resolve(options.configDir);
  const root = resolve(configDir, "..");
  // Not in node_modules: Bun's dev server does not watch files there.
  const dir = join(configDir, ".bun-builder", mode);
  await put(join(dir, "../.gitignore"), "*\n");

  const externals: Record<string, string> = {};
  for (const [specifier, global] of Object.entries(globalsNameReferenceMap)) {
    const file = join(dir, "externals", `${specifier.replace(/\W/g, "_")}.js`);
    externals[specifier] = await put(file, `module.exports = globalThis.${global};\n`);
  }

  const storybook = dirname(createRequire(join(configDir, "main.js")).resolve("storybook/package.json"));
  await put(
    join(dir, "setup.js"),
    `import { setup } from ${js(slash(join(storybook, "dist/preview/runtime.js")))};\nsetup();\n`,
  );
  await put(join(dir, "channel.js"), CHANNEL);

  const annotations = await options.presets.apply<any[]>("previewAnnotations", [], options);
  const preview = loadPreviewOrConfigFile({ configDir });
  const modules = [...annotations.filter(Boolean), ...(preview ? [preview] : [])].map((entry) => {
    const path = typeof entry === "object" ? entry.absolute : entry;
    return slash(isAbsolute(path) ? path : resolve(root, path));
  });
  await put(join(dir, "annotations.js"), annotationsCode(modules, Boolean(preview)));
  await writeStories(options, dir);

  const framework = await options.presets.apply<any>("framework");
  const env = previewEnv((await options.presets.apply<any>("env" as any)) ?? {}, mode === "dev");
  const viteEnv = { ...env, DEV: mode === "dev", PROD: mode !== "dev", SSR: false, BASE_URL: "./" };
  const config: BuilderConfig = {
    dev: mode === "dev",
    root: slash(root),
    configDir: slash(configDir),
    app: await put(join(dir, "app.js"), APP),
    html: await put(
      join(dir, "iframe.html"),
      `<!doctype html><html><head></head><body><script type="module" src="./app.js"></script></body></html>\n`,
    ),
    externals,
    userPlugins: await readUserPlugins(root, framework?.options?.plugins),
    env,
    define: { "import.meta.env": js(viteEnv) },
  };
  return { dir, config, configFile: await put(join(dir, "config.json"), js(config, null, 2)) };
}

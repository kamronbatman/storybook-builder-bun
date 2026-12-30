import { dirname } from "node:path";
import { pathToFileURL } from "node:url";
import { slash, type BuilderConfig } from "./generate.ts";

const ASSETS = /\.(svg|png|jpe?g|gif|webp|avif|ico|woff2?|ttf|otf|mp4|webm|mp3|wav|pdf)$/;
const js = JSON.stringify;
const escape = (text: string) => text.replace(/[/.*+?^${}()|[\]\\-]/g, "\\$&");

/** Bundlers sort a module's exports; Storybook reads this list to keep stories in source order. */
export function exportOrder(source: string, loader: "ts" | "tsx" | "js" | "jsx") {
  const names = new Bun.Transpiler({ loader }).scan(source).exports.filter((name) => name !== "default");
  // scan() sorts by name. Go back to where each name is declared, or else first mentioned.
  const position = (name: string) => {
    const word = escape(name);
    const declared = source.search(new RegExp(`\\bexport\\s+(?:async\\s+)?(?:const|let|var|class|function\\s*\\*?)\\s+${word}(?![\\w$])`));
    return declared >= 0 ? declared : source.search(new RegExp(`(?<![\\w$])${word}(?![\\w$])`));
  };
  names.sort((a, b) => position(a) - position(b));
  return names.includes("__namedExportsOrder") ? "" : `\n;export const __namedExportsOrder = ${js(names)};`;
}

/** Lets a story file hot-update itself. Without this, Bun reloads the whole page. */
const hotStory = (path: string) =>
  `\nif (import.meta.hot) import.meta.hot.accept((m) => { if (m) window.__SB_BUN_STORY_UPDATED__?.(${js(slash(path))}, m); });\n`;

/**
 * Bun 1.5 hands `const Button = () => ...` to React Refresh without its name, and React Refresh takes a function
 * without a name for something other than a component. Bun has registered the component by then, so ask the register.
 */
const REFRESH_ARROWS = `
const byName = module.exports.isLikelyComponentType;
module.exports.isLikelyComponentType = (type) =>
  byName(type) || (typeof type === "function" && module.exports.getFamilyByType(type) !== undefined);
`;

export function bundlerPlugin(config: BuilderConfig): Bun.BunPlugin {
  return {
    name: "storybook-builder-bun",
    setup(build) {
      const externals = new RegExp(`^(${Object.keys(config.externals).map(escape).join("|")})$`);
      build.onResolve({ filter: externals }, ({ path }) => ({ path: config.externals[path]! }));

      build.onLoad({ filter: /\.stories\.[cm]?[jt]sx?$/ }, async ({ path }) => {
        const source = await Bun.file(path).text();
        const loader = path.split(".").pop()!.replace(/^[cm]/, "") as "ts" | "tsx" | "js" | "jsx";
        return { loader, contents: source + exportOrder(source, loader) + (config.dev ? hotStory(path) : "") };
      });

      build.onLoad({ filter: /\.mdx$/ }, async ({ path }) => {
        const contents = await compileMdx(path, config.configDir);
        return { loader: "jsx", contents: contents + (config.dev ? hotStory(path) : "") };
      });
      // Compiled MDX imports this. It is a dependency of addon-docs, so the project itself may not see it.
      build.onResolve({ filter: /^@mdx-js\/react$/ }, ({ path }) => {
        const docs = Bun.resolveSync("@storybook/addon-docs/package.json", config.configDir);
        return { path: Bun.resolveSync(path, dirname(docs)) };
      });

      if (config.dev) {
        build.onLoad({ filter: /[\\/]react-refresh[\\/]runtime\.js$/ }, async ({ path }) => ({
          loader: "js",
          contents: (await Bun.file(path).text()) + REFRESH_ARROWS,
        }));
        return;
      }
      // Bun emits asset URLs relative to the chunk, but the browser would resolve them against iframe.html.
      build.onResolve({ filter: ASSETS }, (args) => {
        if (args.namespace === "sb-asset" || !/import|require/.test(args.kind) || args.kind === "import-rule") return;
        return {
          path: Bun.resolveSync(args.path, args.resolveDir || dirname(args.importer)),
          namespace: "sb-asset",
        };
      });
      build.onLoad({ filter: /.*/, namespace: "sb-asset" }, ({ path }) => ({
        loader: "js",
        contents: `import url from ${js(slash(path))};\nexport default new URL(url, import.meta.url).href;`,
      }));
    },
  };
}

async function compileMdx(path: string, configDir: string) {
  let loaderPath: string;
  try {
    loaderPath = Bun.resolveSync("@storybook/addon-docs/mdx-loader", configDir);
  } catch {
    throw new Error(`${path} needs @storybook/addon-docs. Install it and add it to "addons" in .storybook/main.`);
  }
  const { default: loader } = await import(pathToFileURL(loaderPath).href);
  const source = await Bun.file(path).text();
  return new Promise<string>((done, fail) => {
    loader.call(
      {
        async: () => (error: unknown, code: string) => (error ? fail(error) : done(code)),
        getOptions: () => ({}),
        resourcePath: path,
      },
      source,
    );
  });
}

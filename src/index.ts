import { writeFile } from "node:fs/promises";
import { join, relative } from "node:path";
import type { Options } from "storybook/internal/types";
import { bundlerPlugin } from "./bundler-plugin.ts";
import { startDevServer, type DevServer } from "./dev-server.ts";
import { generate, slash } from "./generate.ts";
import { renderIframe } from "./iframe.ts";

let devServer: DevServer | undefined;

export async function bail() {
  devServer?.stop();
  devServer = undefined;
}

export const getConfig = async () => ({});

export async function start(args: { options: Options; startTime: [number, number]; router: any; server: any }) {
  devServer = await startDevServer(args.options, args.router, args.server);
  return {
    bail,
    totalTime: process.hrtime(args.startTime),
    stats: {
      toJson: () => {
        throw new Error("storybook-builder-bun does not produce stats in dev mode.");
      },
    },
  };
}

export async function build({ options }: { options: Options }) {
  const { config } = await generate(options, "build");
  const outdir = options.outputDir!;
  const plugins = await Promise.all(
    config.userPlugins.map(async (path) => (await import(path)).default as Bun.BunPlugin),
  );
  const development = Boolean((options.features as any)?.developmentModeForBuild);
  const name = "bun-app/[name]-[hash].[ext]";
  const result = await Bun.build({
    entrypoints: [config.app],
    outdir,
    target: "browser",
    splitting: true,
    // Identifiers stay intact: Storybook shows component names from Function.name.
    minify: development ? false : { whitespace: true, syntax: true, identifiers: false },
    naming: { entry: name, chunk: name, asset: name },
    define: config.define,
    development,
    plugins: [bundlerPlugin(config), ...plugins],
    throw: false,
  });
  if (!result.success) {
    throw new Error(`Bun could not bundle the Storybook preview:\n${result.logs.map(String).join("\n")}`);
  }

  const url = (path: string) => `./${slash(relative(outdir, path))}`;
  const entry = result.outputs.find((o) => o.kind === "entry-point" && o.path.endsWith(".js"));
  if (!entry) throw new Error("Bun produced no entry file for the Storybook preview.");
  const styles = result.outputs.filter((o) => o.path.endsWith(".css"));
  await writeFile(
    join(outdir, "iframe.html"),
    await renderIframe(options, config.env, {
      head: styles.map((o) => `<link rel="stylesheet" href="${url(o.path)}">`).join(""),
      body: `<script type="module" src="${url(entry.path)}"></script>`,
    }),
  );
}

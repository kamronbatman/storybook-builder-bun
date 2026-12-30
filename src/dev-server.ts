import { spawn } from "node:child_process";
import { writeFile } from "node:fs/promises";
import http, { type IncomingMessage, type ServerResponse } from "node:http";
import net from "node:net";
import type { Duplex } from "node:stream";
import { basename, dirname, join } from "node:path";
import { logger } from "storybook/internal/node-logger";
import type { Options } from "storybook/internal/types";
import { generate, slash, writeStories } from "./generate.ts";
import { renderIframe } from "./iframe.ts";

export interface DevServer {
  stop(): void;
}

const HOST = "127.0.0.1";
const PREFIX = "/_bun/";

/** Under `bunx`, the running executable is bunx, which takes no Bun flags. Bun sits next to it. */
export function bunExecutable(path = process.execPath) {
  return join(dirname(path), basename(path).replace(/^bunx/, "bun"));
}

/** Script and stylesheet tags of the page that Bun generated. */
export function extractTags(page: string) {
  return {
    head: (page.match(/<link\b[^>]*>/g) ?? []).join(""),
    body: (page.match(/<script\b[\s\S]*?<\/script>/g) ?? []).join(""),
  };
}

export async function startDevServer(options: Options, router: any, server: any): Promise<DevServer> {
  const { dir, config, configFile } = await generate(options, "dev");
  const bunfig = join(dir, "bunfig.toml");
  const plugins = [slash(join(import.meta.dir, "dev-plugin.ts")), ...config.userPlugins];
  const define = Object.entries(config.define).map(([key, value]) => `${JSON.stringify(key)} = ${JSON.stringify(value)}`);
  await writeFile(
    bunfig,
    `[serve.static]\nplugins = ${JSON.stringify(plugins)}\n\n[serve.static.define]\n${define.join("\n")}\n`,
  );

  const core: any = await options.presets.apply("core");
  const hosts: true | string[] =
    core?.allowedHosts === true ? true : [...(core?.allowedHosts ?? []), ...(options.host ? [options.host] : [])];

  const child = spawn(bunExecutable(), ["--hot", "--no-clear-screen", `--config=${bunfig}`, join(import.meta.dir, "dev-child.ts")], {
    cwd: config.root,
    env: {
      ...process.env,
      // An inherited NODE_ENV=test, as under `bun test`, stops bun-plugin-tailwind from generating classes.
      NODE_ENV: "development",
      SB_BUN_CONFIG: configFile,
      SB_BUN_ALLOWED_HOSTS: JSON.stringify(hosts),
    },
    stdio: ["ignore", "inherit", "inherit", "ipc"],
  });
  let stopping = false;
  const stop = () => {
    stopping = true;
    child.kill();
  };
  process.once("exit", stop);

  const port = await new Promise<number>((ready, fail) => {
    child.once("message", (message: any) => ready(message.port));
    child.once("error", fail);
    child.once("exit", (code) => fail(new Error(`Bun's dev server exited with code ${code} before it was ready.`)));
  });
  child.once("exit", (code) => {
    if (!stopping) logger.error(`Bun's dev server exited with code ${code}. Restart Storybook.`);
  });

  const generator: any = await options.presets.apply("storyIndexGenerator" as any);
  generator.onInvalidated(() => {
    // Fails while a story file has a syntax error. The next save tries again.
    writeStories(options, dir).catch((error) => logger.debug(String(error)));
  });

  router.get("/iframe.html", async (req: IncomingMessage, res: ServerResponse) => {
    try {
      const page = await fetchPage(port, req);
      res.statusCode = page.status;
      res.setHeader("content-type", "text/html");
      // A failed bundle comes back as Bun's own error page, which reloads itself once fixed.
      res.end(page.status === 200 ? await renderIframe(options, config.env, extractTags(page.body)) : page.body);
    } catch (error) {
      res.statusCode = 502;
      res.end(String(error));
    }
  });
  router.use((req: IncomingMessage, res: ServerResponse, next: () => void) => {
    if (!req.url?.startsWith(PREFIX)) return next();
    const upstream = http.request({ host: HOST, port, path: req.url, method: req.method, headers: req.headers }, (reply) => {
      res.writeHead(reply.statusCode!, reply.headers);
      reply.pipe(res);
    });
    upstream.on("error", (error) => {
      if (!res.headersSent) res.statusCode = 502;
      res.end(String(error));
    });
    req.pipe(upstream);
  });
  // Bun checks Host and Origin itself, so both headers go through unchanged.
  server.on("upgrade", (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    if (!req.url?.startsWith(PREFIX)) return;
    const upstream = net.connect(port, HOST, () => {
      const headers = [];
      for (let i = 0; i < req.rawHeaders.length; i += 2) headers.push(`${req.rawHeaders[i]}: ${req.rawHeaders[i + 1]}`);
      upstream.write(`${req.method} ${req.url} HTTP/1.1\r\n${headers.join("\r\n")}\r\n\r\n`);
      if (head.length) upstream.write(head);
      upstream.pipe(socket).pipe(upstream);
    });
    upstream.on("error", () => socket.destroy());
    socket.on("error", () => upstream.destroy());
    socket.on("close", () => upstream.destroy());
  });

  return { stop };
}

function fetchPage(port: number, req: IncomingMessage) {
  return new Promise<{ status: number; body: string }>((done, fail) => {
    const headers = { host: req.headers.host ?? HOST };
    http
      .get({ host: HOST, port, path: "/iframe.html", headers }, (reply) => {
        let body = "";
        reply.setEncoding("utf8");
        reply.on("data", (chunk) => (body += chunk));
        reply.on("end", () => done({ status: reply.statusCode!, body }));
        reply.on("error", fail);
      })
      .on("error", fail);
  });
}

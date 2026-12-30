import { afterAll, beforeAll, expect, test } from "bun:test";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Browser, Page } from "playwright-core";
import { copyExample, launchBrowser, storybook, storyUrl } from "./helpers.ts";

let dir: string, base: string, browser: Browser, page: Page, server: ReturnType<typeof Bun.serve>;

beforeAll(async () => {
  dir = copyExample("build");
  // A plugin meant for the app's own server must not load when the framework lists its own.
  writeFileSync(join(dir, "bunfig.toml"), '[serve.static]\nplugins = ["./missing-plugin.ts"]\n');
  const main = join(dir, ".storybook/main.ts");
  const from = 'framework: "storybook-builder-bun/react"';
  const text = readFileSync(main, "utf8");
  if (!text.includes(from)) throw new Error(`main.ts has no ${from}`);
  writeFileSync(main, text.replace(from, 'framework: { name: "storybook-builder-bun/react", options: { plugins: ["bun-plugin-tailwind"] } }'));
  const run = storybook(dir, "build", "-o", "out");
  const output = (await Promise.all([new Response(run.stdout).text(), new Response(run.stderr).text()])).join("");
  if ((await run.exited) !== 0) throw new Error(output);
  // Served from a subfolder, as on GitHub Pages.
  server = Bun.serve({
    port: 0,
    async fetch(request) {
      const path = new URL(request.url).pathname.replace(/^\/sub/, "").replace(/\/$/, "/index.html");
      const file = Bun.file(join(dir, "out", path));
      return (await file.exists()) ? new Response(file) : new Response("Not found", { status: 404 });
    },
  });
  base = `http://localhost:${server.port}/sub`;
  browser = await launchBrowser();
  page = await browser.newPage();
  page.setDefaultTimeout(5000);
}, 60_000);

afterAll(async () => {
  await browser?.close();
  server?.stop(true);
  rmSync(dir, { recursive: true, force: true });
});

test("renders a story with Tailwind and runs its play function", async () => {
  await page.goto(storyUrl(base, "components-button--clicks"));
  const button = page.locator('#storybook-root button[data-n="1"]');
  await button.waitFor();
  expect(await button.evaluate((e) => getComputedStyle(e).borderRadius)).toBe("8px");
});

test("imported images load from a subfolder", async () => {
  await page.goto(storyUrl(base, "components-logo--zeta"));
  await page.waitForFunction(() => document.querySelector<HTMLImageElement>("img[alt=logo]")?.naturalWidth === 24);
});

test("env variables reach process.env and import.meta.env", async () => {
  await page.goto(storyUrl(base, "env--values"));
  await page.locator("#storybook-root p").waitFor();
  expect(await page.locator("#storybook-root").textContent()).toBe("hi|hi|production");
});

test("MDX renders with its embedded story", async () => {
  await page.goto(storyUrl(base, "intro--docs", "docs"));
  await page.getByRole("heading", { name: "Hello from MDX" }).waitFor();
  await page.locator("#storybook-docs [data-slot=button]").first().waitFor();
});

test("the sidebar lists stories", async () => {
  await page.goto(`${base}/?path=/story/components-button--primary`);
  await page.locator('[data-item-id="components-button--primary"]').waitFor();
  await page.frameLocator("#storybook-preview-iframe").locator("#storybook-root button").waitFor();
});

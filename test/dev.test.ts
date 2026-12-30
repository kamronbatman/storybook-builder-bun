import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Browser, Page } from "playwright-core";
import { copyExample, launchBrowser, storybook, storyUrl } from "./helpers.ts";

let dir: string, base: string, browser: Browser, page: Page, run: ReturnType<typeof storybook>, output: Promise<string[]>;
const originals = new Map<string, string>();
const BUTTON = "src/components/button.tsx";
const STORIES = "src/components/button.stories.tsx";
const PREVIEW = ".storybook/preview.ts";
const EXTRA = "src/components/extra.stories.tsx";

function edit(file: string, from: string, to: string) {
  const text = originals.get(file) ?? readFileSync(join(dir, file), "utf8");
  originals.set(file, text);
  if (!text.includes(from)) throw new Error(`${file} has no ${from}`);
  writeFileSync(join(dir, file), text.replace(from, () => to));
}
/** True while the page has not been reloaded since the test opened it. */
const notReloaded = () => page.evaluate(() => (window as any).__opened === true);
async function open(id: string) {
  await page.goto(storyUrl(base, id));
  await page.locator("#storybook-root > *").first().waitFor();
  await page.evaluate(() => void ((window as any).__opened = true));
}

beforeAll(async () => {
  dir = copyExample("dev");
  const probe = Bun.serve({ port: 0, fetch: () => new Response() });
  const port = probe.port!;
  probe.stop(true);
  base = `http://localhost:${port}`;
  run = storybook(dir, "dev", "-p", String(port), "--ci");
  output = Promise.all([new Response(run.stdout).text(), new Response(run.stderr).text()]);
  const up = async () => (await fetch(`${base}/iframe.html`).catch(() => undefined))?.ok;
  for (const start = Date.now(); !(await up()); await Bun.sleep(200)) {
    if (run.exitCode !== null || Date.now() - start > 30_000) {
      run.kill();
      throw new Error(`Storybook did not start:\n${(await output).join("")}`);
    }
  }
  browser = await launchBrowser();
  page = await browser.newPage();
  page.setDefaultTimeout(5000);
}, 60_000);

beforeEach(async () => {
  const dirty = originals.size > 0;
  for (const [file, text] of originals) writeFileSync(join(dir, file), text);
  originals.clear();
  if (dirty) await Bun.sleep(400);
});

afterAll(async () => {
  await browser?.close();
  run?.kill();
  await run?.exited;
  // Windows keeps the folder locked until the dev server child is gone.
  for (let i = 0; i < 20; i++) {
    try {
      rmSync(dir, { recursive: true, force: true });
      return;
    } catch {
      await Bun.sleep(200);
    }
  }
  throw new Error(`Could not delete ${dir}: a dev server process is still running.`);
}, 15_000);

test("a component edit keeps React state", async () => {
  await open("components-button--primary");
  // Without the extra export, the file holds only components, which is what Fast Refresh needs.
  edit(BUTTON, "export { buttonVariants };", "");
  await Bun.sleep(500);
  await open("components-button--primary");
  for (let i = 0; i < 3; i++) await page.click("#storybook-root button");
  const text = readFileSync(join(dir, BUTTON), "utf8");
  writeFileSync(join(dir, BUTTON), text.replace('data-slot="button"', 'data-slot="edited"'));
  await page.locator('[data-slot=edited][data-n="3"]').waitFor();
  expect(await notReloaded()).toBe(true);
});

test("an edit to a component written as an arrow function keeps React state", async () => {
  const file = join(dir, "src/components/arrow.tsx");
  const source = (label: string) =>
    `import { useState } from "react";\nexport const Arrow = () => {\n  const [n, set] = useState(0);\n  return <button data-n={n} onClick={() => set(n + 1)}>${label}</button>;\n};\n`;
  writeFileSync(file, source("before"));
  const story = join(dir, "src/components/arrow.stories.tsx");
  writeFileSync(story, 'import { Arrow } from "./arrow";\nexport default { component: Arrow };\nexport const One = {};\n');
  for (let i = 0; i < 40 && !(await (await fetch(`${base}/index.json`)).text()).includes("components-arrow--one"); i++) await Bun.sleep(100);
  await Bun.sleep(500);
  await open("components-arrow--one");
  for (let i = 0; i < 3; i++) await page.click("#storybook-root button");
  writeFileSync(file, source("after"));
  await page.getByRole("button", { name: "after" }).waitFor();
  expect(await page.locator("#storybook-root button").getAttribute("data-n")).toBe("3");
  expect(await notReloaded()).toBe(true);
}, 15_000);

test("a shadcn file that also exports variants updates without a reload", async () => {
  await open("components-button--primary");
  edit(BUTTON, 'data-slot="button"', 'data-slot="shadcn"');
  await page.locator("[data-slot=shadcn]").waitFor();
  expect(await notReloaded()).toBe(true);
});

test("a new Tailwind class gets its CSS", async () => {
  await open("components-button--primary");
  edit(BUTTON, "px-4", "px-[37px]");
  await page.waitForFunction(() => getComputedStyle(document.querySelector("#storybook-root button")!).paddingLeft === "37px");
  expect(await notReloaded()).toBe(true);
});

test("a story edit updates without a reload", async () => {
  await open("components-button--primary");
  edit(STORIES, 'children: "Click"', 'children: "Changed"');
  await page.getByRole("button", { name: "Changed" }).waitFor();
  expect(await notReloaded()).toBe(true);
});

test("a preview edit updates without a reload", async () => {
  await open("components-button--primary");
  edit(PREVIEW, "parameters:", 'decorators: [(story: any) => { document.body.dataset.deco = "1"; return story(); }], parameters:');
  await page.locator("body[data-deco='1']").waitFor();
  expect(await notReloaded()).toBe(true);
});

test("recovers from a syntax error", async () => {
  await open("components-button--primary");
  edit(STORIES, "export default meta;", "export default meta; const x = ;");
  await Bun.sleep(700);
  edit(STORIES, 'children: "Click"', 'children: "Recovered"');
  await page.getByRole("button", { name: "Recovered" }).waitFor();
});

test("stories can be added and deleted while running", async () => {
  await open("components-button--primary");
  writeFileSync(join(dir, EXTRA), "export default { component: () => <p>extra story</p> };\nexport const One = {};\n");
  const listed = async () => (await (await fetch(`${base}/index.json`)).text()).includes("components-extra--one");
  for (let i = 0; i < 40 && !(await listed()); i++) await Bun.sleep(100);
  await Bun.sleep(500);
  await open("components-extra--one");
  expect(await page.locator("#storybook-root").textContent()).toBe("extra story");
  rmSync(join(dir, EXTRA));
  await Bun.sleep(1000);
  await open("components-button--primary");
}, 15_000);

test("env variables and MDX work", async () => {
  await open("env--values");
  expect(await page.locator("#storybook-root").textContent()).toBe("hi|hi|development");
  await page.goto(storyUrl(base, "intro--docs", "docs"));
  await page.getByRole("heading", { name: "Hello from MDX" }).waitFor();
});

test("autodocs lists the component's props", async () => {
  await page.goto(storyUrl(base, "components-button--docs", "docs"));
  await page.locator(".docblock-argstable").getByText("asChild", { exact: true }).waitFor({ timeout: 15_000 });
}, 20_000);

test("foreign hosts can't read the source", async () => {
  const src = (await (await fetch(`${base}/iframe.html`)).text()).match(/src="(\/_bun\/[^"]+)"/)![1]!;
  expect((await fetch(base + src)).status).toBe(200);
  expect((await fetch(base + src, { headers: { host: "evil.example" } })).status).toBe(403);
});

// Last, because it stops Storybook to read everything it printed.
test("the dev server prints no file watching warnings", async () => {
  run.kill();
  expect((await output).join("")).not.toContain("will not be watched");
}, 15_000);

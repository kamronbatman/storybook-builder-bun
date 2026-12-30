import { cpSync, rmSync } from "node:fs";
import { basename, join } from "node:path";
import { chromium } from "playwright-core";

export const EXAMPLE = join(import.meta.dir, "../example");

/** A disposable copy inside `example`, so packages still resolve and edits never touch the original. */
export function copyExample(name: string) {
  const dir = join(EXAMPLE, `.tmp-${name}-${process.pid}`);
  const skip = /^(node_modules|storybook-static|\.bun-builder|\.tmp-.*)$/;
  rmSync(dir, { recursive: true, force: true });
  for (const entry of new Bun.Glob("{*,.storybook}").scanSync({ cwd: EXAMPLE, dot: true, onlyFiles: false })) {
    if (skip.test(entry)) continue;
    cpSync(join(EXAMPLE, entry), join(dir, entry), { recursive: true, filter: (path) => !skip.test(basename(path)) });
  }
  return dir;
}

export function storybook(cwd: string, ...args: string[]) {
  return Bun.spawn(["bunx", "--bun", "storybook", ...args], {
    cwd,
    env: { ...process.env, STORYBOOK_GREETING: "hi", STORYBOOK_DISABLE_TELEMETRY: "1", CI: "1" },
    stdout: "pipe",
    stderr: "pipe",
  });
}

export async function launchBrowser() {
  for (const channel of ["chrome", "msedge", "chromium"]) {
    const browser = await chromium.launch({ channel }).catch(() => undefined);
    if (browser) return browser;
  }
  throw new Error("The end-to-end tests need Chrome, Edge or Chromium.");
}

export const storyUrl = (base: string, id: string, viewMode = "story") => `${base}/iframe.html?viewMode=${viewMode}&id=${id}`;

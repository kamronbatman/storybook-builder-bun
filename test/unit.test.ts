import { expect, test } from "bun:test";
import { EXAMPLE } from "./helpers.ts";
import { exportOrder } from "../src/bundler-plugin.ts";
import { extractTags } from "../src/dev-server.ts";
import { annotationsCode, previewEnv, readUserPlugins, storiesCode } from "../src/generate.ts";

test("each story file gets one lazy importer, however many stories it has", () => {
  const code = storiesCode(["./src/a.stories.tsx", "./src/a.stories.tsx", "./src/b.stories.tsx"], "/app");
  expect(code.match(/\(\) => import\(/g)).toHaveLength(2);
  expect(code).toContain('"./src/b.stories.tsx": () => import(');
});

test("export order follows the source, not the alphabet", () => {
  expect(exportOrder("export default {}; export const Zeta = {}; export const Alpha = {};", "tsx")).toContain('["Zeta","Alpha"]');
  expect(exportOrder("const Alpha = {}, B = Alpha; export const Zeta = {}; export { B, Alpha };", "js")).toContain('["Alpha","B","Zeta"]');
  expect(exportOrder("export default {}; export const __namedExportsOrder = [];", "tsx")).toBe("");
});

test("annotations work without a preview file", () => {
  expect(annotationsCode(["/a.js"], false)).toContain("const preview = undefined;");
  expect(annotationsCode(["/a.js", "/preview.ts"], true)).toContain("const preview = configs[1].default;");
});

test("only STORYBOOK variables reach the browser", () => {
  expect(previewEnv({ STORYBOOK_A: "1", SECRET: "x" }, true)).toEqual({ STORYBOOK_A: "1", NODE_ENV: "development", MODE: "development" });
});

test("tags are taken from the page Bun generates", () => {
  const page = '<html><head><link rel="stylesheet" href="/a.css"></head><body><script src="/a.js"></script><script>1</script></body></html>';
  expect(extractTags(page)).toEqual({ head: '<link rel="stylesheet" href="/a.css">', body: '<script src="/a.js"></script><script>1</script>' });
});

test("the plugins option replaces the list in bunfig.toml", async () => {
  expect((await readUserPlugins(EXAMPLE)).join()).toContain("bun-plugin-tailwind");
  expect(await readUserPlugins(EXAMPLE, [])).toEqual([]);
  expect((await readUserPlugins(EXAMPLE, ["./src/lib/utils.ts"])).join()).toEndWith("/example/src/lib/utils.ts");
});

import { normalizeStories } from "storybook/internal/common";
import type { Options } from "storybook/internal/types";

const json = (value: unknown) => (JSON.stringify(value) ?? "undefined").replaceAll("<", "\\u003c");

/** The preview page: Storybook's globals, the user's head and body snippets, and the bundle's tags. */
export async function renderIframe(options: Options, env: Record<string, string>, tags: { head: string; body: string }) {
  const preset = (name: string) => options.presets.apply<any>(name as any);
  const [logLevel, frameworkOptions, core, docs, tagsOptions, security, buildOptions, head, body, stories] = await Promise.all([
    preset("logLevel"),
    preset("frameworkOptions"),
    preset("core"),
    preset("docs"),
    preset("tags"),
    preset("security"),
    preset("build"),
    preset("previewHead"),
    preset("previewBody"),
    options.presets.apply<any>("stories", [], options),
  ]);
  const globals: Record<string, unknown> = {
    CONFIG_TYPE: options.configType,
    LOGLEVEL: logLevel,
    FRAMEWORK_OPTIONS: frameworkOptions,
    CHANNEL_OPTIONS: core?.channelOptions ?? {},
    FEATURES: options.features ?? {},
    STORIES: normalizeStories(stories, { configDir: options.configDir, workingDir: process.cwd() }).map((entry) => ({
      ...entry,
      importPathMatcher: entry.importPathMatcher.source,
    })),
    DOCS_OPTIONS: docs ?? {},
    TAGS_OPTIONS: tagsOptions ?? {},
    ...(buildOptions?.test?.disableBlocks ? { __STORYBOOK_BLOCKS_EMPTY_MODULE__: {} } : {}),
    ...(security?.insecureIframeMessaging ? { INSECURE_IFRAME_MESSAGING: true } : {}),
  };
  const font = (file: string, style: string, weight: number) =>
    `@font-face{font-family:'Nunito Sans';font-style:${style};font-weight:${weight};font-display:swap;src:url('./sb-common-assets/${file}.woff2') format('woff2')}`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Storybook</title>
<meta name="viewport" content="width=device-width, initial-scale=1" />
<style>${font("nunito-sans-regular", "normal", 400)}${font("nunito-sans-italic", "italic", 400)}${font("nunito-sans-bold", "normal", 700)}${font("nunito-sans-bold-italic", "italic", 700)}</style>
<script>
${Object.entries(globals).map(([key, value]) => `window[${json(key)}] = ${json(value)};`).join("\n")}
window.module = undefined;
window.global = window;
window.process ??= { env: ${json(env)} };
</script>
${head ?? ""}
${tags.head}
</head>
<body>
${body ?? ""}
<div id="storybook-root"></div>
<div id="storybook-docs"></div>
${tags.body}
</body>
</html>
`;
}

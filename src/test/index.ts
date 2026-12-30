import { afterEach, describe, test } from "bun:test";
import { composeStories, setProjectAnnotations } from "@storybook/react";

export interface TestStoriesOptions {
  /** `import.meta.glob("../src/**" + "/*.stories.tsx")`. Bun needs the pattern as a literal, so the call is yours. */
  stories: Record<string, () => Promise<unknown>>;
  /** The module of `.storybook/preview`, plus the previews of any addons to apply. */
  preview?: unknown | unknown[];
}

/** Registers one `bun test` case per story: render it, then run its play function. Stories tagged `!test` are left out. */
export async function testStories({ stories, preview = [] }: TestStoriesOptions) {
  setProjectAnnotations((Array.isArray(preview) ? preview : [preview]) as any);
  // Import everything first: `describe` callbacks can't wait for the story files.
  const files = await Promise.all(
    Object.entries(stories).map(async ([file, load]) => [file, composeStories((await load()) as any)] as const),
  );
  if (files.length === 0) throw new Error("testStories() got no story files. Check the import.meta.glob() pattern.");

  for (const [file, composed] of files) {
    describe(file, () => {
      afterEach(() => {
        document.body.innerHTML = "";
      });
      for (const [name, story] of Object.entries<any>(composed)) {
        if (story.tags.includes("test")) test(story.storyName ?? name, () => story.run());
      }
    });
  }
}

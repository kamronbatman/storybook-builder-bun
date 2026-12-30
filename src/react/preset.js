// Plain JavaScript, so that Node can load it far enough to print this message.
if (!process.versions.bun || !Bun.semver.satisfies(Bun.version, ">=1.5.0")) {
  const found = process.versions.bun ? `Bun ${process.versions.bun}` : `Node ${process.version}`;
  throw new Error(
    `storybook-builder-bun needs Bun 1.5.0 or newer, but Storybook is running on ${found}. Start it with "bunx --bun storybook dev".`,
  );
}

export const core = {
  builder: import.meta.resolve("storybook-builder-bun"),
  renderer: import.meta.resolve("@storybook/react/preset"),
};

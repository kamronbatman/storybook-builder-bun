import { readFileSync } from "node:fs";
import { bundlerPlugin } from "./bundler-plugin.ts";

// Bun's dev server loads plugins by path from bunfig.toml, so the config arrives through the environment.
export default bundlerPlugin(JSON.parse(readFileSync(process.env.SB_BUN_CONFIG!, "utf8")));

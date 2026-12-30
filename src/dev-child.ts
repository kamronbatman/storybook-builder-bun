// Runs Bun's dev server. Started by dev-server.ts as a child process with its own bunfig.toml.
const config = await Bun.file(process.env.SB_BUN_CONFIG!).json();
const { default: page } = await import(config.html);

const server = Bun.serve({
  port: 0,
  hostname: "127.0.0.1",
  development: { hmr: true, allowedHosts: JSON.parse(process.env.SB_BUN_ALLOWED_HOSTS!) },
  routes: { "/iframe.html": page },
  fetch: () => new Response("Not found", { status: 404 }),
});
process.send!({ port: server.port });
process.on("disconnect", () => process.exit(0));
export {};

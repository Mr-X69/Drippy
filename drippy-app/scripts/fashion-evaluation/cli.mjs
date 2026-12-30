import "./runtime.mjs";
const { run } = await import("./build.mjs");
await run(process.argv.slice(2));

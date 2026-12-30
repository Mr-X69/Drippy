import "./runtime.mjs";
const { run } = await import("./build.mjs");
run(process.argv.slice(2));

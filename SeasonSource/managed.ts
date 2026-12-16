import "./src/index.ts";
// The Snow launcher owns this input stream. Exit on shutdown or parent disconnect.
process.stdin.on("data", (chunk) => { if (chunk.toString().trim() === "stop") process.exit(0); });
process.stdin.on("end", () => process.exit(0));
process.stdin.resume();

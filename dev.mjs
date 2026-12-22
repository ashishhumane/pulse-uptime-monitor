import { spawn } from "node:child_process";
const children = [
  "src/server.ts",
  "src/workers/monitor.worker.ts",
  "src/workers/notification.worker.ts",
  "vite",
].map((name) =>
  spawn(
    process.execPath,
    name === "vite"
      ? ["../../node_modules/vite/bin/vite.js"]
      : ["--import", "tsx", name],
    {
      cwd: name === "vite" ? "apps/frontend" : "apps/backend",
      stdio:
        name === "vite" ? "inherit" : ["inherit", "inherit", "inherit", "ipc"],
    },
  ),
);
let stopping = false;
function stop() {
  if (stopping) return;
  stopping = true;
  for (const child of children) {
    if (child.exitCode !== null || child.signalCode) continue;
    if (child.connected)
      child.send("shutdown", (err) => {
        if (err && child.exitCode === null) child.kill();
      });
    else child.kill();
  }
}
for (const child of children)
  child.once("exit", (code) => {
    if (code) process.exitCode = code;
    stop();
  });
process.on("SIGINT", stop);
process.on("SIGTERM", stop);

import { spawnSync, spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
const cwd = fileURLToPath(new URL("..", import.meta.url));
const id = "pulsebench" + randomUUID().replaceAll("-", "");
const compose = ["compose", "-p", id, "-f", "benchmarks/compose.yaml"];
function docker(args, input, allowFailure = false) {
  const r = spawnSync("docker", args, {
    cwd,
    input,
    encoding: "utf8",
    stdio: ["pipe", "inherit", "inherit"],
  });
  if (r.status !== 0) {
    if (!allowFailure) throw Error("Docker command failed: " + args.join(" "));
    process.exitCode = 1;
  }
}
function sql(file) {
  docker(
    [
      ...compose,
      "exec",
      "-T",
      "mysql",
      "mysql",
      "-uuptime",
      "-pfixture",
      "uptime",
    ],
    readFileSync(new URL(file, import.meta.url)),
  );
}
for (const target of ["backend", "migrate"])
  docker([
    "build",
    "--target",
    target,
    "-t",
    "pulse-local/" + target + ":check",
    ".",
  ]);
docker([
  ...compose,
  "--profile",
  "load",
  "pull",
  "mysql",
  "redis",
  "mail",
  "k6",
]);
try {
  docker([
    ...compose,
    "up",
    "-d",
    "--wait",
    "--wait-timeout",
    "420",
    "--pull",
    "never",
  ]);
  sql("seed.sql");
  for (const variant of ["baseline", "candidate"]) {
    if (variant === "candidate") sql("candidate.sql");
    for (const clients of [10, 50, 100]) {
      console.log(variant, clients);
      const stats = spawn(
        "docker",
        [
          "stats",
          "--format",
          "{{.Name}} {{.CPUPerc}} {{.MemUsage}}",
          ...["api", "mysql", "redis"].map((name) => id + "-" + name + "-1"),
        ],
        { stdio: "inherit" },
      );
      try {
        docker(
          [
            ...compose,
            "run",
            "--rm",
            "--no-deps",
            "-T",
            "k6",
            "run",
            "-q",
            "-e",
            "CLIENTS=" + clients,
            "/scripts/api.js",
          ],
          undefined,
          true,
        );
      } finally {
        stats.kill();
      }
    }
  }
  docker([
    ...compose,
    "exec",
    "-T",
    "api",
    "node",
    "--import",
    "tsx",
    "benchmarks/workers.mts",
  ]);
} finally {
  docker([...compose, "down", "-v", "--remove-orphans"]);
}


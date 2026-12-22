import { Resolver } from "node:dns/promises";
import { connect, isIP } from "node:net";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import type { Options } from "@pulse/shared/monitor";
export function matchesJSON(body: string, path: string, value: string) {
  try {
    let current = JSON.parse(body);
    for (const key of path.split(".")) {
      if (current == null || !Object.hasOwn(current, key)) return false;
      current = current[key];
    }
    return isDeepStrictEqual(current, JSON.parse(value));
  } catch {
    return false;
  }
}
export async function dnsCheck(host: string, o: Options) {
  const dns = new Resolver({ timeout: o.timeout * 1000, tries: 1 });
  const results = (await dns.resolve(host, o.record)) as (
    string | string[] | { exchange: string }
  )[];
  const answers = results
    .map((item) =>
      typeof item === "string"
        ? item
        : Array.isArray(item)
          ? item.join("")
          : item.exchange,
    )
    .sort();
  const ok = answers.length > 0 && (!o.answer || answers.includes(o.answer));
  return {
    ok,
    detail: (
      o.record +
      " " +
      (ok ? "" : "mismatch ") +
      answers.join(", ")
    ).slice(0, 95),
  };
}
export async function network(address: string, o: Options) {
  if (!isIP(address)) throw Error("Invalid destination");
  const timeout = o.timeout * 1000;
  if (o.kind === "TCP") {
    await new Promise<void>((resolve, reject) => {
      const socket = connect({
        host: address,
        port: o.port,
        signal: AbortSignal.timeout(timeout),
      });
      socket.once("connect", () => {
        socket.destroy();
        resolve();
      });
      socket.once("error", reject);
    });
    return { ok: true, detail: "TCP connected · " + o.port };
  }
  const windows = process.platform === "win32";
  const { stdout } = await promisify(execFile)(
    windows ? join(process.env.SystemRoot!, "System32", "PING.EXE") : "ping",
    windows
      ? ["-n", "1", "-w", String(timeout), address]
      : ["-c", "1", address],
    { timeout: timeout + 500, windowsHide: true },
  );
  if (windows && isIP(address) === 4 && !/ttl=/i.test(stdout))
    throw Error("No echo reply");
  return { ok: true, detail: "ICMP echo received" };
}

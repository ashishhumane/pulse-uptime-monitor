import { retryProbe } from "../reliability.ts";
import { matchesJSON, dnsCheck, network } from "./network.ts";
import { lookup } from "node:dns/promises";
import https from "node:https";
import http from "node:http";
import ip from "ipaddr.js";
export function target(input: string) {
  const u = new URL(input);
  if (
    !["https:", "http:"].includes(u.protocol) ||
    u.port ||
    u.username ||
    u.password
  )
    throw Error("Expected a standard HTTP(S) address");
  u.hash = "";
  return u;
}
export function allowed(address: string) {
  return ip.process(address).range() === "unicast";
}
export async function resolvePublic(u: URL) {
  const records = await lookup(u.hostname.replace(/^\[|\]$/g, ""), {
    all: true,
    verbatim: false,
  });
  if (!records.length || records.some((r) => !allowed(r.address)))
    throw Error("Public addresses only");
  return records[0];
}

import { TLSSocket } from "node:tls";
import { defaults } from "@pulse/shared/monitor";
import { setTimeout as sleep } from "node:timers/promises";
async function probe(url: string, o = defaults) {
  const start = Date.now();
  try {
    const u = target(url);
    if (o.kind === "DNS")
      return {
        ...(await dnsCheck(u.hostname, o)),
        ms: Date.now() - start,
        expiry: null,
      };
    const r = await resolvePublic(u);
    if (o.kind === "Ping" || o.kind === "TCP")
      return {
        ...(await network(r.address, o)),
        ms: Date.now() - start,
        expiry: null,
      };
    return await new Promise<{
      ok: boolean;
      ms: number;
      detail: string;
      expiry: number | null;
    }>((resolve, reject) => {
      const req = (u.protocol === "https:" ? https : http).request(
        u,
        {
          agent: false,
          method: o.method,
          headers:
            o.method === "POST"
              ? { ...o.headers, "Content-Type": "application/json" }
              : o.headers,
          family: r.family,
          lookup: (_, opts, cb) => cb(null, r.address, r.family),
          signal: AbortSignal.timeout(o.timeout * 1000),
        },
        (res) => {
          const expiry =
            res.socket instanceof TLSSocket
              ? Date.parse(res.socket.getPeerCertificate().valid_to) || null
              : null;
          const code = res.statusCode || 0;
          const valid = o.expected
            ? code === o.expected
            : code >= 200 && code < 400;
          function finish(found: boolean, reason = "keyword missing") {
            resolve({
              ok: valid && found,
              ms: Date.now() - start,
              expiry,
              detail: "HTTP " + code + (found ? "" : " · " + reason),
            });
            res.destroy();
          }
          res.on("error", reject);
          if (!valid || (!o.keyword && !o.path)) return finish(true);
          let body = "";
          res.setEncoding("utf8");
          res.on("data", (chunk) => {
            body += chunk;
            if (body.length > 262144)
              return finish(false, "response too large");
            if (!o.path && body.includes(o.keyword)) finish(true);
          });
          res.on("end", () => {
            if (!body.includes(o.keyword)) return finish(false);
            finish(
              !o.path || matchesJSON(body, o.path, o.value),
              "JSON mismatch",
            );
          });
        },
      );
      req.end(o.method === "POST" ? o.payload : undefined);
      req.on("error", reject);
    });
  } catch (e: any) {
    return {
      ok: false,
      ms: Date.now() - start,
      detail:
        o.kind === "HTTP"
          ? "Connection, DNS or timeout error"
          : o.kind + " · " + (e.code ?? "check failed"),
      expiry: null,
    };
  }
}
export async function check(url: string, o = defaults) {
  return retryProbe(() => probe(url, o), o.retries, sleep);
}
